// Navijači pored staze: JetBrains IDE ikonice kao likovi koji se gegaju levo-desno (na nožicama).
// Logoi su zvanični SVG fajlovi iz src/ui/brand/ (lokalno, radi offline). Ikonice su <img> preko canvas-a,
// da budu oštre (canvas je 480x270 i uvećava se). Geganje je CSS animacija, nožice se crtaju u canvas-u.
import type { Track } from "../physics";
import { WORLD_H, WORLD_W, type CarState } from "../shared/types";
import pycharmUrl from "./brand/pycharm.svg";
import clionUrl from "./brand/clion.svg";
import webstormUrl from "./brand/webstorm.svg";
import intellijUrl from "./brand/intellij.svg";

const LOGOS = [intellijUrl, pycharmUrl, webstormUrl, clionUrl];
const SIZE = 18;          // ikonica (px scene)
const LEGS = 3;           // visina nožica (px scene)
const GROUPS = 10;        // koliko likova oko staze
const INSIDE_MAX = 3;     // najviše ovoliko unutar staze (ostali spolja)
const CHEER_DIST = 46;    // brod bliže od ovoga = gegaju se jače
const CHEER_S = 3;        // koliko sekundi traje jače geganje posle prolaska broda

// mirno geganje -> navijanje (glatko prelazi između, bez trzaja)
const CALM = { speed: 4.2, tilt: 9, hop: 0.06 };
const CHEER = { speed: 9, tilt: 14, hop: 0.2 };

type Mascot = { x: number; y: number; phase: number; el: HTMLImageElement; cheerLeft: number; mix: number };

const pct = (v: number, of: number) => `${(v / of) * 100}%`;

export class FanStands {
  private mascots: Mascot[] = [];

  /** layer: element preko canvas-a iste veličine (tu idu ikonice kao <img>). */
  constructor(private track: Track, layer: HTMLElement) {
    const t = track;
    // kandidati na obe strane staze; "spolja" = od tog mesta ka ivici ekrana nema više staze
    const spots: { i: number; x: number; y: number; out: boolean }[] = [];
    for (let i = 0; i < t.n; i += 5) {
      const p = t.pts[i], h = t.tangent(i), nx = -Math.sin(h), ny = Math.cos(h);
      for (const side of [1, -1]) for (const d of [t.halfWidth + 16, t.halfWidth + 12]) {
        const x = Math.round(p.x + nx * d * side), y = Math.round(p.y + ny * d * side);
        if (!this.free(x, y)) continue;
        spots.push({ i, x, y, out: this.outside(x, y, nx * side, ny * side) });
        break;
      }
    }
    // raširi likove što više: svaki sledeći ide na mesto najdalje od već postavljenih
    // (spolja ima prednost, unutra najviše INSIDE_MAX), pa se nikad ne guraju
    const outs = spots.filter(c => c.out);
    // uvek isti početak, pa je raspored isti pri svakom učitavanju
    const chosen: typeof spots = [outs.length ? outs[0] : spots[0]];
    while (chosen.length < GROUPS) {
      const inside = chosen.filter(c => !c.out).length;
      let best: (typeof spots)[number] | null = null, bestD = -1;
      for (const c of spots) {
        if (!c.out && inside >= INSIDE_MAX) continue;
        const d = Math.min(...chosen.map(o => Math.hypot(o.x - c.x, o.y - c.y))) * (c.out ? 1 : 0.8);
        if (d > bestD) { bestD = d; best = c; }
      }
      if (!best || bestD < 30) break; // nema više mesta da ne bude gužve
      chosen.push(best);
    }
    // lik skroz levo (IntelliJ) prebaci preko puta, na drugu (unutrašnju) stranu staze
    const left = chosen.reduce((a, c) => (c.x < a.x ? c : a));
    const across = spots.find(c => c.i === left.i && Math.hypot(c.x - left.x, c.y - left.y) > 20);
    if (across) chosen[chosen.indexOf(left)] = across;
    chosen.sort((a, b) => a.i - b.i);
    const ij = chosen.indexOf(across ?? left); // logoi redom, a ovaj premešteni je IntelliJ
    chosen.forEach((c, k) => {
      const logo = LOGOS[(k - ij + LOGOS.length * 10) % LOGOS.length];
      // IntelliJ likovi stoje unutar staze: ako je spolja, prebaci ga preko puta
      if (logo === intellijUrl && c.out) {
        const alt = spots.find(o => o.i === c.i && Math.hypot(o.x - c.x, o.y - c.y) > 20);
        if (alt) c = alt;
      }
      this.add(layer, c.x, c.y, logo);
    });
  }

