import { mirrorSensors } from "../physics";
import type { RunRecord } from "../shared/types";

export const DATASET = {
  dropBeforeCrashSamples: 30, // ~1 s pre izletanja se baca
  minProgress: 0.15,          // vožnje kraće od 15% kruga se ignorišu
  maxRuns: 80,                // koristimo samo najbolje vožnje
  maxSamples: 30000,
  mirror: true,               // dupla podataka (ogledalo levo/desno)
};

/** Ocena vožnje: koliko kruga u sekundi, minus kazna za izletanja. */
export function scoreRun(r: RunRecord): number {
  return (r.progress / Math.max(1, r.durationMs / 1000)) * (1 / (1 + 0.15 * r.offTrackCount));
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
      xs.push(S[i].s); ys.push([...S[i].c]);
      if (DATASET.mirror) {
        xs.push(mirrorSensors(S[i].s));
        ys.push([-S[i].c[0], S[i].c[1], S[i].c[2], S[i].c[3]]);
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
