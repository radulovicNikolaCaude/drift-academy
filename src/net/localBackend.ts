import type { ModelWeights, RunRecord, ScoreEntry, Stats } from "../shared/types";
import { addLessonTo, type GameBackend, type TeacherEntry } from "./backend";

const DB_NAME = "drift-academy";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("runs", { keyPath: "id" });
      req.result.createObjectStore("kv");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(db: IDBDatabase, store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const r = fn(db.transaction(store, mode).objectStore(store));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** Lokalno čuvanje u browseru (IndexedDB). Radi bez interneta. */
export class LocalBackend implements GameBackend {
  private db = openDb();

  private async kvGet<T>(key: string): Promise<T | undefined> { return tx(await this.db, "kv", "readonly", s => s.get(key)); }
  private async kvSet(key: string, v: unknown) { await tx(await this.db, "kv", "readwrite", s => s.put(v, key)); }

  async saveRun(run: RunRecord) {
    await tx(await this.db, "runs", "readwrite", s => s.put(run));
    const st = await this.getStats();
    await this.kvSet("stats", { ...st, runs: st.runs + 1, samples: st.samples + run.samples.length, humanLaps: st.humanLaps + Math.floor(run.progress) });
  }
  async getRuns() { return tx<RunRecord[]>(await this.db, "runs", "readonly", s => s.getAll()); }

  async saveModel(weights: ModelWeights, skill: number) {
    await this.kvSet("model", { weights, skill });
    const st = await this.getStats();
    await this.kvSet("stats", { ...st, aiSkill: skill, trainedAt: Date.now() });
  }
  async loadModel() { return (await this.kvGet<{ weights: ModelWeights; skill: number }>("model")) ?? null; }

  async getStats(): Promise<Stats> {
    return (await this.kvGet<Stats>("stats")) ?? { aiSkill: 0, humanLaps: 0, runs: 0, samples: 0, trainedAt: null };
  }

  async getLeaderboard(limit = 8) {
    const all = (await this.kvGet<ScoreEntry[]>("leaderboard")) ?? [];
    return all.slice(0, limit);
  }
  async getTeachers(limit = 8) { return ((await this.kvGet<TeacherEntry[]>("teachers")) ?? []).slice(0, limit); }
  async addLesson(name: string, points: number) {
    const { all, place } = addLessonTo((await this.kvGet<TeacherEntry[]>("teachers")) ?? [], name, points);
    await this.kvSet("teachers", all);
    return place;
  }
  async submitScore(entry: ScoreEntry) {
    const all = (await this.kvGet<ScoreEntry[]>("leaderboard")) ?? [];
    all.push(entry);
    all.sort((a, b) => a.lapMs - b.lapMs);
    await this.kvSet("leaderboard", all.slice(0, 100));
    return all.indexOf(entry) + 1;
  }

  async resetAll() {
    const db = await this.db;
    await tx(db, "runs", "readwrite", s => s.clear());
    await tx(db, "kv", "readwrite", s => s.clear());
  }
}
