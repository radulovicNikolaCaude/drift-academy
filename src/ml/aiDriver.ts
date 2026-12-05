import type { Controls, Driver, ModelWeights } from "../shared/types";
import { forward } from "./mlp";

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** AI vozač: senzori -> mreža -> komande. Koristi se za shadow auto i za merenje. */
export class AIDriver implements Driver {
  constructor(private weights: ModelWeights) {}
  decide(sensors: number[]): Controls {
    const [steer, throttle, brake, handbrake] = forward(this.weights, sensors);
    return {
      steer: clamp(steer, -1, 1),
      throttle: clamp(throttle, 0, 1),
      brake: clamp(brake, 0, 1),
      handbrake: handbrake > 0.5 ? 1 : 0,
    };
  }
}
