import { isDrifting, type Track } from "../physics";
import { WORLD_H, WORLD_W, type CarState } from "../shared/types";
import { PALETTE } from "./sprites";
import { FanStands } from "./fans";
import { GateFlags } from "./gates";

// Na stazi: IDE kapije (slalom). true = vrati likove koji se gegaju umesto kapija.
const SHOW_FANS = false;

export interface DrawCar { car: CarState; sprite: HTMLCanvasElement; alpha: number; smoke: boolean }
type JetParticle = { x: number; y: number; vx: number; vy: number; life: number; max: number; hot: boolean; rcs?: boolean };
type Asteroid = { x: number; y: number; vx: number; vy: number; sprite: HTMLCanvasElement; wobble: number };
type ShootingStar = { x: number; y: number; vx: number; vy: number; life: number; max: number };

const hex = (h: string): [number, number, number] => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

function makeAsteroidSprite(seed: number, size: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = size; c.height = size;
  const g = c.getContext("2d")!;
  const cx = size / 2, cy = size / 2, r = size * 0.42;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      const ang = Math.atan2(dy, dx);
      const bump = 1 + 0.22 * Math.sin(ang * 3 + seed) + 0.14 * Math.cos(ang * 5 - seed * 2);
      const d = Math.hypot(dx, dy);
      if (d <= r * bump) {
        const light = dx + dy < -0.5;
        const crater = ((x * 11 + y * 17 + seed * 7) % 19 === 0) && d < r * 0.7;
        g.fillStyle = crater ? "#1d1a38" : light ? "#6e68a8" : d > r * bump * 0.78 ? "#28234d" : "#443e78";
        g.fillRect(x, y, 1, 1);
      }
    }
  }
  return c;
}

type StarTier = 0 | 1 | 2 | 3; // 0: 1x1, 1: 2x2, 2: 3x3 cross, 3: 5x5 flare

function drawPixelGalaxy(
  g: CanvasRenderingContext2D,
  cx: number, cy: number, radius: number, squash: number, rot: number,
  coreCol: string, armCol: string, edgeCol: string,
) {
  const cosR = Math.cos(rot), sinR = Math.sin(rot);
  const count = Math.round(radius * 4.2);
  for (let k = 0; k < count; k++) {
    const t = k / count;
    const a = k * 0.34;
    const rad = t * radius;
    const arm = k % 2 === 0 ? 0 : Math.PI;
    const lx = Math.cos(a + arm) * rad;
    const ly = Math.sin(a + arm) * rad * squash;
    const px = Math.round(cx + lx * cosR - ly * sinR);
    const py = Math.round(cy + lx * sinR + ly * cosR);
    g.fillStyle = t < 0.22 ? coreCol : t < 0.6 ? armCol : edgeCol;
    g.globalAlpha = Math.max(0.2, 0.92 - t * 0.72);
    g.fillRect(px, py, t < 0.14 ? 2 : 1, t < 0.14 ? 2 : 1);
  }
  g.globalAlpha = 0.85;
  g.fillStyle = PALETTE.white;
  g.fillRect(Math.round(cx), Math.round(cy), 2, 2);
  g.globalAlpha = 1;
}

