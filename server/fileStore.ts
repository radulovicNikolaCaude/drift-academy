// Čuvanje podataka na laptopu (folder data/). Isti GameBackend interfejs kao u igri,
// pa ga koriste i API server i proces za trening.
import fs from "node:fs";
import path from "node:path";
import type { GameBackend } from "../src/net";
import { addLessonTo, type TeacherEntry } from "../src/net/backend";
import type { ModelWeights, RunRecord, ScoreEntry, Stats } from "../src/shared/types";

interface RunStats { runs: number; samples: number; humanLaps: number }
interface SavedModel { weights: ModelWeights; skill: number; trainedAt: number }

export class FileStore implements GameBackend {
  private runsDir: string;
  constructor(private dir: string) {
    this.runsDir = path.join(dir, "runs");
    fs.mkdirSync(this.runsDir, { recursive: true });
  }

  private file(name: string) { return path.join(this.dir, name); }
  private read<T>(name: string): T | null {
    try { return JSON.parse(fs.readFileSync(this.file(name), "utf8")) as T; } catch { return null; }
  }
  /** Upis preko privremenog fajla, da se fajl nikad ne pročita napola upisan. */
  private write(name: string, v: unknown) {
    const tmp = this.file(`${name}.${process.pid}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(v));
    fs.renameSync(tmp, this.file(name));
  }

  async saveRun(run: RunRecord) {
    fs.writeFileSync(path.join(this.runsDir, `${run.id.replace(/[^a-z0-9]/gi, "")}.json`), JSON.stringify(run));
    const st = this.read<RunStats>("runstats.json") ?? { runs: 0, samples: 0, humanLaps: 0 };
    this.write("runstats.json", { runs: st.runs + 1, samples: st.samples + run.samples.length, humanLaps: st.humanLaps + Math.floor(run.progress) });
  }
  async getRuns() {
    return fs.readdirSync(this.runsDir).filter(f => f.endsWith(".json")).flatMap(f => {
      try { return [JSON.parse(fs.readFileSync(path.join(this.runsDir, f), "utf8")) as RunRecord]; } catch { return []; }
    });
  }

  async saveModel(weights: ModelWeights, skill: number) { this.write("model.json", { weights, skill, trainedAt: Date.now() }); }
  async loadModel() {
    const m = this.read<SavedModel>("model.json");
    return m ? { weights: m.weights, skill: m.skill } : null;
  }
  /** Kad je model poslednji put sačuvan (služi kao "verzija" modela). */
  savedAt(): number { return this.read<SavedModel>("model.json")?.trainedAt ?? 0; }

  async getStats(): Promise<Stats> {
    const st = this.read<RunStats>("runstats.json") ?? { runs: 0, samples: 0, humanLaps: 0 };
    const m = this.read<SavedModel>("model.json");
    return { ...st, aiSkill: m?.skill ?? 0, trainedAt: m?.trainedAt ?? null };
  }

  async getLeaderboard(limit = 8) { return (this.read<ScoreEntry[]>("leaderboard.json") ?? []).slice(0, limit); }
  async submitScore(entry: ScoreEntry) {
    const all = this.read<ScoreEntry[]>("leaderboard.json") ?? [];
    all.push(entry);
    all.sort((a, b) => a.lapMs - b.lapMs);
    this.write("leaderboard.json", all.slice(0, 100));
    return all.indexOf(entry) + 1;
  }

  async getTeachers(limit = 8) { return (this.read<TeacherEntry[]>("teachers.json") ?? []).slice(0, limit); }
  async addLesson(name: string, points: number) {
    const { all, place } = addLessonTo(this.read<TeacherEntry[]>("teachers.json") ?? [], name, points);
    this.write("teachers.json", all);
    return place;
  }

  async resetAll() {
    fs.rmSync(this.runsDir, { recursive: true, force: true });
    fs.mkdirSync(this.runsDir, { recursive: true });
    for (const f of ["runstats.json", "model.json", "leaderboard.json", "teachers.json"]) fs.rmSync(this.file(f), { force: true });
  }
}
