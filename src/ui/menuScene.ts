// Pozadinska scena početnog ekrana: noćno nebo, neon ovalna staza,
// pixel formula u driftu (dim + tragovi guma) i "shadow AI" auto iza nje.
// Sve se crta u niskoj rezoluciji pa CSS skalira (image-rendering: pixelated).

import { makeCarSprite } from "./sprites";

const SCALE = 4; // 1 "pixel" scene = 4 CSS piksela

type Star = { x: number; y: number; phase: number; speed: number; color: string };
type Smoke = { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number };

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
  sky: "#07061a",
  asphalt: "#15132f",
  asphaltDot: "#1d1a3d",
  pink: "#ff2e88",
  cyan: "#29f3ff",
  yellow: "#ffd23f",
  white: "#f4f1ff",
  tire: "#0b0a14",
};

export function startScene(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  const marks = document.createElement("canvas");       // tragovi guma (polako blede)
  const mctx = marks.getContext("2d")!;
  const track = document.createElement("canvas");       // statičan sloj staze
  const tctx = track.getContext("2d")!;

  let W = 0, H = 0, cx = 0, cy = 0, rx = 0, ry = 0;
  const TRACK_W = 26;
  let stars: Star[] = [];
  const smoke: Smoke[] = [];

  const player: Car = {
    theta: 0, heading: 0, drift: 0, x: 0, y: 0, alpha: 1, smoke: true, driftGain: 1,
    sprite: makeCarSprite(COLORS.pink, COLORS.white, COLORS.yellow),
  };
  const ghost: Car = {
    theta: -0.7, heading: 0, drift: 0, x: 0, y: 0, alpha: 0.5, smoke: false, driftGain: 0.8,
    sprite: makeCarSprite(COLORS.cyan, COLORS.white, COLORS.white),
  };

  function ellipsePt(t: number, rX = rx, rY = ry) {
    return { x: cx + rX * Math.cos(t), y: cy + rY * Math.sin(t) };
  }

  function resize() {
    W = Math.ceil(window.innerWidth / SCALE);
    H = Math.ceil(window.innerHeight / SCALE);
    canvas.width = W; canvas.height = H;
    marks.width = W; marks.height = H;
    track.width = W; track.height = H;
    cx = W / 2; cy = H / 2 + 4;
    rx = W * 0.42; ry = H * 0.38;
    ctx.imageSmoothingEnabled = false;
    stars = Array.from({ length: Math.floor((W * H) / 140) }, () => ({
      x: Math.floor(Math.random() * W),
      y: Math.floor(Math.random() * H),
      phase: Math.random() * Math.PI * 2,
      speed: 0.5 + Math.random() * 2.5,
      color: [COLORS.white, COLORS.cyan, COLORS.pink, COLORS.yellow][Math.random() < 0.7 ? 0 : 1 + Math.floor(Math.random() * 3)],
    }));
    drawTrack();
  }

  function drawTrack() {
    const g = tctx;
    g.clearRect(0, 0, W, H);
    const half = TRACK_W / 2;
    // asfalt: pikselizovano popunjavanje prstena
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const dx = (x + 0.5 - cx), dy = (y + 0.5 - cy);
        const outer = (dx * dx) / ((rx + half) ** 2) + (dy * dy) / ((ry + half) ** 2);
        const inner = (dx * dx) / ((rx - half) ** 2) + (dy * dy) / ((ry - half) ** 2);
        if (outer <= 1 && inner >= 1) {
          g.fillStyle = (x * 7 + y * 13) % 17 === 0 ? COLORS.asphaltDot : COLORS.asphalt;
          g.fillRect(x, y, 1, 1);
        }
      }
    }
    // neon ivice + ivičnjaci (curbs) u krivinama
    const steps = 900;
    for (let i = 0; i < steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const o = ellipsePt(t, rx + half, ry + half);
      const n = ellipsePt(t, rx - half, ry - half);
      g.fillStyle = COLORS.pink; g.fillRect(Math.round(o.x), Math.round(o.y), 1, 1);
      g.fillStyle = COLORS.cyan; g.fillRect(Math.round(n.x), Math.round(n.y), 1, 1);
      const inCorner = Math.abs(Math.cos(t)) > 0.8;
      if (inCorner) {
        const k = Math.floor(i / 12) % 2 === 0;
        const c1 = ellipsePt(t, rx - half + 2, ry - half + 2);
        g.fillStyle = k ? "#e8203a" : COLORS.white;
        g.fillRect(Math.round(c1.x), Math.round(c1.y), 2, 2);
      }
    }
    // start/cilj karirana linija (desno)
    for (let s = -half + 1; s < half; s += 2) {
      for (let r = 0; r < 4; r += 2) {
        const p = ellipsePt(0, rx + s, ry);
        g.fillStyle = ((s + r) / 2) % 2 === 0 ? COLORS.white : "#000";
        g.fillRect(Math.round(p.x) + r - 2, Math.round(p.y - 1), 2, 2);
      }
    }
    // neon lampe oko staze
    for (let i = 0; i < 28; i++) {
      const t = (i / 28) * Math.PI * 2;
      const p = ellipsePt(t, rx + half + 6, ry + half + 6);
      g.fillStyle = i % 2 ? COLORS.yellow : COLORS.pink;
      g.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
    }
  }

  function updateCar(car: Car, dt: number, time: number) {
    const speed = 120; // px scene / s
    const d = { x: -rx * Math.sin(car.theta), y: ry * Math.cos(car.theta) };
    const len = Math.hypot(d.x, d.y);
    // usporava u krivinama gde je oval najoštriji
    const cornerness = Math.abs(Math.cos(car.theta));
    const v = speed * (1 - 0.25 * cornerness);
    car.theta += (v * dt) / len;
    const p = ellipsePt(car.theta);
    car.x = p.x; car.y = p.y;

    const velAngle = Math.atan2(d.y, d.x);
    // nos "upada" ka unutra krivine (oversteer); malo talasa da izgleda živo
    const targetDrift = car.driftGain * (0.15 + 0.6 * cornerness ** 2) + 0.06 * Math.sin(time * 3 + car.theta);
    car.drift += (targetDrift - car.drift) * Math.min(1, dt * 4);
    car.heading = velAngle + car.drift;
    return { velAngle, vx: Math.cos(velAngle) * v, vy: Math.sin(velAngle) * v };
  }

  function rearWheels(car: Car) {
    const c = Math.cos(car.heading), s = Math.sin(car.heading);
    const local = [{ x: -4, y: -4 }, { x: -4, y: 4 }];
    return local.map(l => ({ x: car.x + l.x * c - l.y * s, y: car.y + l.x * s + l.y * c }));
  }

  function drawCar(car: Car) {
    ctx.save();
    ctx.globalAlpha = car.alpha;
    ctx.translate(Math.round(car.x), Math.round(car.y));
    ctx.rotate(car.heading);
    ctx.drawImage(car.sprite, -9, -5.5);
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

    // tragovi guma + dim samo za igrača
    if (player.drift > 0.3) {
      mctx.fillStyle = "rgba(4,3,10,0.85)";
      for (const w of rearWheels(player)) mctx.fillRect(Math.round(w.x), Math.round(w.y), 1, 1);
      if (Math.random() < 0.9) {
        for (const w of rearWheels(player)) {
          smoke.push({
            x: w.x, y: w.y,
            vx: -pv.vx * 0.12 + (Math.random() - 0.5) * 14,
            vy: -pv.vy * 0.12 + (Math.random() - 0.5) * 14,
            life: 0, max: 0.7 + Math.random() * 0.8, size: 1,
          });
        }
      }
    }
    // polako bledi tragove
    mctx.globalCompositeOperation = "destination-out";
    mctx.fillStyle = "rgba(0,0,0,0.012)";
    mctx.fillRect(0, 0, W, H);
    mctx.globalCompositeOperation = "source-over";

    // --- crtanje ---
    ctx.fillStyle = COLORS.sky;
    ctx.fillRect(0, 0, W, H);
    for (const s of stars) {
      const tw = Math.sin(time * s.speed + s.phase);
      if (tw > -0.3) {
        ctx.globalAlpha = tw > 0.7 ? 1 : 0.45;
        ctx.fillStyle = s.color;
        ctx.fillRect(s.x, s.y, 1, 1);
      }
    }
    ctx.globalAlpha = 1;
    ctx.drawImage(track, 0, 0);
    ctx.drawImage(marks, 0, 0);

    drawCar(ghost);
    drawCar(player);

    for (let i = smoke.length - 1; i >= 0; i--) {
      const p = smoke[i];
      p.life += dt;
      if (p.life > p.max) { smoke.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.96; p.vy *= 0.96;
      const k = p.life / p.max;
      const size = Math.round(1 + k * 5);
      ctx.globalAlpha = 0.55 * (1 - k);
      ctx.fillStyle = k < 0.3 ? "#ffffff" : "#b9b3e6";
      ctx.fillRect(Math.round(p.x - size / 2), Math.round(p.y - size / 2), size, size);
    }
    ctx.globalAlpha = 1;

    requestAnimationFrame(frame);
  }

  resize();
  window.addEventListener("resize", resize);
  requestAnimationFrame(frame);
}
