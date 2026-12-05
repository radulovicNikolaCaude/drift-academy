import type { ModelWeights } from "../shared/types";

/** Forward pass mreže u običnom JS-u (bez TF.js): brzo, za vožnju AI-a 30x u sekundi. */
export function forward(weights: ModelWeights, input: number[]): number[] {
  let x = input;
  for (const L of weights.layers) {
    const y = new Array<number>(L.outSize);
    for (let j = 0; j < L.outSize; j++) {
      let s = L.b[j];
      for (let i = 0; i < L.inSize; i++) s += x[i] * L.w[i * L.outSize + j];
      y[j] = L.act === "relu" ? (s > 0 ? s : 0) : s;
    }
    x = y;
  }
  return x;
}
