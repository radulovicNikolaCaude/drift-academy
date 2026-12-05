import type { ModelWeights, RunRecord, ScoreEntry, Stats } from "../shared/types";
import type { GameBackend } from "./backend";

/** Backend u memoriji: za testove i za Node skripte. */
export class MemoryBackend implements GameBackend {
  runs: RunRecord[] = [];
  model: { weights: ModelWeights; skill: number } | null = null;
  scores: ScoreEntry[] = [];
  async saveRun(r: RunRecord) { this.runs.push(r); }
  async getRuns() { return this.runs; }
  async saveModel(weights: ModelWeights, skill: number) { this.model = { weights, skill }; }
  async loadModel() { return this.model; }
  async getStats(): Promise<Stats> {
    return { aiSkill: this.model?.skill ?? 0, humanLaps: this.runs.reduce((s, r) => s + Math.floor(r.progress), 0), runs: this.runs.length, samples: this.runs.reduce((s, r) => s + r.samples.length, 0), trainedAt: null };
  }
  async getLeaderboard(limit = 8) { return this.scores.slice(0, limit); }
  async submitScore(e: ScoreEntry) { this.scores.push(e); this.scores.sort((a, b) => a.lapMs - b.lapMs); return this.scores.indexOf(e) + 1; }
  async resetAll() { this.runs = []; this.model = null; this.scores = []; }
}
