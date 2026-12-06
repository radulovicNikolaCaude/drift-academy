import { mirrorSensors } from "../physics";
import type { RunRecord } from "../shared/types";

export const DATASET = {
  dropBeforeCrashSamples: 6,  // ~0.2 s pre izletanja se baca (bilo 1 s: ljudi često izleću, pa su nestajale krivine)
  minProgress: 0.15,          // vožnje kraće od 15% kruga se ignorišu
  maxRuns: 30,                // uči od 30 najboljih vožnji (80 je uprosečavalo loše, 15 se skoro nije menjalo)
  maxSamples: 60000,          // bilo 30000 (krivine se dupliraju, pa ima više uzoraka)
  mirror: true,               // dupla podataka (ogledalo levo/desno)
  sensorNoise: 0.015,         // sitan šum na senzorima: AI uči da vozi sigurnije, ne samo tačnu putanju
  cornerExtra: 1.7,           // trenuci u krivini (jak volan, kočnica, pušten gas) ulaze još ovoliko puta (u proseku; bilo 1)
};

/** Krivina: čovek jako skreće, koči ili je pustio gas. */
const isCorner = (c: number[]) => Math.abs(c[0]) > 0.5 || c[2] > 0.5 || c[1] < 0.5;

/** Senzori sa sitnim šumom (svaki trening dobije drugačiji šum). */
const jitter = (s: number[]) => s.map(v => v + (Math.random() - 0.5) * 2 * DATASET.sensorNoise);

/** Ocena vožnje: koliko kruga u sekundi, minus kazna za izletanja. */
export function scoreRun(r: RunRecord): number {
  return (r.progress / Math.max(1, r.durationMs / 1000)) * (1 / (1 + 0.15 * r.offTrackCount));
}

/** Koliko trenutaka vožnje AI može da koristi (na stazi i ne tik pre izletanja). */
export function usableMoments(run: RunRecord): number {
  const S = run.samples, bad = new Uint8Array(S.length);
  for (let i = 0; i < S.length; i++) {
    if (!S[i].on) for (let k = 0; k <= DATASET.dropBeforeCrashSamples && i - k >= 0; k++) bad[i - k] = 1;
  }
  return S.length - bad.reduce((a, b) => a + b, 0);
}

/** Filtrira dobre trenutke iz najboljih vožnji i pravi (xs, ys) za trening. */
export function buildDataset(runs: RunRecord[]) {
  const good = runs
    .filter(r => r.mode === "train" && r.progress >= DATASET.minProgress)
    .sort((a, b) => scoreRun(b) - scoreRun(a))
    .slice(0, DATASET.maxRuns);

  const xs: number[][] = [];
  const ys: number[][] = [];
  let dropped = 0;
  for (const run of good) {
    const S = run.samples;
    // označi loše: van staze ili tik pre izletanja
    const bad = new Uint8Array(S.length);
    for (let i = 0; i < S.length; i++) {
      if (!S[i].on) {
        bad[i] = 1;
        for (let k = 1; k <= DATASET.dropBeforeCrashSamples && i - k >= 0; k++) bad[i - k] = 1;
      }
    }
    for (let i = 0; i < S.length; i++) {
      if (bad[i]) { dropped++; continue; }
      // decimalni deo = verovatnoća još jedne kopije (1.7 -> 1 ili 2 dodatne, u proseku 1.7)
      const extra = isCorner(S[i].c) ? Math.floor(DATASET.cornerExtra) + (Math.random() < DATASET.cornerExtra % 1 ? 1 : 0) : 0;
      const copies = 1 + extra;
      for (let k = 0; k < copies; k++) {
        xs.push(jitter(S[i].s)); ys.push([...S[i].c]);
        if (DATASET.mirror) {
          xs.push(jitter(mirrorSensors(S[i].s)));
          ys.push([-S[i].c[0], S[i].c[1], S[i].c[2], S[i].c[3]]);
        }
      }
    }
  }
  // ako ima previše, uzmi nasumičan podskup
  while (xs.length > DATASET.maxSamples) {
    const i = Math.floor(Math.random() * xs.length);
    xs[i] = xs[xs.length - 1]; xs.pop();
    ys[i] = ys[ys.length - 1]; ys.pop();
  }
  return { xs, ys, runsUsed: good.length, dropped };
}
