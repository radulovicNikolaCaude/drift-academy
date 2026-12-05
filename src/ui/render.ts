import { isDrifting, type Track } from "../physics";
import { WORLD_H, WORLD_W, type CarState } from "../shared/types";
import { PALETTE } from "./sprites";

export interface DrawCar { car: CarState; sprite: HTMLCanvasElement; alpha: number; smoke: boolean }
type Smoke = { x: number; y: number; vx: number; vy: number; life: number; max: number };

/** Crta stazu, tragove guma, dim i aute u canvas 480x270 (CSS ga skalira). */
export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private trackLayer = document.createElement("canvas");
  private marks = document.createElement("canvas");
  private mctx: CanvasRenderingContext2D;
  private smoke: Smoke[] = [];
  private stars: { x: number; y: number; p: number }[] = [];

  constructor(private canvas: HTMLCanvasElement, private track: Track) {
    canvas.width = WORLD_W; canvas.height = WORLD_H;
    this.ctx = canvas.getContext("2d")!;
    this.ctx.imageSmoothingEnabled = false;
    for (const c of [this.trackLayer, this.marks]) { c.width = WORLD_W; c.height = WORLD_H; }
    this.mctx = this.marks.getContext("2d")!;
    this.buildTrackLayer();
    for (let i = 0; i < 160; i++) this.stars.push({ x: Math.random() * WORLD_W | 0, y: Math.random() * WORLD_H | 0, p: Math.random() * 6 });
  }

  clearMarks() { this.mctx.clearRect(0, 0, WORLD_W, WORLD_H); this.smoke = []; }

  private buildTrackLayer() {
    const t = this.track, g = this.trackLayer.getContext("2d")!;
    const img = g.createImageData(WORLD_W, WORLD_H);
    const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    const put = (x: number, y: number, col: string) => {
      const [r, gg, b] = hex(col), i = (y * WORLD_W + x) * 4;
      img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 255;
    };
    // zakrivljenost po indeksu (za ivičnjake)
    const curv = t.pts.map((_, i) => {
      const a = t.tangent((i - 12 + t.n) % t.n), b = t.tangent((i + 12) % t.n);
      return Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
    });
    for (let y = 0; y < WORLD_H; y++) for (let x = 0; x < WORLD_W; x++) {
      const on = t.grid[y * WORLD_W + x] === 1;
      if (!on) { put(x, y, (x * 3 + y * 7) % 23 === 0 ? PALETTE.groundDot : PALETTE.ground); continue; }
      const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !t.isOnTrack(x + dx, y + dy));
      if (!edge) { put(x, y, (x * 7 + y * 13) % 17 === 0 ? PALETTE.asphaltDot : PALETTE.asphalt); continue; }
      const i = t.nearestIndex(x, y);
      const p = t.pts[i], h = t.tangent(i);
      const side = Math.cos(h) * (y - p.y) - Math.sin(h) * (x - p.x); // >0 desno od smera vožnje
      if (curv[i] > 0.45) put(x, y, Math.floor(i / 6) % 2 ? "#e8203a" : PALETTE.white);
      else put(x, y, side > 0 ? PALETTE.cyan : PALETTE.pink);
    }
    g.putImageData(img, 0, 0);
    // start/cilj: karirano preko staze
    const si = t.startIndex, p = t.pts[si], h = t.tangent(si);
    const nx = -Math.sin(h), ny = Math.cos(h), fx = Math.cos(h), fy = Math.sin(h);
    for (let s = -t.halfWidth + 1; s < t.halfWidth - 1; s += 2) for (let r = 0; r < 2; r++) {
      g.fillStyle = (Math.round(s / 2) + r) % 2 === 0 ? PALETTE.white : "#000";
      g.fillRect(Math.round(p.x + nx * s + fx * r * 2), Math.round(p.y + ny * s + fy * r * 2), 2, 2);
    }
  }

  draw(cars: DrawCar[], time: number, dt: number) {
    const ctx = this.ctx;
    // tragovi guma i dim
    for (const d of cars) {
      if (!isDrifting(d.car)) continue;
      const c = Math.cos(d.car.heading), s = Math.sin(d.car.heading);
      for (const side of [-4, 4]) {
        const wx = d.car.x - 5 * c - side * s, wy = d.car.y - 5 * s + side * c;
        this.mctx.fillStyle = d.smoke ? "rgba(3,2,8,0.9)" : "rgba(41,243,255,0.25)";
        this.mctx.fillRect(Math.round(wx), Math.round(wy), 1, 1);
        if (d.smoke && Math.random() < 0.8) this.smoke.push({
          x: wx, y: wy, vx: -d.car.vx * 0.12 + (Math.random() - 0.5) * 14, vy: -d.car.vy * 0.12 + (Math.random() - 0.5) * 14,
          life: 0, max: 0.6 + Math.random() * 0.8,
        });
      }
    }
    this.mctx.globalCompositeOperation = "destination-out";
    this.mctx.fillStyle = "rgba(0,0,0,0.004)";
    this.mctx.fillRect(0, 0, WORLD_W, WORLD_H);
    this.mctx.globalCompositeOperation = "source-over";

    ctx.drawImage(this.trackLayer, 0, 0);
    for (const st of this.stars) {
      if (this.track.isOnTrack(st.x, st.y)) continue;
      if (Math.sin(time * 2 + st.p) > 0) { ctx.fillStyle = PALETTE.white; ctx.globalAlpha = 0.5; ctx.fillRect(st.x, st.y, 1, 1); }
    }
    ctx.globalAlpha = 1;
    ctx.drawImage(this.marks, 0, 0);

    for (const d of cars) {
      ctx.save();
      ctx.globalAlpha = d.alpha;
      ctx.translate(Math.round(d.car.x), Math.round(d.car.y));
      ctx.rotate(d.car.heading);
      ctx.drawImage(d.sprite, -9, -5.5);
      ctx.restore();
    }

    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const p = this.smoke[i];
      p.life += dt;
      if (p.life > p.max) { this.smoke.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; p.vy *= 0.96;
      const k = p.life / p.max, size = Math.round(1 + k * 5);
      ctx.globalAlpha = 0.5 * (1 - k);
      ctx.fillStyle = k < 0.3 ? "#ffffff" : "#b9b3e6";
      ctx.fillRect(Math.round(p.x - size / 2), Math.round(p.y - size / 2), size, size);
    }
    ctx.globalAlpha = 1;
  }
}