  /** Da li od (x, y) u pravcu (dx, dy) do ivice ekrana nema staze (tj. tačka je sa spoljne strane). */
  private outside(x: number, y: number, dx: number, dy: number): boolean {
    for (let k = 0; k < 600; k++) {
      x += dx; y += dy;
      if (x < 0 || y < 0 || x > WORLD_W || y > WORLD_H) return true;
      if (this.track.isOnTrack(x, y)) return false;
    }
    return true;
  }

  /** Lik: ikonica stoji na nožicama u tački (x, y). */
  private add(layer: HTMLElement, x: number, y: number, url: string) {
    const el = document.createElement("img");
    el.src = url;
    el.alt = "";
    el.className = "fan-mascot";
    const phase = Math.random() * 6.28;
    Object.assign(el.style, {
      left: pct(x - SIZE / 2 + 0.5, WORLD_W), top: pct(y - LEGS - SIZE, WORLD_H),
      width: pct(SIZE, WORLD_W), height: pct(SIZE, WORLD_H),
    });
    layer.append(el);
    this.mascots.push({ x, y, phase, el, cheerLeft: 0, mix: 0 }); // svaki se gega u svom ritmu (phase)
  }

  /** Mesto za lika: dovoljno daleko od asfalta i unutar ekrana. */
  private free(x: number, y: number): boolean {
    if (x < 12 || x > WORLD_W - 12 || y < 26 || y > WORLD_H - 6) return false;
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2;
      if (this.track.isOnTrack(x + Math.cos(ang) * 10, y + Math.sin(ang) * 10)) return false;
    }
    return !this.track.isOnTrack(x, y);
  }

  draw(ctx: CanvasRenderingContext2D, _time: number, dt: number, cars: CarState[]) {
    for (const m of this.mascots) {
      // brod prošao blizu: navijaju još CHEER_S sekundi, prelaz je postepen (mix 0..1)
      if (cars.some(c => Math.hypot(c.x - m.x, c.y - m.y) < CHEER_DIST)) m.cheerLeft = CHEER_S;
      m.cheerLeft = Math.max(0, m.cheerLeft - dt);
      const target = m.cheerLeft > 0 ? 1 : 0;
      m.mix += (target - m.mix) * Math.min(1, dt * (target ? 6 : 1.5)); // brzo krene, polako se smiri
      const lerp = (a: number, b: number) => a + (b - a) * m.mix;

      // faza teče stalno (samo brže/sporije), pa nema skokova u animaciji
      m.phase += dt * lerp(CALM.speed, CHEER.speed);
      const sw = Math.sin(m.phase);
      const hop = Math.abs(Math.cos(m.phase)) * lerp(CALM.hop, CHEER.hop) * 100;
      m.el.style.transform = `translateY(${-hop.toFixed(1)}%) rotate(${(sw * lerp(CALM.tilt, CHEER.tilt)).toFixed(1)}deg)`;

      // nožice: koračaju naizmenično u ritmu geganja
      const step = sw > 0;
      ctx.fillStyle = "#1d1a38";
      ctx.fillRect(m.x - 4, m.y - LEGS + (step ? 0 : 1), 2, step ? LEGS : LEGS - 1);
      ctx.fillRect(m.x + 3, m.y - LEGS + (step ? 1 : 0), 2, step ? LEGS - 1 : LEGS);
      ctx.fillStyle = "#8b86c9"; // stopala
      ctx.fillRect(m.x - 5, m.y, 3, 1);
      ctx.fillRect(m.x + 3, m.y, 3, 1);
    }
  }
}

/** Početni ekran: po jedan lik u svakom uglu (iza menija), gegaju se mirno. Vraća element da meni može da ga sakrije. */
export function createMenuMascots(): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "menu-mascots";
  wrap.setAttribute("aria-hidden", "true");
  // po jedan u svakom uglu, svaki drugačije odmaknut od ćoška (gornji niže, ispod dugmića)
  const spots: { url: string; pos: Partial<Record<"left" | "right" | "top" | "bottom", string>> }[] = [
    { url: intellijUrl, pos: { left: "4vw", top: "19vh" } },
    { url: pycharmUrl, pos: { right: "8vw", top: "27vh" } },
    { url: webstormUrl, pos: { left: "10vw", bottom: "4vh" } },
    { url: clionUrl, pos: { right: "3vw", bottom: "12vh" } },
  ];
  spots.forEach((s, k) => {
    const m = document.createElement("div");
    m.className = "menu-mascot";
    Object.assign(m.style, s.pos);
    m.style.animationDelay = `${-k * 0.37}s`; // svaki u svom ritmu
    const img = document.createElement("img");
    img.src = s.url;
    img.alt = "";
    const legs = document.createElement("span");
    legs.className = "menu-mascot-legs";
    legs.style.animationDelay = m.style.animationDelay;
    m.append(img, legs);
    wrap.append(m);
  });
  document.getElementById("bg")!.after(wrap);
  return wrap;
}
