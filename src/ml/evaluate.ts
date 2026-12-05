import { createCar, readSensors, stepCar, type Track } from "../physics";
import { DECISION_EVERY, PHYSICS_HZ, type Driver, NO_CONTROLS } from "../shared/types";

export const EVAL = {
  laps: 2,             // AI vozi 2 kruga sam (drugi je "leteći" krug)
  maxSeconds: 70,
  offTrackLimitS: 0.5, // duže van staze = kraj testa
  stuckS: 2.5,
  completionWeight: 60,// 60% bara = pređe 2 kruga bez izletanja
  speedWeight: 40,     // 40% bara = koliko je brz u odnosu na najboljeg čoveka
};

export interface EvalResult { skill: number; progress: number; lapMs: number | null }

/**
 * AI SKILL (0-100): AI vozi SAM od starta, bez crtanja.
 *  - do 60%: koliki deo od 2 kruga pređe pre izletanja
 *  - +40%: brzina letećeg kruga u odnosu na najbolji ljudski krug (refLapMs)
 */
export function evaluateSkill(driver: Driver, track: Track, refLapMs: number | null): EvalResult {
  const start = track.startPose(0);
  const car = createCar(start.x, start.y, start.heading, track);
  const dt = 1 / PHYSICS_HZ;
  let c = NO_CONTROLS, off = 0, stuck = 0, lap1Step = -1;
  for (let step = 0; step < EVAL.maxSeconds * PHYSICS_HZ; step++) {
    if (step % DECISION_EVERY === 0) c = driver.decide(readSensors(car, track));
    stepCar(car, c, track, dt);
    off = car.onTrack ? 0 : off + dt;
    stuck = car.speed < 8 ? stuck + dt : 0;
    if (lap1Step < 0 && car.progress >= 1) lap1Step = step;
    if (car.progress >= EVAL.laps) {
      const lapMs = (step - lap1Step) * dt * 1000;
      const ratio = refLapMs ? refLapMs / lapMs : 0.6;
      const speedPart = Math.max(0, Math.min(1, (ratio - 0.6) / 0.4));
      return { skill: Math.round(EVAL.completionWeight + EVAL.speedWeight * speedPart), progress: car.progress, lapMs };
    }
    if (off > EVAL.offTrackLimitS || stuck > EVAL.stuckS || car.progress < -0.05) break;
  }
  const frac = Math.max(0, car.progress) / EVAL.laps;
  return { skill: Math.min(EVAL.completionWeight - 1, Math.floor(frac * EVAL.completionWeight)), progress: car.progress, lapMs: null };
}
