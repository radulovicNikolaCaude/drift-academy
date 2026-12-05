import type { Track } from "../physics";
import type { GameBackend } from "../net";
import type { Driver, ModelWeights, RunRecord } from "../shared/types";
import { AIDriver } from "./aiDriver";
import { buildDataset } from "./dataset";
import { evaluateSkill } from "./evaluate";
import { createModel, exportWeights, importWeights, trainModel } from "./model";

export type TrainProgress =
  | { phase: "data"; samples: number; runs: number }
  | { phase: "epoch"; epoch: number; of: number; loss: number }
  | { phase: "eval" }
  | { phase: "done"; oldSkill: number; newSkill: number; accepted: boolean };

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

  get driver(): Driver | null { return this.weights ? new AIDriver(this.weights) : null; }
  get isTraining() { return this.busy; }

  async addRunAndTrain(run: RunRecord, onProgress?: (p: TrainProgress) => void) {
    await this.backend.saveRun(run);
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

      const model = createModel();
      const start = this.latest ?? this.weights;
      if (start) importWeights(model, start); // nastavi od prethodnog znanja
      await trainModel(model, xs, ys, (epoch, of, loss) => onProgress?.({ phase: "epoch", epoch, of, loss }));
      const candidate = exportWeights(model);
      this.latest = candidate;
      model.dispose();

      onProgress?.({ phase: "eval" });
      await new Promise(r => setTimeout(r, 0));
      // referenca: najbolji ljudski krug iz svih vožnji
      const laps = runs.flatMap(r => r.lapTimesMs.slice(1)); // prvi krug je sa mesta
      const refLapMs = laps.length ? Math.min(...laps) : null;
      const { skill } = evaluateSkill(new AIDriver(candidate), this.track, refLapMs);
      const old = this.skill;
      // zadrži novi model samo ako nije gori (bar ne pada bez razloga)
      const accepted = !this.weights || skill >= old;
      if (accepted) {
        this.weights = candidate; this.skill = skill;
        await this.backend.saveModel(candidate, skill);
      }
      onProgress?.({ phase: "done", oldSkill: old, newSkill: this.skill, accepted });
    } finally {
      this.busy = false;
    }
  }
}