function drawPixelPlanet(
  g: CanvasRenderingContext2D,
  cx: number, cy: number, r: number,
  pal: [string, string, string, string],
  ring?: { outer: number; inner: number; color: string; rim: string },
  craters?: boolean,
) {
  // Zadnja polovina prstena (iza planete)
  if (ring) {
    for (let dy = -ring.outer; dy <= ring.outer; dy++) {
      for (let dx = -ring.outer; dx <= ring.outer; dx++) {
        const rx = dx * 0.85 + dy * 0.35;
        const ry = (dy * 0.85 - dx * 0.35) * 3.1;
        const dist = Math.hypot(rx, ry);
        if (dist >= ring.inner && dist <= ring.outer && ry < 0) {
          g.fillStyle = dist > ring.outer - 1.5 ? ring.rim : ring.color;
          g.fillRect(Math.round(cx + dx), Math.round(cy + dy), 1, 1);
        }
      }
    }
  }

  // Telo planete sa pikselizovanim senčenjem, prugama i opcionim kraterima
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const d = Math.hypot(dx, dy);
      if (d > r) continue;
      const shade = (dx * 0.65 + dy * 0.55) / r; // svetlo dolazi gore-levo
      const band = Math.sin((dy + dx * 0.25) * 0.55) > 0.35;
      let col = pal[1];
      if (shade > 0.45) col = pal[3];
      else if (shade > 0.05) col = band ? pal[2] : pal[1];
      else if (shade < -0.35) col = pal[0];
      else if (band) col = pal[2];
      if (Math.abs(shade - 0.05) < 0.14 && ((dx + dy) & 1) === 0) col = pal[2];
      if (craters && ((dx * 7 + dy * 13 + 31) % 23 === 0) && d < r * 0.82) col = pal[3];
      g.fillStyle = col;
      g.fillRect(Math.round(cx + dx), Math.round(cy + dy), 1, 1);
    }
  }

  // Prednja polovina prstena (ispred planete)
  if (ring) {
    for (let dy = -ring.outer; dy <= ring.outer; dy++) {
      for (let dx = -ring.outer; dx <= ring.outer; dx++) {
        const rx = dx * 0.85 + dy * 0.35;
        const ry = (dy * 0.85 - dx * 0.35) * 3.1;
        const dist = Math.hypot(rx, ry);
        if (dist >= ring.inner && dist <= ring.outer && ry >= 0) {
          g.fillStyle = dist > ring.outer - 1.5 ? ring.rim : ring.color;
          g.fillRect(Math.round(cx + dx), Math.round(cy + dy), 1, 1);
        }
      }
    }
  }
}

