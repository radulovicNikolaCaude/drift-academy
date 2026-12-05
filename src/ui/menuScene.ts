// Pozadinska scena početnog ekrana: duboki svemir (magline, planete, asteroidi, zvezde),
// ovalna staza od energetskog polja, pixel formula u driftu i "shadow AI" auto.
// Sve se crta u niskoj rezoluciji pa CSS skalira (image-rendering: pixelated).

import { makeCarSprite } from "./sprites";

const SCALE = 4; // 1 "pixel" scene = 4 CSS piksela

type StarTier = 0 | 1 | 2 | 3;
type Star = { x: number; y: number; phase: number; speed: number; color: string; tier: StarTier };
type JetParticle = { x: number; y: number; vx: number; vy: number; life: number; max: number; hot: boolean; rcs?: boolean };
type Asteroid = { x: number; y: number; vx: number; vy: number; sprite: HTMLCanvasElement; wobble: number };

interface Car {
  theta: number;      // pozicija na ovalu (parametar)
  heading: number;    // ugao šasije
  drift: number;      // trenutni ugao drifta
  x: number; y: number;
  sprite: HTMLCanvasElement;
  alpha: number;
  smoke: boolean;
  driftGain: number;
}

const COLORS = {
  sky: "#050414",
  pink: "#ff2e88",
  cyan: "#29f3ff",
  yellow: "#ffd23f",
  white: "#f4f1ff",
};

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
  g.fillStyle = COLORS.white;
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
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const d = Math.hypot(dx, dy);
      if (d > r) continue;
      const shade = (dx * 0.65 + dy * 0.55) / r;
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

