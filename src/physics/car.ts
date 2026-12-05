import { WORLD_H, WORLD_W, type CarState, type Controls } from "../shared/types";
import type { Track } from "./track";

// Sve konstante na jednom mestu: ovde se "štimuje" osećaj drifta.
export const CAR = {
  accel: 140,        // px/s^2 gas
  brake: 260,        // px/s^2 kočnica
  reverseAccel: 60,
  maxSpeed: 175,
  drag: 0.55,        // otpor vazduha (na stazi)
  grassDrag: 2.6,    // van staze mnogo sporije
  turnRate: 3.1,     // rad/s pri punom volanu
  steerResponse: 9,  // koliko brzo angVel prati volan
  grip: 9,           // bočni grip (veće = manje klizanja)
  slideGrip: 3.2,    // grip kad već kliza (drži drift)
  handbrakeGrip: 0.9,
  slideThreshold: 28,// px/s bočne brzine posle koje auto "kliza"
  handbrakeTurnBoost: 0.7,
};

export const CAR_LENGTH = 20;
export const CAR_WIDTH = 13;

export function createCar(x: number, y: number, heading: number, track: Track): CarState {
  const idx = track.nearestIndex(x, y);
  return { x, y, heading, vx: 0, vy: 0, angVel: 0, onTrack: true, trackIndex: idx, progress: 0, driftAngle: 0, speed: 0 };
}

/** Jedan korak fizike (dt u sekundama). Menja `car` u mestu. */
export function stepCar(car: CarState, c: Controls, track: Track, dt: number): void {
  const fx = Math.cos(car.heading), fy = Math.sin(car.heading);
  const rx = -fy, ry = fx;
  let vF = car.vx * fx + car.vy * fy;   // napred
  let vR = car.vx * rx + car.vy * ry;   // bočno (drift)

  // --- uzdužno: gas, kočnica, otpor ---
  vF += c.throttle * CAR.accel * dt;
  if (c.brake > 0) {
    if (vF > 1) vF = Math.max(0, vF - CAR.brake * c.brake * dt);
    else vF -= CAR.reverseAccel * c.brake * dt; // rikverc
  }
  if (c.handbrake > 0) vF -= Math.sign(vF) * Math.min(Math.abs(vF), 40 * c.handbrake * dt);
  const drag = car.onTrack ? CAR.drag : CAR.grassDrag;
  vF -= vF * drag * dt;
  vF = Math.max(-40, Math.min(CAR.maxSpeed, vF));

  // --- skretanje ---
  const speed = Math.hypot(vF, vR);
  const speedFactor = Math.min(1, speed / 55) * (1 - 0.35 * Math.min(1, speed / CAR.maxSpeed)); // pri velikoj brzini manje oštro
  const dir = vF >= 0 ? 1 : -1;
  const target = c.steer * CAR.turnRate * speedFactor * dir * (1 + CAR.handbrakeTurnBoost * c.handbrake);
  car.angVel += (target - car.angVel) * Math.min(1, CAR.steerResponse * dt);

  // --- bočni grip: ovde nastaje drift ---
  let grip = Math.abs(vR) > CAR.slideThreshold ? CAR.slideGrip : CAR.grip;
  // gas u krivini pri brzini "otkači" zadnji kraj (power oversteer)
  grip *= 1 - 0.3 * c.throttle * Math.abs(c.steer) * Math.min(1, speed / 140);
  grip = grip * (1 - c.handbrake) + CAR.handbrakeGrip * c.handbrake;
  if (!car.onTrack) grip *= 1.5;
  vR *= Math.exp(-grip * dt);

  // brzina u starom okviru -> svet; telo se okreće posebno (zato nastaje klizanje)
  car.vx = fx * vF + rx * vR;
  car.vy = fy * vF + ry * vR;
  car.heading += car.angVel * dt;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  // ivica sveta: zid koji odbija (da auto ne nestane sa ekrana)
  const M = 6;
  if (car.x < M || car.x > WORLD_W - M) { car.x = Math.max(M, Math.min(WORLD_W - M, car.x)); car.vx *= -0.3; car.vy *= 0.5; }
  if (car.y < M || car.y > WORLD_H - M) { car.y = Math.max(M, Math.min(WORLD_H - M, car.y)); car.vy *= -0.3; car.vx *= 0.5; }

  // --- staza: na stazi / napredak / krugovi ---
  car.onTrack = track.isOnTrack(car.x, car.y);
  const idx = track.nearestIndex(car.x, car.y, car.trackIndex);
  let d = idx - car.trackIndex;
  if (d > track.n / 2) d -= track.n;
  if (d < -track.n / 2) d += track.n;
  car.progress += d / track.n;
  car.trackIndex = idx;

  car.speed = speed;
  car.driftAngle = speed > 10 ? Math.atan2(vR, Math.max(1, Math.abs(vF))) : 0;
}

/** Ugao drifta između nosa i pravca kretanja, za dim i tragove guma. */
export function isDrifting(car: CarState): boolean {
  return car.speed > 40 && Math.abs(car.driftAngle) > 0.22;
}
