import { RAY_COUNT, type Controls, type Driver, type ModelWeights } from "../shared/types";
import { forward } from "./mlp";

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Šum za shadow auto u igri (da ne vozi svaki krug identično). Test skill-a ide bez šuma. */
export const NOISE = {
  steer: 0.0006,   // koliko se volan glatko "klati" (bilo 0.006, ~1.5% stvarno; sad ~0.15%)
  throttle: 0.0012, // gas malo ranije/kasnije (bilo 0.012, ~3% stvarno; sad ~0.3%)
  smooth: 0.92,    // 0..1: veće = sporije, glatkije promene (nema cimanja)
};

/** AI vozač: senzori -> mreža -> komande. Koristi se za shadow auto i za merenje. */
export class AIDriver implements Driver {
  private nSteer = 0; private nThrottle = 0;

  /** noisy: true za shadow auto u igri (blag, glatki šum); false za test skill-a. */
  constructor(private weights: ModelWeights, private noisy = false) {}

  decide(sensors: number[]): Controls {
    let [steer, throttle, brake, handbrake] = forward(this.weights, sensors);
    if (this.noisy) {
      // spori nasumični "talas" (ne beli šum), pa vožnja izgleda ljudski, a ne drhtavo
      const k = NOISE.smooth, j = Math.sqrt(1 - k * k);
      this.nSteer = k * this.nSteer + j * gauss();
      this.nThrottle = k * this.nThrottle + j * gauss();
      steer += NOISE.steer * this.nSteer;
      throttle += NOISE.throttle * this.nThrottle;
    }
    // kočnica iz mesta = rikverc; AI ne ide unazad (zaglavio bi se), pa kad skoro stoji ignoriše kočnicu
    const forwardSpeed = sensors[RAY_COUNT];
    return {
      steer: clamp(steer, -1, 1),
      throttle: clamp(throttle, 0, 1),
      brake: forwardSpeed < 0.05 ? 0 : clamp(brake, 0, 1),
      handbrake: handbrake > 0.5 ? 1 : 0,
    };
  }
}

/** Normalno raspodeljen slučajan broj (srednja 0, odstupanje 1). */
function gauss(): number {
  return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
}