/** Crta svemirsku pozadinu (nebula, planete, galaksije, asteroidi, veće zvezde) i stazu od energetskog polja (480x270). */
export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private spaceLayer = document.createElement("canvas");
  private trackLayer = document.createElement("canvas");
  private marks = document.createElement("canvas");
  private mctx: CanvasRenderingContext2D;
  private jets: JetParticle[] = [];
  private stars: { x: number; y: number; p: number; s: number; col: string; tier: StarTier }[] = [];
  private asteroids: Asteroid[] = [];
  private shooting: ShootingStar | null = null;
  private nextShoot = 2.5;
  private emitters: { x: number; y: number; phase: number; color: string }[] = [];
  private flowPts: { x: number; y: number; h: number }[] = [];
  private fans: FanStands | null = null;
  private gates: GateFlags | null = null;

  constructor(private canvas: HTMLCanvasElement, private track: Track) {
    canvas.width = WORLD_W; canvas.height = WORLD_H;
    this.ctx = canvas.getContext("2d")!;
    this.ctx.imageSmoothingEnabled = false;
    for (const c of [this.spaceLayer, this.trackLayer, this.marks]) {
      c.width = WORLD_W; c.height = WORLD_H;
    }
    this.mctx = this.marks.getContext("2d")!;

    this.buildSpaceLayer();
    this.buildTrackLayer();
    this.initSpaceEntities();
    // table navijača su oštre slike u sloju preko canvas-a (iste veličine)
    const signs = document.createElement("div");
    signs.className = "fan-signs";
    canvas.after(signs);
    if (SHOW_FANS) this.fans = new FanStands(track, signs);
    else this.gates = new GateFlags(track, signs);
  }

  clearMarks() { this.mctx.clearRect(0, 0, WORLD_W, WORLD_H); this.jets = []; }

  private initSpaceEntities() {
    const colors = [PALETTE.white, PALETTE.cyan, PALETTE.pink, PALETTE.yellow, "#b9f3ff"];
    for (let i = 0; i < 230; i++) {
      const r = Math.random();
      const tier: StarTier = r > 0.945 ? 3 : r > 0.86 ? 2 : r > 0.72 ? 1 : 0;
      this.stars.push({
        x: (Math.random() * WORLD_W) | 0,
        y: (Math.random() * WORLD_H) | 0,
        p: Math.random() * Math.PI * 2,
        s: 0.9 + Math.random() * 2.4,
        col: colors[r < 0.5 ? 0 : 1 + ((Math.random() * (colors.length - 1)) | 0)],
        tier,
      });
    }
    const sprites = [4, 5, 6, 5, 6, 7].map((sz, idx) => makeAsteroidSprite(idx + 1, sz));
    for (let i = 0; i < 10; i++) {
      const ang = (Math.random() < 0.5 ? 0.25 : 2.8) + (Math.random() - 0.5) * 0.5;
      const spd = 2 + Math.random() * 3; // sporo, mirno plutanje
      this.asteroids.push({
        x: Math.random() * WORLD_W,
        y: Math.random() * WORLD_H,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd * 0.55,
        sprite: sprites[i % sprites.length],
        wobble: Math.random() * 6,
      });
    }
  }

  private buildSpaceLayer() {
    const g = this.spaceLayer.getContext("2d")!;
    const img = g.createImageData(WORLD_W, WORLD_H);
    const put = (x: number, y: number, r: number, gg: number, b: number) => {
      const i = (y * WORLD_W + x) * 4;
      img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 255;
    };

    // Duboki svemir + dithered magline (nebula) + blagi pojas mlečnog puta
    for (let y = 0; y < WORLD_H; y++) {
      for (let x = 0; x < WORLD_W; x++) {
        const n1 = Math.sin(x * 0.017 + y * 0.024) + Math.cos(x * 0.011 - y * 0.019);
        const n2 = Math.sin(x * 0.031 - y * 0.015 + 1.5);
        const milky = Math.exp(-(((y - (220 - x * 0.42)) / 42) ** 2)) * 0.65;
        const dither = ((x & 1) ^ (y & 1)) * 0.18 + ((x & 2) ? 0.08 : 0);
        const band = n1 + n2 * 0.5 + milky + dither;
        if (band > 1.4) put(x, y, 42, 16, 74);        // ljubičasto-magenta maglina
        else if (band > 0.85) put(x, y, 22, 12, 52);  // tamna maglina
        else if (band < -1.25) put(x, y, 9, 27, 62);  // duboka cijan maglina
        else if (band < -0.75) put(x, y, 8, 15, 40);
        else put(x, y, 5, 4, 18);                     // svemirski bezdan
      }
    }
    g.putImageData(img, 0, 0);

    // 3 galaksije različitih veličina i uglova
    drawPixelGalaxy(g, 118, 130, 17, 0.58, -0.35, PALETTE.yellow, PALETTE.pink, "#7b74b8");
    drawPixelGalaxy(g, 344, 88, 12, 0.42, 0.65, PALETTE.white, PALETTE.cyan, "#3d6cb8");
    drawPixelGalaxy(g, 32, 240, 13, 0.5, 0.2, "#ffd23f", "#b266ff", "#493780");

    // Planeta sa prstenom + njen mali mesec u velikom središnjem džepu staze
    drawPixelPlanet(
      g, 228, 102, 14,
      ["#9ef9ff", "#29a8d9", "#4f3a9e", "#161138"],
      { inner: 18, outer: 27, color: "#9b3388", rim: "#ff2e88" },
    );
    drawPixelPlanet(g, 260, 84, 4, ["#f4f1ff", "#a69ed9", "#5c548f", "#1d1a38"], undefined, true);

    // Kraterasti mesec u desnom džepu staze
    drawPixelPlanet(g, 376, 128, 9, ["#fff4c2", "#c8be96", "#7a739e", "#262247"], undefined, true);

    // Zelenkasto-smaragdna egzoplaneta sa prstenom u donjem središnjem džepu
    drawPixelPlanet(
      g, 244, 224, 10,
      ["#b8ffda", "#3dff8a", "#177859", "#092b28"],
      { inner: 13, outer: 17, color: "#1c9c82", rim: "#29f3ff" },
    );

    // Gornji levi ugao: ljubičasto-zlatna planeta
    drawPixelPlanet(g, 26, 36, 9, ["#ffe699", "#b366ff", "#5c258d", "#1e0b36"]);

    // Gornji desni ugao: mali ledeni planetoid
    drawPixelPlanet(g, 458, 30, 7, ["#d9fbff", "#58c4dd", "#245a80", "#0c1e36"]);

    // Donji desni ugao: daleka crveno-narandžasta planeta
    drawPixelPlanet(g, 456, 246, 11, ["#ffd23f", "#ff5e5b", "#9e1c4a", "#260824"]);
  }

  private buildTrackLayer() {
    const t = this.track, g = this.trackLayer.getContext("2d")!;
    const img = g.createImageData(WORLD_W, WORLD_H);
    const put = (x: number, y: number, r: number, gg: number, b: number, a = 255) => {
      const i = (y * WORLD_W + x) * 4;
      img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = a;
    };

    const curv = t.pts.map((_, i) => {
      const a = t.tangent((i - 12 + t.n) % t.n), b = t.tangent((i + 12) % t.n);
      return Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
    });

    const [cyR, cyG, cyB] = hex(PALETTE.cyan);
    const [pkR, pkG, pkB] = hex(PALETTE.pink);
    const [ylR, ylG, ylB] = hex(PALETTE.yellow);
    const [whR, whG, whB] = hex(PALETTE.white);

    for (let y = 0; y < WORLD_H; y++) {
      for (let x = 0; x < WORLD_W; x++) {
        const on = t.grid[y * WORLD_W + x] === 1;
        if (!on) {
          // Spoljašnja energetska aura (1-3px oko staze)
          const near1 = [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]
            .some(([dx, dy]) => t.isOnTrack(x + dx, y + dy));
          if (near1) {
            const nearImmediate = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => t.isOnTrack(x + dx, y + dy));
            const idx = t.nearestIndex(x, y);
            const p = t.pts[idx], h = t.tangent(idx);
            const side = Math.cos(h) * (y - p.y) - Math.sin(h) * (x - p.x);
            const [er, eg, eb] = side > 0 ? [cyR, cyG, cyB] : [pkR, pkG, pkB];
            put(x, y, er, eg, eb, nearImmediate ? 110 : 42);
          }
          continue;
        }

        const edge1 = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !t.isOnTrack(x + dx, y + dy));
        const edge2 = !edge1 && [[2, 0], [-2, 0], [0, 2], [0, -2]].some(([dx, dy]) => !t.isOnTrack(x + dx, y + dy));
        if (edge1 || edge2) {
          const idx = t.nearestIndex(x, y);
          const p = t.pts[idx], h = t.tangent(idx);
          const side = Math.cos(h) * (y - p.y) - Math.sin(h) * (x - p.x);
          if (edge1) {
            if (curv[idx] > 0.45) {
              if (Math.floor(idx / 5) % 2 === 0) put(x, y, ylR, ylG, ylB, 255);
              else put(x, y, pkR, pkG, pkB, 255);
            } else if (side > 0) {
              put(x, y, cyR, cyG, cyB, 255);
            } else {
              put(x, y, pkR, pkG, pkB, 255);
            }
          } else {
            // Unutrašnji sjaj ivice energetskog štita
            if (side > 0) put(x, y, 22, 115, 165, 245);
            else put(x, y, 145, 24, 92, 245);
          }
          continue;
        }

        // Unutrašnjost staze: energetska rešetka (dijagonalna heks/dijamant mreža + čvorovi)
        const d1 = ((x + y) % 10 + 10) % 10 === 0;
        const d2 = ((x - y) % 10 + 10) % 10 === 0;
        const scan = (y & 3) === 0 && (x & 1) === 0;
        if (d1 && d2) {
          put(x, y, 58, 130, 220, 235); // čvor energetskog polja
        } else if (d1 || d2) {
          put(x, y, 27, 47, 108, 225);  // linija energetske mreže
        } else if (scan) {
          put(x, y, 17, 25, 62, 220);   // blaga scan-linija polja
        } else {
          put(x, y, 12, 16, 44, 215);   // polutransparentno jezgro polja
        }
      }
    }
    g.putImageData(img, 0, 0);

    // Emiterski stubovi duž ivica staze (napajaju energetsko polje)
    this.emitters = [];
    for (let i = 0; i < t.n; i += 24) {
      const p = t.pts[i], h = t.tangent(i);
      const nx = -Math.sin(h), ny = Math.cos(h);
      const dist = t.halfWidth + 2;
      for (const sgn of [-1, 1]) {
        const ex = Math.round(p.x + nx * dist * sgn);
        const ey = Math.round(p.y + ny * dist * sgn);
        const col = sgn > 0 ? PALETTE.cyan : PALETTE.pink;
        g.fillStyle = "#14122d";
        g.fillRect(ex - 1, ey - 1, 3, 3);
        g.fillStyle = col;
        g.fillRect(ex, ey, 1, 1);
        this.emitters.push({ x: ex, y: ey, phase: i * 0.2 + (sgn > 0 ? 0 : 1.5), color: col });
      }
    }

    // Tačke za animirane energetske ševrone duž centralne linije
    this.flowPts = [];
    for (let i = 0; i < t.n; i += 4) {
      this.flowPts.push({ x: t.pts[i].x, y: t.pts[i].y, h: t.tangent(i) });
    }

    // Start/cilj hologramska kapija preko staze
    const si = t.startIndex, sp = t.pts[si], sh = t.tangent(si);
    const nx = -Math.sin(sh), ny = Math.cos(sh), fx = Math.cos(sh), fy = Math.sin(sh);
    for (let s = -t.halfWidth + 2; s < t.halfWidth - 2; s += 2) {
      for (let r = 0; r < 2; r++) {
        const gx = Math.round(sp.x + nx * s + fx * r * 2);
        const gy = Math.round(sp.y + ny * s + fy * r * 2);
        g.fillStyle = (Math.round(s / 2) + r) % 2 === 0 ? PALETTE.white : PALETTE.cyan;
        g.fillRect(gx, gy, 2, 2);
      }
    }
    // Dva jača stuba na startnoj kapiji
    for (const sgn of [-1, 1]) {
      const px = Math.round(sp.x + nx * (t.halfWidth + 2) * sgn);
      const py = Math.round(sp.y + ny * (t.halfWidth + 2) * sgn);
      g.fillStyle = PALETTE.yellow;
      g.fillRect(px - 1, py - 1, 3, 3);
      g.fillStyle = `rgb(${whR},${whG},${whB})`;
      g.fillRect(px, py, 1, 1);
    }
  }

  draw(cars: DrawCar[], time: number, dt: number) {
    const ctx = this.ctx;

    // Mlazovi potisnika i plazma tragovi broda kod leta / drifta
    for (const d of cars) {
      const drifting = isDrifting(d.car);
      const c = Math.cos(d.car.heading), s = Math.sin(d.car.heading);

      if (drifting) {
        for (const side of [-3, 3]) {
          const wx = d.car.x - 10 * c - side * s, wy = d.car.y - 10 * s + side * c;
          this.mctx.fillStyle = d.smoke ? "rgba(255, 46, 136, 0.52)" : "rgba(41, 243, 255, 0.28)";
          this.mctx.fillRect(Math.round(wx), Math.round(wy), 1, 1);
        }
      }

      if (d.smoke && (d.car.speed > 18 || drifting)) {
        const jetSpd = drifting ? 58 : 34;
        for (const side of [-3, 0, 3]) {
          if (!drifting && side === 0 && Math.random() < 0.5) continue;
          if (Math.random() < (drifting ? 0.95 : 0.55)) {
            const wx = d.car.x - 10 * c - side * s;
            const wy = d.car.y - 10 * s + side * c;
            this.jets.push({
              x: wx, y: wy,
              vx: -c * jetSpd + d.car.vx * 0.25 + (Math.random() - 0.5) * (drifting ? 14 : 6),
              vy: -s * jetSpd + d.car.vy * 0.25 + (Math.random() - 0.5) * (drifting ? 14 : 6),
              life: 0,
              max: drifting ? 0.28 + Math.random() * 0.16 : 0.16 + Math.random() * 0.1,
              hot: drifting,
            });
          }
        }
        // Bočni stabilizacioni RCS mlaz sa vrha krila dok brod driftuje
        if (drifting && Math.random() < 0.8) {
          const dir = d.car.driftAngle >= 0 ? 1 : -1;
          const sx = d.car.x - 2 * c - dir * 5 * s;
          const sy = d.car.y - 2 * s + dir * 5 * c;
          this.jets.push({
            x: sx, y: sy,
            vx: -s * dir * 32 + d.car.vx * 0.2 + (Math.random() - 0.5) * 8,
            vy: c * dir * 32 + d.car.vy * 0.2 + (Math.random() - 0.5) * 8,
            life: 0, max: 0.18 + Math.random() * 0.08, hot: true, rcs: true,
          });
        }
      }
    }
    this.mctx.globalCompositeOperation = "destination-out";
    this.mctx.fillStyle = "rgba(0,0,0,0.018)";
    this.mctx.fillRect(0, 0, WORLD_W, WORLD_H);
    this.mctx.globalCompositeOperation = "source-over";

    // 1. Duboki svemir (magline, galaksija, planete)
    ctx.drawImage(this.spaceLayer, 0, 0);

    // 2. Treperave zvezde (različitih veličina, van staze)
    for (const st of this.stars) {
      if (this.track.isOnTrack(st.x, st.y)) continue;
      const tw = Math.sin(time * st.s + st.p);
      if (st.tier === 0) {
        if (tw > -0.25) {
          ctx.globalAlpha = tw > 0.72 ? 0.92 : 0.4;
          ctx.fillStyle = st.col;
          ctx.fillRect(st.x, st.y, 1, 1);
        }
      } else if (st.tier === 1) {
        ctx.globalAlpha = 0.45 + 0.45 * (0.5 + 0.5 * tw);
        ctx.fillStyle = st.col;
        ctx.fillRect(st.x, st.y, 2, 2);
      } else if (st.tier === 2) {
        const a = 0.4 + 0.55 * (0.5 + 0.5 * tw);
        ctx.globalAlpha = a * 0.55;
        ctx.fillStyle = st.col;
        ctx.fillRect(st.x - 1, st.y, 3, 1);
        ctx.fillRect(st.x, st.y - 1, 1, 3);
        ctx.globalAlpha = a;
        ctx.fillStyle = PALETTE.white;
        ctx.fillRect(st.x, st.y, 1, 1);
      } else {
        const a = 0.5 + 0.5 * (0.5 + 0.5 * tw);
        ctx.globalAlpha = a * 0.35;
        ctx.fillStyle = st.col;
        ctx.fillRect(st.x - 2, st.y, 5, 1);
        ctx.fillRect(st.x, st.y - 2, 1, 5);
        ctx.globalAlpha = a * 0.75;
        ctx.fillRect(st.x - 1, st.y - 1, 3, 3);
        ctx.globalAlpha = a;
        ctx.fillStyle = PALETTE.white;
        ctx.fillRect(st.x, st.y, 1, 1);
      }
    }
    ctx.globalAlpha = 1;

    // 3. Zvezda padalica povremeno
    this.nextShoot -= dt;
    if (!this.shooting && this.nextShoot <= 0) {
      this.nextShoot = 4 + Math.random() * 6;
      this.shooting = {
        x: 60 + Math.random() * 340,
        y: 10 + Math.random() * 80,
        vx: (Math.random() < 0.5 ? 1 : -1) * (50 + Math.random() * 25), // sporije (bilo 110-170)
        vy: 20 + Math.random() * 18,
        life: 0,
        max: 1.0, // duže traje, pa pređe sličan put
      };
    }
    if (this.shooting) {
      const sh = this.shooting;
      sh.life += dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      if (sh.life >= sh.max) {
        this.shooting = null;
      } else {
        const fade = 1 - sh.life / sh.max;
        for (let k = 0; k < 5; k++) {
          ctx.globalAlpha = fade * (1 - k * 0.18);
          ctx.fillStyle = k === 0 ? PALETTE.white : PALETTE.cyan;
          ctx.fillRect(Math.round(sh.x - sh.vx * k * 0.026), Math.round(sh.y - sh.vy * k * 0.026), 1, 1);
        }
        ctx.globalAlpha = 1;
      }
    }

    // 4. Asteroidi koji plutaju u pozadini (ispod energetskog polja staze)
    for (const a of this.asteroids) {
      a.x = (a.x + a.vx * dt + WORLD_W + 16) % (WORLD_W + 16) - 8;
      a.y = (a.y + a.vy * dt + WORLD_H + 16) % (WORLD_H + 16) - 8;
      const bob = Math.round(Math.sin(time * 1.4 + a.wobble) * 1);
      ctx.drawImage(a.sprite, Math.round(a.x), Math.round(a.y) + bob);
    }

    // 5. Energetsko polje staze + pulsirajući impulsi + tragovi
    ctx.drawImage(this.trackLayer, 0, 0);

    // Putujući energetski impulsi duž centralne linije
    const offset = Math.floor(time * 18) % 10;
    ctx.fillStyle = PALETTE.cyan;
    for (let i = offset; i < this.flowPts.length; i += 10) {
      const fp = this.flowPts[i];
      ctx.globalAlpha = 0.24;
      ctx.fillRect(Math.round(fp.x), Math.round(fp.y), 2, 2);
      const nx = -Math.sin(fp.h) * 3, ny = Math.cos(fp.h) * 3;
      const bx = -Math.cos(fp.h) * 2, by = -Math.sin(fp.h) * 2;
      ctx.globalAlpha = 0.14;
      ctx.fillRect(Math.round(fp.x + nx + bx), Math.round(fp.y + ny + by), 1, 1);
      ctx.fillRect(Math.round(fp.x - nx + bx), Math.round(fp.y - ny + by), 1, 1);
    }

    // Pulsirajući emiteri po ivici staze
    for (const em of this.emitters) {
      const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(time * 4.5 + em.phase));
      ctx.globalAlpha = pulse;
      ctx.fillStyle = em.color;
      ctx.fillRect(em.x, em.y, 1, 1);
    }
    ctx.globalAlpha = 1;

    ctx.drawImage(this.marks, 0, 0);

    // Navijači (vanzemaljci sa JetBrains IDE tablama) pored staze
    this.fans?.draw(ctx, time, dt, cars.map(d => d.car));
    this.gates?.draw(ctx, dt, cars.map(d => ({ car: d.car, player: d.smoke }))); // smoke = igračev brod

    // 6. Leteći brodovi + plamen potisnika
    for (const d of cars) {
      const drifting = isDrifting(d.car);
      const speedRatio = Math.min(1, d.car.speed / 140);
      ctx.save();
      ctx.globalAlpha = d.alpha;
      ctx.translate(Math.round(d.car.x), Math.round(d.car.y));
      ctx.rotate(d.car.heading);
      if (d.car.speed > 10 || drifting) {
        const flicker = Math.sin(time * 60 + d.car.x) > 0 ? 1 : 0;
        const flameLen = (drifting ? 5 : 2 + Math.round(speedRatio * 2)) + flicker;
        const hw = Math.floor(d.sprite.width / 2);
        // Dva bočna plazma mlaza + centralni potisnik
        ctx.fillStyle = d.smoke ? PALETTE.pink : PALETTE.cyan;
        ctx.fillRect(-hw - flameLen, -3, flameLen, 2);
        ctx.fillRect(-hw - flameLen, 2, flameLen, 2);
        ctx.fillStyle = drifting ? PALETTE.yellow : PALETTE.cyan;
        ctx.fillRect(-hw - Math.max(1, flameLen - 1), -1, Math.max(1, flameLen - 1), 2);
        ctx.fillStyle = PALETTE.white;
        ctx.fillRect(-hw - 1, -3, 2, 1);
        ctx.fillRect(-hw - 1, 2, 2, 1);
      }
      ctx.drawImage(d.sprite, -Math.floor(d.sprite.width / 2), -Math.floor(d.sprite.height / 2));
      ctx.restore();
    }

    // 7. Mlaz potisnika (plazma čestice)
    for (let i = this.jets.length - 1; i >= 0; i--) {
      const p = this.jets[i];
      p.life += dt;
      if (p.life > p.max) { this.jets.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.94; p.vy *= 0.94;
      const k = p.life / p.max;
      ctx.globalAlpha = (p.hot ? 0.95 : 0.72) * (1 - k);
      if (p.rcs) {
        ctx.fillStyle = k < 0.35 ? PALETTE.white : PALETTE.cyan;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
      } else if (p.hot) {
        ctx.fillStyle = k < 0.25 ? PALETTE.white : k < 0.55 ? PALETTE.yellow : k < 0.8 ? PALETTE.pink : PALETTE.cyan;
        const sz = k < 0.4 ? 2 : 1;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), sz, sz);
      } else {
        ctx.fillStyle = k < 0.35 ? PALETTE.white : PALETTE.cyan;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
      }
    }
    ctx.globalAlpha = 1;
  }
}
