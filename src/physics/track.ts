import { WORLD_H, WORLD_W } from "../shared/types";
import { CAR_LENGTH, CAR_WIDTH } from "./car";

type P = { x: number; y: number };

// Centralna linija staze (kontrolne tačke, zatvorena petlja, smer kazaljke).
// Menjaj ove tačke da dobiješ drugu stazu.
export const DEFAULT_TRACK_POINTS: P[] = [
  { x: 95, y: 52 }, { x: 210, y: 42 }, { x: 330, y: 48 }, { x: 420, y: 62 },
  { x: 448, y: 125 }, { x: 418, y: 205 }, { x: 345, y: 222 }, { x: 300, y: 175 },
  { x: 245, y: 150 }, { x: 190, y: 190 }, { x: 140, y: 228 }, { x: 62, y: 210 },
  { x: 40, y: 135 },
];

export class Track {
  readonly halfWidth: number;
  readonly pts: P[] = [];          // gusto uzorkovana centralna linija
  readonly grid: Uint8Array;       // 1 = asfalt, 0 = van staze
  readonly n: number;
  readonly startIndex: number;     // start/cilj linija (na pravcu)

  // širina 40 (bilo 30): ljudi su na 30 izletali 20-50% vremena; najuži razmak delova staze je ~71 px, pa se ne spajaju
  constructor(control: P[] = DEFAULT_TRACK_POINTS, width = 40, samples = 600) {
    this.halfWidth = width / 2;
    // Catmull-Rom spline kroz kontrolne tačke
    const m = control.length;
    const per = Math.ceil(samples / m);
    for (let i = 0; i < m; i++) {
      const p0 = control[(i - 1 + m) % m], p1 = control[i], p2 = control[(i + 1) % m], p3 = control[(i + 2) % m];
      for (let k = 0; k < per; k++) {
        const t = k / per, t2 = t * t, t3 = t2 * t;
        this.pts.push({
          x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
          y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
        });
      }
    }
    this.n = this.pts.length;
    this.startIndex = Math.floor(per * 1.5); // sredina gornjeg pravca
    // Rasterizuj stazu u mrežu (za senzore i proveru "na stazi")
    this.grid = new Uint8Array(WORLD_W * WORLD_H);
    const r = this.halfWidth, r2 = r * r;
    for (const p of this.pts) {
      for (let y = Math.floor(p.y - r); y <= Math.ceil(p.y + r); y++) {
        if (y < 0 || y >= WORLD_H) continue;
        for (let x = Math.floor(p.x - r); x <= Math.ceil(p.x + r); x++) {
          if (x < 0 || x >= WORLD_W) continue;
          const dx = x + 0.5 - p.x, dy = y + 0.5 - p.y;
          if (dx * dx + dy * dy <= r2) this.grid[y * WORLD_W + x] = 1;
        }
      }
    }
  }

  isOnTrack(x: number, y: number): boolean {
    const xi = Math.floor(x), yi = Math.floor(y);
    if (xi < 0 || yi < 0 || xi >= WORLD_W || yi >= WORLD_H) return false;
    return this.grid[yi * WORLD_W + xi] === 1;
  }

  /** Najbliža tačka centralne linije; `hint` ubrzava pretragu (lokalno oko prethodne). */
  nearestIndex(x: number, y: number, hint = -1): number {
    let best = 0, bestD = Infinity;
    const scan = (i: number) => {
      const p = this.pts[(i + this.n) % this.n];
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bestD) { bestD = d; best = (i + this.n) % this.n; }
    };
    if (hint >= 0) for (let i = hint - 25; i <= hint + 25; i++) scan(i);
    else for (let i = 0; i < this.n; i++) scan(i);
    return best;
  }

  /** Pravac staze (rad) u tački i. */
  tangent(i: number): number {
    const a = this.pts[(i - 2 + this.n) % this.n], b = this.pts[(i + 2) % this.n];
    return Math.atan2(b.y - a.y, b.x - a.x);
  }

  /** Startna pozicija iza linije, okrenuta niz stazu i pomerena po traci (lane -1..1). */
  startPose(lane = 0) {
    const p = this.pts[this.startIndex], h = this.tangent(this.startIndex);
    const fx = Math.cos(h), fy = Math.sin(h), nx = -fy, ny = fx;
    const off = lane * this.halfWidth * 0.45;
    const behind = CAR_LENGTH / 2 + 4;
    return { x: p.x - fx * behind + nx * off, y: p.y - fy * behind + ny * off, heading: h };
  }

  /** Proverava da li je ceo auto prešao startno-ciljnu kapiju u smeru staze. */
  crossedStartLine(previous: P & { heading: number }, current: P & { heading: number }): boolean {
    const line = this.pts[this.startIndex], h = this.tangent(this.startIndex);
    const fx = Math.cos(h), fy = Math.sin(h), nx = -fy, ny = fx;
    const along = (p: P) => (p.x - line.x) * fx + (p.y - line.y) * fy;
    const across = (p: P) => (p.x - line.x) * nx + (p.y - line.y) * ny;
    const alongExtent = (heading: number) => {
      const relative = heading - h;
      return Math.abs(Math.cos(relative)) * CAR_LENGTH / 2 + Math.abs(Math.sin(relative)) * CAR_WIDTH / 2;
    };
    const acrossExtent = (heading: number) => {
      const relative = heading - h;
      return Math.abs(Math.sin(relative)) * CAR_LENGTH / 2 + Math.abs(Math.cos(relative)) * CAR_WIDTH / 2;
    };
    const previousAlong = along(previous), currentAlong = along(current);

    return previousAlong <= alongExtent(previous.heading)
      && currentAlong > alongExtent(current.heading)
      && currentAlong > previousAlong
      && Math.abs(across(previous)) <= this.halfWidth + acrossExtent(previous.heading)
      && Math.abs(across(current)) <= this.halfWidth + acrossExtent(current.heading);
  }
}
