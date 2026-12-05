import { createCar, readSensors, stepCar, type Track } from "../physics";
import { Recorder } from "../ml";
import { DECISION_EVERY, NO_CONTROLS, PHYSICS_HZ, type CarState, type Controls, type Driver, type RunRecord } from "../shared/types";
import { KeyboardInput } from "../ui/input";
import { Renderer } from "../ui/render";
import { AI_SPRITE, PLAYER_SPRITE } from "../ui/sprites";
import { beep } from "../ui/audio";
import { hud } from "../ui/hud";

export interface SessionConfig {
  mode: "train" | "rush";
  laps: number;
  timeLimitS: number;
  record: boolean;          // TRAIN snima podatke za AI
  ai: Driver | null;        // shadow AI auto (ili null ako još nije treniran)
}

export interface SessionResult {
  aborted: boolean;
  run: RunRecord | null;    // snimljena vožnja (samo kad record=true)
  lapTimesMs: number[];
  totalMs: number;
  finished: boolean;        // završio sve krugove
  aiTotalMs: number | null; // vreme AI-a (ako je završio)
  aiProgress: number;
}

const fmt = (ms: number) => {
  const s = ms / 1000, m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${(s - m * 60).toFixed(2).padStart(5, "0")}`;
};
export { fmt as formatTime };

/** Jedna trka: igrač (+ shadow AI). Fiksni korak fizike, crtanje na rAF. */
export function runSession(track: Track, renderer: Renderer, cfg: SessionConfig): Promise<SessionResult> {
  return new Promise(resolve => {
    const input = new KeyboardInput();
    const ps = track.startPose(-0.6), as = track.startPose(0.6);
    const player = createCar(ps.x, ps.y, ps.heading, track);
    const ai: CarState | null = cfg.ai ? createCar(as.x, as.y, as.heading, track) : null;
    const playerSprite = PLAYER_SPRITE(), aiSprite = AI_SPRITE();
    const rec = cfg.record ? new Recorder() : null;
    const dt = 1 / PHYSICS_HZ;
    renderer.clearMarks();

    let step = 0, acc = 0, last = performance.now(), countdown = 3.0, raceTime = 0;
    let pc: Controls = NO_CONTROLS, ac: Controls = NO_CONTROLS;
    let lapStart = 0, offCount = 0, wasOn = true, done = false;
    let aiOff = 0, aiDone: number | null = null, aiDead = false;
    const lapTimes: number[] = [];
    let lastCount = 4;

    hud.show(cfg.mode, cfg.laps, !!ai);

    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") finish(true); };
    window.addEventListener("keydown", onKey);

    function finish(aborted: boolean) {
      if (done) return;
      done = true;
      input.dispose();
      window.removeEventListener("keydown", onKey);
      hud.center("");
      const run = rec ? rec.finish({
        mode: cfg.mode, durationMs: raceTime * 1000, progress: Math.max(0, player.progress),
        lapTimesMs: lapTimes, offTrackCount: offCount,
      }) : null;
      resolve({
        aborted, run, lapTimesMs: lapTimes, totalMs: raceTime * 1000,
        finished: lapTimes.length >= cfg.laps, aiTotalMs: aiDone, aiProgress: ai?.progress ?? 0,
      });
    }

    function physicsStep() {
      // igrač
      if (step % DECISION_EVERY === 0) {
        if (rec) rec.push(readSensors(player, track), pc, player.onTrack);
      }
      stepCar(player, pc, track, dt);
      if (wasOn && !player.onTrack) { offCount++; beep(140, 0.12, 0.05); }
      wasOn = player.onTrack;

      // shadow AI
      if (ai && cfg.ai && !aiDead) {
        if (step % DECISION_EVERY === 0) ac = cfg.ai.decide(readSensors(ai, track));
        stepCar(ai, aiDone !== null ? { ...NO_CONTROLS, brake: 1 } : ac, track, dt);
        aiOff = ai.onTrack ? 0 : aiOff + dt;
        if (aiOff > 1.5) aiDead = true; // AI izleteo; ostaje gde je
        if (aiDone === null && ai.progress >= cfg.laps) aiDone = (raceTime + dt) * 1000;
      }

      step++;
      raceTime += dt;
      if (Math.floor(player.progress) > lapTimes.length && player.progress > 0) {
        lapTimes.push((raceTime - lapStart) * 1000);
        lapStart = raceTime;
        beep(990, 0.1);
        if (lapTimes.length < cfg.laps) hud.flash(`LAP ${lapTimes.length + 1}`);
      }
      if (lapTimes.length >= cfg.laps || raceTime >= cfg.timeLimitS) finish(false);
    }

    function frame(now: number) {
      if (done) return;
      const fdt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (countdown > 0) {
        countdown -= fdt;
        const n = Math.ceil(countdown);
        if (n !== lastCount) { lastCount = n; beep(n > 0 ? 440 : 880, 0.15); hud.center(n > 0 ? String(n) : "GO!"); }
        if (countdown <= 0) setTimeout(() => { if (!done) hud.center(""); }, 600);
      } else {
        acc += fdt;
        while (acc >= dt && !done) {
          pc = input.read(dt, player);
          physicsStep();
          acc -= dt;
        }
      }
      renderer.draw([
        ...(ai ? [{ car: ai, sprite: aiSprite, alpha: aiDead ? 0.25 : 0.6, smoke: false }] : []),
        { car: player, sprite: playerSprite, alpha: 1, smoke: true },
      ], now / 1000, fdt);
      hud.update({
        lap: Math.min(cfg.laps, lapTimes.length + 1), time: fmt(raceTime * 1000),
        speed: Math.round(player.speed), offTrack: !player.onTrack && countdown <= 0,
        aiGap: ai ? player.progress - ai.progress : null, samples: rec?.count ?? null,
      });
      if (!done) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
}
