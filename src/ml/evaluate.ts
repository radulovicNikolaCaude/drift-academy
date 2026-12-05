import { createCar, readSensors, stepCar, type Track } from "../physics";
import { DECISION_EVERY, PHYSICS_HZ, type CarState, type Controls, type Driver, NO_CONTROLS } from "../shared/types";

export const EVAL = {
  laps: 2,             // AI vozi 2 kruga sam (drugi je "leteći" krug)
  maxSeconds: 120,
  completionWeight: 60,// 60% bara = vozi ceo krug sam, bez pomoći
  speedWeight: 40,     // 40% bara = koliko je brz u odnosu na najboljeg čoveka
  usePenalty: 0.12,    // svaki put kad pomoćnik mora da uskoči, deo za vožnju se smanjuje
};

/**
 * POMOĆNIK ZA POVRATAK NA STAZU (nije AI, ne uči se).
 * Kad AI izleti ili stane, pomoćnik ga polako i nespretno odveze do staze, pa vrati kontrolu AI-u.
 * Koristi se u testu skill-a i za shadow auto u igri, pa AI uvek pređe ceo krug.
 */
export const RECOVERY = {
  offStartS: 0.3,   // van staze duže od ovoga -> pomoćnik preuzima
  stuckStartS: 1.5, // skoro stoji ovoliko dugo -> pomoćnik preuzima
  backOnS: 0.4,     // ovoliko na stazi -> kontrola nazad AI-u
  speed: 45,        // px/s: polako
  lookAhead: 10,    // cilja tačku staze malo ispred sebe
  reverseAfterS: 0.6, // pomoćnik vozi a auto stoji (zid) -> rikverc
  reverseMaxS: 1.5,   // najduže u rikvercu, pa opet napred
  teleportS: 4,     // ako se i sa pomoćnikom zaglavi (npr. u ivici ekrana), tek onda teleport
};

/** Ugao od nosa auta do tačke staze ispred (rad, -PI..PI). */
function angleToTrack(car: CarState, track: Track): number {
  const t = track.pts[(car.trackIndex + RECOVERY.lookAhead) % track.n];
  const diff = Math.atan2(t.y - car.y, t.x - car.x) - car.heading;
  return Math.atan2(Math.sin(diff), Math.cos(diff));
}

function recoveryControls(car: CarState, track: Track): Controls {
  const diff = angleToTrack(car, track);
  return {
    steer: Math.max(-1, Math.min(1, diff * 2.5)),
    throttle: car.speed < RECOVERY.speed ? 0.8 : 0,
    brake: car.speed > RECOVERY.speed * 1.8 ? 1 : 0,
    handbrake: 0,
  };
}

/** Vrati auto na najbližu tačku sredine staze (samo kao poslednja rezerva). Napredak kruga ostaje. */
export function respawnCar(car: CarState, track: Track): void {
  const p = track.pts[car.trackIndex], h = track.tangent(car.trackIndex);
  Object.assign(car, { x: p.x, y: p.y, heading: h, vx: Math.cos(h) * 30, vy: Math.sin(h) * 30, angVel: 0, driftAngle: 0, speed: 30, onTrack: true });
}

/** Prati jedan auto: kad treba, umesto komandi AI-a vrati komande pomoćnika. */
export class RecoveryHelper {
  active = false;
  uses = 0;       // koliko puta je morao da uskoči
  helpedS = 0;    // koliko sekundi je vozio pomoćnik
  private off = 0; private on = 0; private stuck = 0; private reverse = 0;

  constructor(private track: Track) {}

  controls(car: CarState, ai: Controls, dt: number): Controls {
    this.off = car.onTrack ? 0 : this.off + dt;
    this.stuck = car.speed < 8 ? this.stuck + dt : 0;
    if (!this.active && (this.off > RECOVERY.offStartS || this.stuck > RECOVERY.stuckStartS)) {
      this.active = true; this.uses++; this.on = 0;
    }
    if (!this.active) return ai;
    this.helpedS += dt;
    if (this.stuck > RECOVERY.teleportS) { respawnCar(car, this.track); this.stuck = 0; this.reverse = 0; }
    this.on = car.onTrack ? this.on + dt : 0;
    if (this.on > RECOVERY.backOnS && car.speed >= 8) { this.active = false; this.reverse = 0; return ai; }

    // udario u zid ili okrenut leđima stazi: rikverc dok se nos ne okrene ka stazi
    const diff = angleToTrack(car, this.track);
    if (this.reverse <= 0 && (this.stuck > RECOVERY.reverseAfterS || (Math.abs(diff) > 2.3 && car.speed < 20))) this.reverse = RECOVERY.reverseMaxS;
    if (this.reverse > 0) {
      this.reverse -= dt;
      if (Math.abs(diff) < 1.0) this.reverse = 0; // nos gleda ka stazi: napred
      // u rikvercu je volan obrnut, pa -znak(diff) okreće nos ka stazi; kočnica iz mesta = rikverc
      return { steer: -Math.sign(diff), throttle: 0, brake: 1, handbrake: 0 };
    }
    return recoveryControls(car, this.track);
  }
}

export interface EvalResult { skill: number; progress: number; lapMs: number | null; uses: number; helpedS: number }

/**
 * AI SKILL (0-100): AI vozi SAM od starta, bez crtanja. Kad izleti, pomoćnik ga odveze do staze i AI nastavlja.
 *  - do 60%: koliki deo vremena je vozio sam, umanjeno za svaki put kad je pomoćnik morao da uskoči
 *  - +40%: brzina letećeg kruga u odnosu na najbolji ljudski krug (refLapMs)
 * Svaka krivina koju AI nauči = manje pomoći = par procenata više.
 */
export function evaluateSkill(driver: Driver, track: Track, refLapMs: number | null): EvalResult {
  const start = track.startPose(0);
  const car = createCar(start.x, start.y, start.heading, track);
  const helper = new RecoveryHelper(track);
  const dt = 1 / PHYSICS_HZ;
  let ai = NO_CONTROLS, lap1Step = -1, step = 0;
  for (; step < EVAL.maxSeconds * PHYSICS_HZ && car.progress < EVAL.laps; step++) {
    if (step % DECISION_EVERY === 0) ai = driver.decide(readSensors(car, track));
    stepCar(car, helper.controls(car, ai, dt), track, dt);
    if (lap1Step < 0 && car.progress >= 1) lap1Step = step;
  }
  const totalS = step * dt;
  const self = Math.max(0, 1 - helper.helpedS / Math.max(1, totalS));
  const drivePart = self / (1 + EVAL.usePenalty * helper.uses);
  const done = car.progress >= EVAL.laps;
  const lapMs = done && lap1Step >= 0 ? (step - lap1Step) * dt * 1000 : null;
  const ratio = refLapMs && lapMs ? refLapMs / lapMs : 0;
  const speedPart = Math.max(0, Math.min(1, (ratio - 0.6) / 0.4));
  const finished = Math.min(1, Math.max(0, car.progress) / EVAL.laps);
  const skill = Math.round(EVAL.completionWeight * drivePart * finished + EVAL.speedWeight * speedPart);
  return { skill, progress: car.progress, lapMs, uses: helper.uses, helpedS: helper.helpedS };
}
