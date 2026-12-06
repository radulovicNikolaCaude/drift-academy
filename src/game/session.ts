import { createCar, readSensors, stepCar, type Track } from "../physics";
import { Recorder, RecoveryHelper } from "../ml";
import { DECISION_EVERY, NO_CONTROLS, PHYSICS_HZ, type CarState, type Controls, type Driver, type RunRecord } from "../shared/types";
import { KeyboardInput } from "../ui/input";
import { Renderer } from "../ui/render";
import { AI_SPRITE, PLAYER_SPRITE } from "../ui/sprites";
import { beep, isMuted, playMusic, sfx, startDrivingSound, stopDrivingSound, toggleMute, updateDrivingSound } from "../ui/audio";
import { hud } from "../ui/hud";
import { getPlayerName } from "../ui/player";

export interface SessionConfig {
  mode: "train" | "rush";
  laps: number;
  timeLimitS: number;
  record: boolean;          // TRAIN snima podatke za AI
  ai: Driver | null;        // shadow AI auto (ili null: TRAIN se vozi sam)
  intro?: string;           // poruka na startu (npr. RUSH: "AI SKILL 84% - CAN YOU BEAT IT?")
}

export interface SessionResult {
  aborted: boolean;
  reset: boolean;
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
    let aiDone: number | null = null, aiDead = false, aiLaps = 0;
    const aiHelper = new RecoveryHelper(track); // kad AI izleti, polako ga odveze do staze
    const lapTimes: number[] = [];
    let lastCount = 4;
    const resetButton = document.getElementById("hud-reset") as HTMLButtonElement;

    hud.show(cfg.mode, cfg.laps, !!ai);
    hud.setSoundMuted(isMuted());
    hud.setDriver(getPlayerName());
    startDrivingSound();
    playMusic(cfg.mode === "rush" ? "race" : "menu", true); // TRAIN: mirna muzika, RUSH: brža; tiše dok voziš
    if (cfg.intro) hud.alert(cfg.intro, 3000, "info");
    let recOn = 0; // TRAIN: koliko snimljenih trenutaka je bilo na stazi (CLEAN %)

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish(true);
      else if (e.key.toLowerCase() === "r" && !e.repeat && countdown <= 0) finish(true, true); // R = reset trke
      else if (e.key.toLowerCase() === "m" && !e.repeat) {
        const nowMuted = toggleMute();
        hud.setSoundMuted(nowMuted);
        if (!nowMuted) beep(720, 0.05);
        updateDrivingSound(player.speed, pc.steer, player.driftAngle, pc.throttle, pc.brake);
      }
    };
    const onReset = () => finish(true, true);
    window.addEventListener("keydown", onKey);
    resetButton.addEventListener("click", onReset);

    function finish(aborted: boolean, reset = false) {
      if (done) return;
      done = true;
      input.dispose();
      window.removeEventListener("keydown", onKey);
      resetButton.removeEventListener("click", onReset);
      hud.setResetVisible(false);
      stopDrivingSound();
      hud.center("");
      hud.tags(null);
      document.getElementById("hud-alert")?.classList.add("hidden");
      const run = rec ? rec.finish({
        mode: cfg.mode, durationMs: raceTime * 1000, progress: Math.max(0, player.progress),
        lapTimesMs: lapTimes, offTrackCount: offCount,
      }) : null;
      resolve({
        aborted, reset, run, lapTimesMs: lapTimes, totalMs: raceTime * 1000,
        finished: lapTimes.length >= cfg.laps, aiTotalMs: aiDone, aiProgress: ai?.progress ?? 0,
      });
    }

    function physicsStep() {
      // igrač
      if (step % DECISION_EVERY === 0) {
        if (rec) { rec.push(readSensors(player, track), pc, player.onTrack); if (player.onTrack) recOn++; }
      }
      const previousPlayer = { x: player.x, y: player.y, heading: player.heading };
      stepCar(player, pc, track, dt);
      const playerCrossedStart = track.crossedStartLine(previousPlayer, player);
      updateDrivingSound(player.speed, pc.steer, player.driftAngle, pc.throttle, pc.brake);
      if (wasOn && !player.onTrack) { offCount++; beep(140, 0.12, 0.05); }
      wasOn = player.onTrack;

      // shadow AI
      if (ai && cfg.ai && !aiDead) {
        if (step % DECISION_EVERY === 0) ac = cfg.ai.decide(readSensors(ai, track));
        const previousAi = { x: ai.x, y: ai.y, heading: ai.heading };
        // posle cilja AI koči do zaustavljanja i stoji (kočnica iz mesta bi bila rikverc)
        const aiStop = { ...NO_CONTROLS, brake: ai.speed > 5 ? 1 : 0 };
        stepCar(ai, aiDone !== null ? aiStop : aiHelper.controls(ai, ac, dt), track, dt);
        if (aiDone === null && track.crossedStartLine(previousAi, ai) && ai.progress >= aiLaps + 1) {
          aiLaps++;
          if (aiLaps >= cfg.laps) {
            aiDone = (raceTime + dt) * 1000;
            // AI je stigao prvi: javi igraču, ali on svejedno završava svoj krug
            if (lapTimes.length < cfg.laps) { hud.alert("YOU LOST TO THE AI!<br><small>FINISH YOUR LAP</small>"); sfx.lose(); }
          }
        }
      }

      step++;
      raceTime += dt;
      if (playerCrossedStart && player.progress >= lapTimes.length + 1) {
        const lapMs = (raceTime - lapStart) * 1000;
        const prevBest = lapTimes.length ? Math.min(...lapTimes) : Infinity;
        lapTimes.push(lapMs);
        hud.setBest(fmt(Math.min(prevBest, lapMs)), lapMs < prevBest && prevBest !== Infinity); // trepne kad oboriš svoj krug
        lapStart = raceTime;
        if (lapTimes.length < cfg.laps) sfx.lap();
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
        if (n !== lastCount) {
          lastCount = n;
          beep(n > 0 ? 440 : 880, 0.15);
          if (n > 0) hud.center(String(n));
          else hud.flash("GO!");
        }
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
      // RUSH: ime vozača iznad tvog broda i "AI" iznad AI broda
      if (cfg.mode === "rush") {
        const you = (getPlayerName() ?? "YOU").toUpperCase();
        hud.tags([
          { id: "you", x: player.x, y: player.y, text: you, cls: "you" },
          ...(ai ? [{ id: "ai", x: ai.x, y: ai.y, text: "AI", cls: "ai" }] : []),
        ]);
      }
      hud.update({
        lap: Math.min(cfg.laps, lapTimes.length + 1), time: fmt(raceTime * 1000),
        speed: Math.round(player.speed), offTrack: !player.onTrack && countdown <= 0,
        aiGap: ai ? player.progress - ai.progress : null, aiWon: aiDone !== null && lapTimes.length < cfg.laps, clean: rec ? Math.round((100 * recOn) / Math.max(1, rec.count)) : null,
      });
      if (!done) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
}
