import type { ModelWeights, RunRecord, ScoreEntry, Stats } from "../shared/types";
import type { TrainProgress } from "../ml";
import type { GameBackend, TeacherEntry } from "./backend";

interface Status { training: boolean; progress: TrainProgress | null; finished: number; skill: number; version: number; runs: number }

const WAIT_MAX_MS = 5 * 60 * 1000;

/**
 * Laptop na štandu (server/api.ts): svi telefoni na istom Wi-Fi-ju dele vožnje,
 * AI model i leaderboard. AI trenira samo laptop.
 */
export class ServerBackend implements GameBackend {
  private waitFor: number | null = null; // trening koji uključuje poslednju poslatu vožnju

  constructor(private base = "") {}

  /** Da li server postoji (npr. kad je igra otvorena kao običan statički sajt, nema ga). */
  static async available(base = ""): Promise<boolean> {
    try { return (await fetch(`${base}/api/status`, { cache: "no-store" })).ok; } catch { return false; }
  }

  private async get<T>(path: string): Promise<T> {
    const r = await fetch(this.base + path, { cache: "no-store" });
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return r.json() as Promise<T>;
  }
  private async post<T>(path: string, body?: unknown): Promise<T> {
    const r = await fetch(this.base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? null) });
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return r.json() as Promise<T>;
  }

  async saveRun(run: RunRecord) { this.waitFor = (await this.post<{ waitFor: number }>("/api/run", run)).waitFor; }
  getRuns() { return this.get<RunRecord[]>("/api/runs"); }

  // Model čuva samo laptop posle svog treninga; telefoni ga ne šalju.
  async saveModel(_weights: ModelWeights, _skill: number) {}
  loadModel() { return this.get<{ weights: ModelWeights; skill: number } | null>("/api/model"); }

  getStats() { return this.get<Stats>("/api/stats"); }
  getLeaderboard(limit = 8) { return this.get<ScoreEntry[]>(`/api/leaderboard?limit=${limit}`); }
  async submitScore(entry: ScoreEntry) { return (await this.post<{ place: number }>("/api/score", entry)).place; }
  async resetAll() { await this.post("/api/reset"); }
  getTeachers(limit = 8) { return this.get<TeacherEntry[]>(`/api/teachers?limit=${limit}`); }
  async addLesson(name: string, points: number) { return (await this.post<{ place: number }>("/api/lesson", { name, points })).place; }

  async remoteTrain(onProgress?: (p: TrainProgress) => void, force = false) {
    let target = this.waitFor;
    if (force || target === null) target = (await this.post<{ waitFor: number }>("/api/train")).waitFor;
    this.waitFor = null;
    const t0 = Date.now();
    let lastEpoch = -1;
    while (Date.now() - t0 < WAIT_MAX_MS) {
      const st = await this.get<Status>("/api/status").catch(() => null);
      if (st && st.finished >= target) return;
      const p = st?.progress;
      if (p && onProgress && (p.phase !== "epoch" || p.epoch !== lastEpoch)) {
        if (p.phase === "epoch") lastEpoch = p.epoch;
        onProgress(p);
      }
      await new Promise(r => setTimeout(r, 400));
    }
  }

  async modelVersion() { return (await this.get<Status>("/api/status")).version; }

  async getMaintenance() { return (await this.get<{ on: boolean }>("/api/maintenance")).on; }
  async setMaintenance(on: boolean) { return (await this.post<{ on: boolean }>("/api/maintenance", { on })).on; }

  async shareUrl() {
    try { return (await this.get<{ urls: string[] }>("/api/lan")).urls[0] ?? null; } catch { return null; }
  }
}
