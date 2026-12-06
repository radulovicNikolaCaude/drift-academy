import type { Track } from "../physics";
import type { GameBackend } from "../net";
import type { Driver, ModelWeights, RunRecord } from "../shared/types";
import { AIDriver } from "./aiDriver";
import { buildDataset, DATASET, scoreRun } from "./dataset";
import { evaluateSkill } from "./evaluate";
import { createModel, exportWeights, importWeights, MODEL, trainModel } from "./model";

/** Poređenje modela: prvo što manje izletanja (pomoćnika), tek onda veći skill.
 *  Tako pobeđuje AI koji ne udara u zid, makar bio malo sporiji. */
const rank = (e: { skill: number; uses: number }) => -e.uses * 1000 + e.skill;

export type TrainProgress =
  | { phase: "data"; samples: number; runs: number }
  | { phase: "epoch"; epoch: number; of: number; loss: number }
  | { phase: "eval" }
  | { phase: "done"; oldSkill: number; newSkill: number; accepted: boolean }
  | { phase: "queued" }; // vožnja poslata laptopu, on trenira u pozadini (igrač ne čeka)

/**
 * Fasada ML modula: ostatak igre priča samo sa Brain-om.
 * - addRunAndTrain(): sačuva vožnju, istrenira, izmeri, zadrži bolji model
 * - driver: trenutni AI vozač (ili null ako još nije treniran)
 */
export class Brain {
  weights: ModelWeights | null = null;  // najbolji model (vozi shadow auto)
  skill = 0;
  private latest: ModelWeights | null = null; // poslednji treniran (trening nastavlja odavde)
  private busy = false;

  constructor(private backend: GameBackend, private track: Track) {}

  async init() {
    const saved = await this.backend.loadModel();
    if (saved) { this.weights = saved.weights; this.skill = saved.skill; }
  }

  /** Laptop trenira (server/api.ts); ovaj uređaj čeka pa preuzme nov model. */
  private async trainRemote(onProgress: ((p: TrainProgress) => void) | undefined, force: boolean) {
    const old = this.skill;
    this.busy = true;
    try {
      await this.backend.remoteTrain!(onProgress, force);
      await this.init();
    } finally {
      this.busy = false;
    }
    onProgress?.({ phase: "done", oldSkill: old, newSkill: this.skill, accepted: this.skill > old });
  }

  /** Shadow auto u igri: sa blagim šumom, da ne vozi svaki krug isto. */
  get driver(): Driver | null { return this.weights ? new AIDriver(this.weights, true) : null; }
  get isTraining() { return this.busy; }

  async addRunAndTrain(run: RunRecord, onProgress?: (p: TrainProgress) => void) {
    await this.backend.saveRun(run);
    // laptop server: trening ide u pozadini, igrač ne čeka; nov AI stiže sam (main.ts proverava verziju)
    if (this.backend.remoteTrain) { onProgress?.({ phase: "queued" }); return; }
    return this.train(onProgress, false);
  }

  /** force: i bez nove vožnje (admin "RETRAIN NOW"). */
  async train(onProgress?: (p: TrainProgress) => void, force = true) {
    if (this.backend.remoteTrain) return this.trainRemote(onProgress, force);
    if (this.busy) return;
    this.busy = true;
    try {
      const runs = await this.backend.getRuns();
      const { xs, ys, runsUsed } = buildDataset(runs);
      onProgress?.({ phase: "data", samples: xs.length, runs: runsUsed });
      if (xs.length < 200) { onProgress?.({ phase: "done", oldSkill: this.skill, newSkill: this.skill, accepted: false }); return; }

      // referenca za brzinu: tipičan (medijana) leteći krug vožnji od kojih AI uči, ne rekord
      const bestRuns = runs.filter(r => r.mode === "train" && r.progress >= DATASET.minProgress)
        .sort((a, b) => scoreRun(b) - scoreRun(a)).slice(0, DATASET.maxRuns);
      const laps = bestRuns.flatMap(r => r.lapTimesMs.slice(1)).sort((a, b) => a - b); // prvi krug je sa mesta
      const refLapMs = laps.length ? laps[Math.floor(laps.length / 2)] : null;

      const model = createModel();
      const start = this.latest ?? this.weights;
      if (start) importWeights(model, start); // nastavi od prethodnog znanja

      // Tokom treninga AI se testira na svakih MODEL.checkEvery epoha i pamti se najbolja verzija
      // (više šansi za napredak po vožnji; ranije se merio samo kraj treninga).
      const top = { weights: null as ModelWeights | null, skill: -1, uses: Infinity };
      await trainModel(model, xs, ys, (epoch, of, loss) => {
        if (epoch % MODEL.checkEvery === 0 || epoch === of) {
          const w = exportWeights(model);
          const e = evaluateSkill(new AIDriver(w), this.track, refLapMs);
          if (rank(e) >= rank(top)) { top.weights = w; top.skill = e.skill; top.uses = e.uses; }
        }
        onProgress?.({ phase: "epoch", epoch, of, loss });
      });
      this.latest = exportWeights(model); // sledeći trening nastavlja od kraja ovog
      model.dispose();
      const candidate = top.weights!;

      onProgress?.({ phase: "eval" });
      await new Promise(r => setTimeout(r, 0));
      const skill = top.skill;
      const old = this.skill;
      // trenutni model se meri ponovo po ISTIM pravilima (pravila i referentni krug se menjaju),
      // pa se novi poredi pošteno sa njim, a ne sa starim brojem
      const current = this.weights ? evaluateSkill(new AIDriver(this.weights), this.track, refLapMs) : null;
      // zadrži novi model samo ako nije gori: manje izletanja, ili isto izletanja i bar isti skill
      const accepted = !current || rank(top) >= rank(current);
      if (accepted) {
        // bolji model se uvek uzima; prikazani broj samo raste (referenca se pomera kad ljudi postanu brži)
        this.weights = candidate; this.skill = Math.max(this.skill, skill);
        await this.backend.saveModel(candidate, this.skill);
      }
      // ako novi model nije bolji, prikazani skill ostaje isti (ne pada kad ljudi postanu brži)
      onProgress?.({ phase: "done", oldSkill: old, newSkill: this.skill, accepted });
    } finally {
      this.busy = false;
    }
  }
}
