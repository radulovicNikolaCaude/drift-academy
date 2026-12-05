// ============================================================
//  UGOVOR IZMEĐU MODULA. Menjaj samo uz dogovor celog tima!
//  physics  -> stanje auta, staza, senzori
//  ml       -> snimanje, trening, AI vozač, AI skill
//  net      -> čuvanje podataka (sad lokalno, kasnije server)
//  ui/game  -> crtanje, meni, HUD, modovi igre
// ============================================================

/** Svet je fiksne veličine u "pikselima scene"; canvas se samo skalira. */
export const WORLD_W = 480;
export const WORLD_H = 270;

/** Fizika ide fiksnim korakom. */
export const PHYSICS_HZ = 60;
/** Snimanje i odluke AI-a idu na svaki drugi korak fizike. */
export const DECISION_EVERY = 2; // => 30 Hz

/** Komande auta (od čoveka ili AI-a). */
export interface Controls {
  steer: number;     // -1 (levo) .. 1 (desno)
  throttle: number;  // 0..1
  brake: number;     // 0..1
  handbrake: number; // 0..1
}

export const NO_CONTROLS: Controls = { steer: 0, throttle: 0, brake: 0, handbrake: 0 };

/** Stanje auta u svetu. */
export interface CarState {
  x: number; y: number;
  heading: number;      // rad
  vx: number; vy: number;
  angVel: number;       // rad/s
  onTrack: boolean;
  trackIndex: number;   // najbliža tačka centralne linije
  progress: number;     // pređeni krugovi (1.0 = ceo krug), može i unazad
  driftAngle: number;   // rad, ugao između nosa i pravca kretanja
  speed: number;
}

/** Koliko brojeva AI dobija kao ulaz (vidi physics/sensors.ts). */
export const SENSOR_COUNT = 10;
/** Broj zraka (mini lidar) unutar SENSOR_COUNT. */
export const RAY_COUNT = 7;

/** Jedan snimljeni trenutak: šta auto vidi -> šta je čovek pritisnuo. */
export interface Sample {
  s: number[];                              // senzori, dužina SENSOR_COUNT
  c: [number, number, number, number];      // steer, throttle, brake, handbrake
  on: boolean;                              // da li je auto bio na stazi
}

/** Jedna vožnja (TRAIN mod). */
export interface RunRecord {
  id: string;
  mode: "train" | "rush";
  createdAt: number;
  durationMs: number;
  progress: number;        // koliko krugova pređeno
  lapTimesMs: number[];
  offTrackCount: number;
  samples: Sample[];
}

/** Bilo ko ko vozi auto: čovek (tastatura) ili AI. */
export interface Driver {
  decide(sensors: number[]): Controls;
}

/** Zbirna statistika za meni i admin. */
export interface Stats {
  aiSkill: number;        // 0..100
  humanLaps: number;
  runs: number;
  samples: number;
  trainedAt: number | null;
}

/** Rang lista za RUSH. */
export interface ScoreEntry {
  name: string;   // 3 slova
  lapMs: number;  // najbolji krug
  totalMs: number;
  at: number;
}

/** Težine mreže u običnom JS formatu (AI vozi bez TF.js, brzo). */
export interface ModelWeights {
  layers: { w: number[]; b: number[]; inSize: number; outSize: number; act: "relu" | "linear" }[];
}
