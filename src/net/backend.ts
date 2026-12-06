import type { ModelWeights, RunRecord, ScoreEntry, Stats } from "../shared/types";
import type { TrainProgress } from "../ml";

/**
 * Sve što igra čuva ide kroz ovaj interfejs.
 * Sada: LocalBackend (IndexedDB u browseru, radi offline).
 * Kasnije (net tim): ServerBackend preko Socket.IO -> Node + SQLite,
 * da svi laptopovi/telefoni na štandu dele iste vožnje i isti AI.
 */
/** Rang lista učitelja (TRAIN JET): ko je AI-u dao najviše čistih trenutaka vožnje. */
export interface TeacherEntry { name: string; points: number; lessons: number }

/** Dodaj lekciju u listu (isti igrač se sabira) i vrati sortiranu listu + mesto igrača. */
export function addLessonTo(all: TeacherEntry[], name: string, points: number) {
  const n = name.slice(0, 8).toUpperCase();
  let e = all.find(t => t.name === n);
  if (!e) { e = { name: n, points: 0, lessons: 0 }; all.push(e); }
  e.points += Math.max(0, Math.round(points)); e.lessons++;
  all.sort((a, b) => b.points - a.points);
  return { all: all.slice(0, 200), place: all.indexOf(e) + 1 };
}

export interface GameBackend {
  saveRun(run: RunRecord): Promise<void>;
  getRuns(): Promise<RunRecord[]>;
  saveModel(weights: ModelWeights, skill: number): Promise<void>;
  loadModel(): Promise<{ weights: ModelWeights; skill: number } | null>;
  getStats(): Promise<Stats>;
  getLeaderboard(limit?: number): Promise<ScoreEntry[]>;
  submitScore(entry: ScoreEntry): Promise<number>; // vraća mesto na listi (1 = prvi)
  resetAll(): Promise<void>;

  /** Rang lista učitelja (TRAIN JET). */
  getTeachers?(limit?: number): Promise<TeacherEntry[]>;
  addLesson?(name: string, points: number): Promise<number>; // vraća mesto

  // --- samo ServerBackend (laptop na štandu) ---
  /** Ako postoji: AI trenira laptop, a ovaj uređaj samo čeka rezultat (vožnja je već poslata preko saveRun). */
  remoteTrain?(onProgress?: (p: TrainProgress) => void, force?: boolean): Promise<void>;
  /** Verzija modela na serveru; menja se kad laptop sačuva nov model. */
  modelVersion?(): Promise<number>;
  /** LAN adresa igre za QR kod (npr. http://192.168.1.23:5173/). */
  shareUrl?(): Promise<string | null>;
  /** Maintenance: kad je uključen, telefoni ne mogu da igraju. Menja ga samo laptop. */
  getMaintenance?(): Promise<boolean>;
  setMaintenance?(on: boolean): Promise<boolean>;
}
