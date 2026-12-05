import * as tf from "@tensorflow/tfjs";
import { SENSOR_COUNT, type ModelWeights } from "../shared/types";

export const MODEL = {
  hidden: [64, 64], outputs: 4, lr: 0.002, batchSize: 256,
  epochs: 20,    // bilo 10
  checkEvery: 5, // tokom treninga AI se testira na svakih 5 epoha, čuva se najbolji
};

export function createModel(): tf.Sequential {
  const m = tf.sequential();
  MODEL.hidden.forEach((units, i) =>
    m.add(tf.layers.dense({ units, activation: "relu", ...(i === 0 ? { inputShape: [SENSOR_COUNT] } : {}) })));
  m.add(tf.layers.dense({ units: MODEL.outputs, activation: "linear" }));
  m.compile({ optimizer: tf.train.adam(MODEL.lr), loss: "meanSquaredError" });
  return m;
}

/** tf model -> obične JS težine (za brzu vožnju i čuvanje). */
export function exportWeights(m: tf.Sequential): ModelWeights {
  const layers: ModelWeights["layers"] = [];
  m.layers.forEach((layer, i) => {
    const [w, b] = layer.getWeights();
    layers.push({
      w: Array.from(w.dataSync()), b: Array.from(b.dataSync()),
      inSize: w.shape[0]!, outSize: w.shape[1]!,
      act: i === m.layers.length - 1 ? "linear" : "relu",
    });
  });
  return { layers };
}

/** Obične težine -> tf model (da trening nastavi gde je stao). */
export function importWeights(m: tf.Sequential, w: ModelWeights): void {
  m.layers.forEach((layer, i) => {
    const L = w.layers[i];
    layer.setWeights([tf.tensor2d(L.w, [L.inSize, L.outSize]), tf.tensor1d(L.b)]);
  });
}

/** Trening (behavior cloning): senzori -> komande čoveka. */
export async function trainModel(
  m: tf.Sequential, xs: number[][], ys: number[][],
  onEpoch?: (epoch: number, of: number, loss: number) => void,
): Promise<number> {
  const X = tf.tensor2d(xs), Y = tf.tensor2d(ys);
  let lastLoss = NaN;
  await m.fit(X, Y, {
    epochs: MODEL.epochs, batchSize: MODEL.batchSize, shuffle: true,
    callbacks: { onEpochEnd: async (e, logs) => { lastLoss = logs?.loss ?? NaN; onEpoch?.(e + 1, MODEL.epochs, lastLoss); await tf.nextFrame?.(); } },
  });
  X.dispose(); Y.dispose();
  return lastLoss;
}
