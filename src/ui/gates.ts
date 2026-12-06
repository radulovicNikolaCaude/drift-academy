// IDE kapije kao slalom na skijanju: dve zastavice (po jedna sa svake strane staze) sa JetBrains IDE logom.
// Samo crtež: ne utiče na fiziku ni na senzore (AI vozi isto). Štap se crta u canvas-u, zastava je HTML
// (oštar logo) i vijori se; kad igrač prođe kroz kapiju, zastave se jače zanjišu uz kratak "ding".
import type { Track } from "../physics";
import { WORLD_H, WORLD_W, type CarState } from "../shared/types";
import { sfx } from "./audio";
import pycharmUrl from "./brand/pycharm.svg";
import clionUrl from "./brand/clion.svg";
import webstormUrl from "./brand/webstorm.svg";
import intellijUrl from "./brand/intellij.svg";

const IDES = [
  { url: intellijUrl, color: "#fe315d" },
  { url: pycharmUrl, color: "#21d789" },
  { url: webstormUrl, color: "#07c3f2" },
  { url: clionUrl, color: "#ed358c" },
];
const GATES = 6;          // broj kapija na stazi
const POLE = 14;          // visina štapa (px scene)
const FLAG_W = 16, FLAG_H = 15; // bilo 14x12
const OUT = 4;            // koliko je štap van ivice staze
const PASS_S = 1.5;       // koliko traje jače vijorenje posle prolaska

type Flag = { x: number; y: number; el: HTMLElement; phase: number };
type Gate = { i: number; cx: number; cy: number; flags: Flag[]; excited: number; cooldown: number };

const pct = (v: number, of: number) => `${(v / of) * 100}%`;

export class GateFlags {
  private gates: Gate[] = [];

  /** layer: element preko canvas-a iste veličine (tu idu zastave kao HTML). */
  constructor(private track: Track, layer: HTMLElement) {
    const t = track, d = t.halfWidth + OUT;
    for (let g = 0; g < GATES; g++) {
      const base = Math.floor(((g + 0.15) / GATES) * t.n);
      // ako ne staje na ekran, pomeri kapiju malo napred/nazad duž staze
      for (const shift of [0, 15, -15, 30, -30, 45, -45]) {
        const i = (base + shift + t.n) % t.n, p = t.pts[i], h = t.tangent(i);
        const nx = -Math.sin(h), ny = Math.cos(h);
        const ends = [1, -1].map(s => ({ x: Math.round(p.x + nx * d * s), y: Math.round(p.y + ny * d * s) }));
        if (!ends.every(e => this.fits(e.x, e.y))) continue;
        const ide = IDES[g % IDES.length];
        this.gates.push({ i, cx: p.x, cy: p.y, excited: 0, cooldown: 0, flags: ends.map(e => this.addFlag(layer, e.x, e.y, ide)) });
        break;
      }
    }
  }

  /** Štap i zastava moraju da stanu na ekran i štap ne sme da stoji na asfaltu. */
  private fits(x: number, y: number): boolean {
    return x > 3 && x < WORLD_W - FLAG_W - 3 && y > POLE + 3 && y < WORLD_H - 2 && !this.track.isOnTrack(x, y);
  }

  private addFlag(layer: HTMLElement, x: number, y: number, ide: { url: string; color: string }): Flag {
    const el = document.createElement("div");
    el.className = "gate-flag";
    el.style.setProperty("--ide", ide.color);
    Object.assign(el.style, {
      left: pct(x + 1, WORLD_W), top: pct(y - POLE, WORLD_H),
      width: pct(FLAG_W, WORLD_W), height: pct(FLAG_H, WORLD_H),
    });
    const img = document.createElement("img");
    img.src = ide.url;
    img.alt = "";
    el.append(img);
    layer.append(el);
    return { x, y, el, phase: Math.random() * 6.28 };
  }

  /** cars[k].smoke = igrač (njemu "ding" kad prođe kroz kapiju). */
  draw(ctx: CanvasRenderingContext2D, dt: number, cars: { car: CarState; player: boolean }[]) {
    const t = this.track;
    for (const g of this.gates) {
      g.cooldown = Math.max(0, g.cooldown - dt);
      g.excited = Math.max(0, g.excited - dt);
      // prolazak: brod je na stazi, blizu linije kapije
      for (const c of cars) {
        const di = Math.abs(c.car.trackIndex - g.i), near = Math.min(di, t.n - di) <= 3;
        if (near && c.car.onTrack && g.cooldown === 0 && Math.hypot(c.car.x - g.cx, c.car.y - g.cy) < t.halfWidth + 4) {
          g.cooldown = 1; g.excited = PASS_S;
          if (c.player) sfx.lap();
        }
      }
      const k = g.excited / PASS_S; // 1 odmah posle prolaska, pa pada ka 0
      for (const f of g.flags) {
        // štap
        ctx.fillStyle = "#c9c5f0";
        ctx.fillRect(f.x, f.y - POLE, 1, POLE + 1);
        ctx.fillStyle = "#07061a";
        ctx.fillRect(f.x - 1, f.y, 3, 1);
        // vijorenje: stalno blago, posle prolaska jače i brže
        f.phase += dt * (3 + 9 * k);
        const sw = Math.sin(f.phase);
        f.el.style.transform = `skewY(${(sw * (4 + 10 * k)).toFixed(1)}deg) scaleX(${(1 - 0.06 * Math.abs(sw) * (1 + k)).toFixed(3)})`;
      }
    }
  }
}
