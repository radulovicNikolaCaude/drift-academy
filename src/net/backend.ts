import type { ModelWeights, RunRecord, ScoreEntry, Stats } from "../shared/types";

/**
 * Sve što igra čuva ide kroz ovaj interfejs.
 * Sada: LocalBackend (IndexedDB u browseru, radi offline).
 * Kasnije (net tim): ServerBackend preko Socket.IO -> Node + SQLite,
 * da svi laptopovi/telefoni na štandu dele iste vožnje i isti AI.
 */
export interface GameBackend {
  saveRun(run: RunRecord): Promise<void>;
  getRuns(): Promise<RunRecord[]>;
  saveModel(weights: ModelWeights, skill: number): Promise<void>;
  loadModel(): Promise<{ weights: ModelWeights; skill: number } | null>;
  getStats(): Promise<Stats>;
  getLeaderboard(limit?: number): Promise<ScoreEntry[]>;
  submitScore(entry: ScoreEntry): Promise<number>; // vraća mesto na listi (1 = prvi)
  resetAll(): Promise<void>;
}