export function startScene(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  const space = document.createElement("canvas");       // statičan svemir (magline + planete)
  const sctx = space.getContext("2d")!;
  const marks = document.createElement("canvas");       // tragovi guma (polako blede)
  const mctx = marks.getContext("2d")!;
  const track = document.createElement("canvas");       // statičan sloj energetskog polja staze
  const tctx = track.getContext("2d")!;

  let W = 0, H = 0, cx = 0, cy = 0, rx = 0, ry = 0;
  const TRACK_W = 26;
  let stars: Star[] = [];
  let asteroids: Asteroid[] = [];
  let emitters: { x: number; y: number; phase: number; color: string }[] = [];
  const jets: JetParticle[] = [];
  const asteroidSprites = [4, 5, 6, 5, 6, 7].map((sz, i) => makeAsteroidSprite(i + 1, sz));

  const player: Car = {
    theta: 0, heading: 0, drift: 0, x: 0, y: 0, alpha: 1, smoke: true, driftGain: 1,
    sprite: makeCarSprite(COLORS.pink, COLORS.cyan, COLORS.yellow),
  };
  const ghost: Car = {
    theta: -0.7, heading: 0, drift: 0, x: 0, y: 0, alpha: 0.5, smoke: false, driftGain: 0.8,
    sprite: makeCarSprite(COLORS.cyan, COLORS.white, COLORS.white),
  };

  function ellipsePt(t: number, rX = rx, rY = ry) {
    return { x: cx + rX * Math.cos(t), y: cy + rY * Math.sin(t) };
  }

  function drawSpace() {
    const g = sctx;
    const img = g.createImageData(W, H);
    const put = (x: number, y: number, r: number, gg: number, b: number) => {
      const i = (y * W + x) * 4;
      img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 255;
    };
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const n1 = Math.sin(x * 0.017 + y * 0.024) + Math.cos(x * 0.011 - y * 0.019);
        const n2 = Math.sin(x * 0.031 - y * 0.015 + 1.5);
        const milky = Math.exp(-(((y - (H * 0.82 - x * 0.42)) / Math.max(24, H * 0.16)) ** 2)) * 0.65;
        const dither = ((x & 1) ^ (y & 1)) * 0.18 + ((x & 2) ? 0.08 : 0);
        const band = n1 + n2 * 0.5 + milky + dither;
        if (band > 1.4) put(x, y, 42, 16, 74);
        else if (band > 0.85) put(x, y, 22, 12, 52);
        else if (band < -1.25) put(x, y, 9, 27, 62);
        else if (band < -0.75) put(x, y, 8, 15, 40);
        else put(x, y, 5, 4, 18);
      }
    }
    g.putImageData(img, 0, 0);

    // Galaksije
    const m = Math.min(W, H);
    drawPixelGalaxy(g, W * 0.28, H * 0.34, Math.max(11, m * 0.06), 0.55, -0.35, COLORS.yellow, COLORS.pink, "#7b74b8");
    drawPixelGalaxy(g, W * 0.72, H * 0.72, Math.max(9, m * 0.045), 0.44, 0.55, COLORS.white, COLORS.cyan, "#3d6cb8");
    drawPixelGalaxy(g, W * 0.91, H * 0.18, Math.max(8, m * 0.04), 0.5, 0.2, "#ffd23f", "#b266ff", "#493780");

    // Planete i meseci
    const rBig = Math.max(10, Math.round(m * 0.055));
    drawPixelPlanet(
      g, Math.round(W * 0.14), Math.round(H * 0.22), rBig,
      ["#9ef9ff", "#29a8d9", "#4f3a9e", "#161138"],
      { inner: rBig + 4, outer: rBig + 12, color: "#9b3388", rim: "#ff2e88" },
    );
    drawPixelPlanet(g, Math.round(W * 0.14 + rBig + 16), Math.round(H * 0.16), 4, ["#f4f1ff", "#a69ed9", "#5c548f", "#1d1a38"], undefined, true);

    drawPixelPlanet(
      g, Math.round(W * 0.11), Math.round(H * 0.80), Math.max(8, Math.round(m * 0.042)),
      ["#b8ffda", "#3dff8a", "#177859", "#092b28"],
      { inner: 11, outer: 15, color: "#1c9c82", rim: "#29f3ff" },
    );
    drawPixelPlanet(
      g, Math.round(W * 0.86), Math.round(H * 0.78), Math.max(8, Math.round(m * 0.045)),
      ["#ffd23f", "#ff5e5b", "#9e1c4a", "#260824"],
    );
    drawPixelPlanet(
      g, Math.round(W * 0.76), Math.round(H * 0.24), Math.max(6, Math.round(m * 0.03)),
      ["#fff4c2", "#c8be96", "#7a739e", "#262247"], undefined, true,
    );
    drawPixelPlanet(
      g, Math.round(W * 0.48), Math.round(H * 0.88), Math.max(6, Math.round(m * 0.028)),
      ["#ffe699", "#b366ff", "#5c258d", "#1e0b36"],
    );
  }

  function drawTrack() {
    const g = tctx;
    const img = g.createImageData(W, H);
    const put = (x: number, y: number, r: number, gg: number, b: number, a = 255) => {
      const i = (y * W + x) * 4;
      img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = a;
    };
    const half = TRACK_W / 2;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        const outer = (dx * dx) / ((rx + half) ** 2) + (dy * dy) / ((ry + half) ** 2);
        const inner = (dx * dx) / ((rx - half) ** 2) + (dy * dy) / ((ry - half) ** 2);
        if (outer <= 1 && inner >= 1) {
          const d1 = ((x + y) % 10 + 10) % 10 === 0;
          const d2 = ((x - y) % 10 + 10) % 10 === 0;
          const scan = (y & 3) === 0 && (x & 1) === 0;
          if (d1 && d2) put(x, y, 58, 130, 220, 230);
          else if (d1 || d2) put(x, y, 27, 47, 108, 220);
          else if (scan) put(x, y, 17, 25, 62, 215);
          else put(x, y, 12, 16, 44, 210);
        } else {
          // Spoljašnja energetska aura oko staze
          const haloOuter = (dx * dx) / ((rx + half + 2.5) ** 2) + (dy * dy) / ((ry + half + 2.5) ** 2);
          const haloInner = (dx * dx) / ((rx - half - 2.5) ** 2) + (dy * dy) / ((ry - half - 2.5) ** 2);
          if (haloOuter <= 1 && outer > 1) put(x, y, 255, 46, 136, 55);
          else if (haloInner >= 1 && inner < 1) put(x, y, 41, 243, 255, 55);
        }
      }
    }
    g.putImageData(img, 0, 0);

    // Neon plazma ivice + energetski štitovi u krivinama
    const steps = 900;
    for (let i = 0; i < steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const o = ellipsePt(t, rx + half, ry + half);
      const n = ellipsePt(t, rx - half, ry - half);
      const inCorner = Math.abs(Math.cos(t)) > 0.8;
      if (inCorner) {
        const k = Math.floor(i / 10) % 2 === 0;
        g.fillStyle = k ? COLORS.yellow : COLORS.pink;
        g.fillRect(Math.round(o.x), Math.round(o.y), 1, 1);
        g.fillRect(Math.round(n.x), Math.round(n.y), 1, 1);
      } else {
        g.fillStyle = COLORS.pink; g.fillRect(Math.round(o.x), Math.round(o.y), 1, 1);
        g.fillStyle = COLORS.cyan; g.fillRect(Math.round(n.x), Math.round(n.y), 1, 1);
      }
    }

    // Start/cilj hologramska kapija (desno)
    for (let s = -half + 1; s < half; s += 2) {
      for (let r = 0; r < 4; r += 2) {
        const p = ellipsePt(0, rx + s, ry);
        g.fillStyle = ((s + r) / 2) % 2 === 0 ? COLORS.white : COLORS.cyan;
        g.fillRect(Math.round(p.x) + r - 2, Math.round(p.y - 1), 2, 2);
      }
    }

    // Energetski emiteri oko staze
    emitters = [];
    for (let i = 0; i < 28; i++) {
      const t = (i / 28) * Math.PI * 2;
      const po = ellipsePt(t, rx + half + 2, ry + half + 2);
      const pi = ellipsePt(t, rx - half - 2, ry - half - 2);
      for (const [p, col, ph] of [[po, COLORS.pink, 0], [pi, COLORS.cyan, 1.5]] as const) {
        const ex = Math.round(p.x), ey = Math.round(p.y);
        g.fillStyle = "#14122d";
        g.fillRect(ex - 1, ey - 1, 3, 3);
        g.fillStyle = col;
        g.fillRect(ex, ey, 1, 1);
        emitters.push({ x: ex, y: ey, phase: i * 0.45 + ph, color: col });
      }
    }
  }

  function resize() {
    W = Math.ceil(window.innerWidth / SCALE);
    H = Math.ceil(window.innerHeight / SCALE);
    canvas.width = W; canvas.height = H;
    space.width = W; space.height = H;
    marks.width = W; marks.height = H;
    track.width = W; track.height = H;
    cx = W / 2; cy = H / 2 + 4;
    rx = W * 0.42; ry = H * 0.38;
    ctx.imageSmoothingEnabled = false;
    stars = Array.from({ length: Math.floor((W * H) / 110) }, () => {
      const r = Math.random();
      const tier: StarTier = r > 0.945 ? 3 : r > 0.86 ? 2 : r > 0.72 ? 1 : 0;
      return {
        x: Math.floor(Math.random() * W),
        y: Math.floor(Math.random() * H),
        phase: Math.random() * Math.PI * 2,
        speed: 0.7 + Math.random() * 2.5,
        color: [COLORS.white, COLORS.cyan, COLORS.pink, COLORS.yellow, "#b9f3ff"][r < 0.5 ? 0 : 1 + Math.floor(Math.random() * 4)],
        tier,
      };
    });
    asteroids = Array.from({ length: 9 }, (_, i) => {
      const ang = (i % 2 === 0 ? 0.3 : 2.85) + (Math.random() - 0.5) * 0.5;
      const spd = 2 + Math.random() * 3; // sporo, mirno plutanje
      return {
        x: Math.random() * W,
        y: Math.random() * H,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd * 0.55,
        sprite: asteroidSprites[i % asteroidSprites.length],
        wobble: Math.random() * 6,
      };
    });
    drawSpace();
    drawTrack();
  }

  function updateCar(car: Car, dt: number, time: number) {
    const speed = 120;
    const d = { x: -rx * Math.sin(car.theta), y: ry * Math.cos(car.theta) };
    const len = Math.hypot(d.x, d.y);
    const cornerness = Math.abs(Math.cos(car.theta));
    const v = speed * (1 - 0.25 * cornerness);
    car.theta += (v * dt) / len;
    const p = ellipsePt(car.theta);
    car.x = p.x; car.y = p.y;

    const velAngle = Math.atan2(d.y, d.x);
    const targetDrift = car.driftGain * (0.15 + 0.6 * cornerness ** 2) + 0.06 * Math.sin(time * 3 + car.theta);
    car.drift += (targetDrift - car.drift) * Math.min(1, dt * 4);
    car.heading = velAngle + car.drift;
    return { velAngle, vx: Math.cos(velAngle) * v, vy: Math.sin(velAngle) * v };
  }

  function drawShip(car: Car, time: number) {
    const drifting = car.drift > 0.3;
    const flicker = Math.sin(time * 60 + car.x) > 0 ? 1 : 0;
    const flameLen = (drifting ? 5 : 3) + flicker;
    const hw = Math.floor(car.sprite.width / 2);
    ctx.save();
    ctx.globalAlpha = car.alpha;
    ctx.translate(Math.round(car.x), Math.round(car.y));
    ctx.rotate(car.heading);
    ctx.fillStyle = car.smoke ? COLORS.pink : COLORS.cyan;
    ctx.fillRect(-hw - flameLen, -3, flameLen, 2);
    ctx.fillRect(-hw - flameLen, 2, flameLen, 2);
    ctx.fillStyle = drifting ? COLORS.yellow : COLORS.cyan;
    ctx.fillRect(-hw - Math.max(1, flameLen - 1), -1, Math.max(1, flameLen - 1), 2);
    ctx.fillStyle = COLORS.white;
    ctx.fillRect(-hw - 1, -3, 2, 1);
    ctx.fillRect(-hw - 1, 2, 2, 1);
    ctx.drawImage(car.sprite, -hw, -Math.floor(car.sprite.height / 2));
    ctx.restore();
  }

  let last = performance.now();
  function frame(now: number) {
    if (canvas.style.display === "none") { last = now; requestAnimationFrame(frame); return; }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const time = now / 1000;

    const pv = updateCar(player, dt, time);
    updateCar(ghost, dt, time);

    const drifting = player.drift > 0.3;
    const pc = Math.cos(player.heading), ps = Math.sin(player.heading);
    if (drifting) {
      mctx.fillStyle = "rgba(255,46,136,0.48)";
      for (const side of [-3, 3]) {
        mctx.fillRect(Math.round(player.x - 10 * pc - side * ps), Math.round(player.y - 10 * ps + side * pc), 1, 1);
      }
    }
    const jetSpd = drifting ? 55 : 32;
    for (const side of [-3, 0, 3]) {
      if (!drifting && side === 0 && Math.random() < 0.5) continue;
      if (Math.random() < (drifting ? 0.95 : 0.55)) {
        const wx = player.x - 10 * pc - side * ps;
        const wy = player.y - 10 * ps + side * pc;
        jets.push({
          x: wx, y: wy,
          vx: -pc * jetSpd + pv.vx * 0.25 + (Math.random() - 0.5) * (drifting ? 14 : 6),
          vy: -ps * jetSpd + pv.vy * 0.25 + (Math.random() - 0.5) * (drifting ? 14 : 6),
          life: 0, max: drifting ? 0.28 + Math.random() * 0.16 : 0.16 + Math.random() * 0.1,
          hot: drifting,
        });
      }
    }
    if (drifting && Math.random() < 0.8) {
      const sx = player.x - 2 * pc - 5 * ps;
      const sy = player.y - 2 * ps + 5 * pc;
      jets.push({
        x: sx, y: sy,
        vx: -ps * 30 + pv.vx * 0.2 + (Math.random() - 0.5) * 8,
        vy: pc * 30 + pv.vy * 0.2 + (Math.random() - 0.5) * 8,
        life: 0, max: 0.18 + Math.random() * 0.08, hot: true, rcs: true,
      });
    }

    mctx.globalCompositeOperation = "destination-out";
    mctx.fillStyle = "rgba(0,0,0,0.02)";
    mctx.fillRect(0, 0, W, H);
    mctx.globalCompositeOperation = "source-over";

    // 1. Duboki svemir + planete
    ctx.drawImage(space, 0, 0);

    // 2. Zvezde (različitih veličina)
    for (const s of stars) {
      const tw = Math.sin(time * s.speed + s.phase);
      if (s.tier === 0) {
        if (tw > -0.3) {
          ctx.globalAlpha = tw > 0.7 ? 1 : 0.45;
          ctx.fillStyle = s.color;
          ctx.fillRect(s.x, s.y, 1, 1);
        }
      } else if (s.tier === 1) {
        ctx.globalAlpha = 0.45 + 0.45 * (0.5 + 0.5 * tw);
        ctx.fillStyle = s.color;
        ctx.fillRect(s.x, s.y, 2, 2);
      } else if (s.tier === 2) {
        const a = 0.4 + 0.55 * (0.5 + 0.5 * tw);
        ctx.globalAlpha = a * 0.55;
        ctx.fillStyle = s.color;
        ctx.fillRect(s.x - 1, s.y, 3, 1);
        ctx.fillRect(s.x, s.y - 1, 1, 3);
        ctx.globalAlpha = a;
        ctx.fillStyle = COLORS.white;
        ctx.fillRect(s.x, s.y, 1, 1);
      } else {
        const a = 0.5 + 0.5 * (0.5 + 0.5 * tw);
        ctx.globalAlpha = a * 0.35;
        ctx.fillStyle = s.color;
        ctx.fillRect(s.x - 2, s.y, 5, 1);
        ctx.fillRect(s.x, s.y - 2, 1, 5);
        ctx.globalAlpha = a * 0.75;
        ctx.fillRect(s.x - 1, s.y - 1, 3, 3);
        ctx.globalAlpha = a;
        ctx.fillStyle = COLORS.white;
        ctx.fillRect(s.x, s.y, 1, 1);
      }
    }
    ctx.globalAlpha = 1;

    // 3. Asteroidi ispod staze
    for (const a of asteroids) {
      a.x = (a.x + a.vx * dt + W + 16) % (W + 16) - 8;
      a.y = (a.y + a.vy * dt + H + 16) % (H + 16) - 8;
      const bob = Math.round(Math.sin(time * 1.4 + a.wobble) * 1);
      ctx.drawImage(a.sprite, Math.round(a.x), Math.round(a.y) + bob);
    }

    // 4. Staza od energetskog polja + pulsirajući impulsi i emiteri
    ctx.drawImage(track, 0, 0);
    ctx.fillStyle = COLORS.cyan;
    const pulseStep = (Math.PI * 2) / 14;
    const shift = (time * 0.45) % pulseStep;
    for (let k = 0; k < 14; k++) {
      const t = k * pulseStep + shift;
      const p = ellipsePt(t);
      ctx.globalAlpha = 0.22;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), 2, 2);
    }
    for (const em of emitters) {
      ctx.globalAlpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(time * 4.5 + em.phase));
      ctx.fillStyle = em.color;
      ctx.fillRect(em.x, em.y, 1, 1);
    }
    ctx.globalAlpha = 1;

    ctx.drawImage(marks, 0, 0);
    drawShip(ghost, time);
    drawShip(player, time);

    for (let i = jets.length - 1; i >= 0; i--) {
      const p = jets[i];
      p.life += dt;
      if (p.life > p.max) { jets.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.94; p.vy *= 0.94;
      const k = p.life / p.max;
      ctx.globalAlpha = (p.hot ? 0.95 : 0.72) * (1 - k);
      if (p.rcs) {
        ctx.fillStyle = k < 0.35 ? COLORS.white : COLORS.cyan;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
      } else if (p.hot) {
        ctx.fillStyle = k < 0.25 ? COLORS.white : k < 0.55 ? COLORS.yellow : k < 0.8 ? COLORS.pink : COLORS.cyan;
        const sz = k < 0.4 ? 2 : 1;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), sz, sz);
      } else {
        ctx.fillStyle = k < 0.35 ? COLORS.white : COLORS.cyan;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
      }
    }
    ctx.globalAlpha = 1;

    requestAnimationFrame(frame);
  }

  resize();
  window.addEventListener("resize", resize);
  requestAnimationFrame(frame);
}
