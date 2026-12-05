import { RAY_COUNT, SENSOR_COUNT, type CarState } from "../shared/types";
import type { Track } from "./track";

/** Uglovi zraka u odnosu na nos auta (stepeni). */
export const RAY_ANGLES_DEG = [-90, -50, -22, 0, 22, 50, 90];
export const RAY_MAX = 120;

/** Dužina svakog zraka do ivice staze (u px, max RAY_MAX). */
export function castRays(car: CarState, track: Track): number[] {
  const out: number[] = [];
  for (const deg of RAY_ANGLES_DEG) {
    const a = car.heading + (deg * Math.PI) / 180;
    const dx = Math.cos(a), dy = Math.sin(a);
    let d = 0;
    while (d < RAY_MAX && track.isOnTrack(car.x + dx * d, car.y + dy * d)) d += 1.5;
    out.push(Math.min(d, RAY_MAX));
  }
  return out;
}

/**
 * Ulaz za AI: 7 zraka (0..1), brzina napred, bočna brzina, rotacija.
 * Sve normalizovano otprilike na -1..1. Redosled je deo ugovora sa ML modulom!
 */
export function readSensors(car: CarState, track: Track): number[] {
  const rays = castRays(car, track).map(d => d / RAY_MAX);
  const fx = Math.cos(car.heading), fy = Math.sin(car.heading);
  const vF = car.vx * fx + car.vy * fy;
  const vR = car.vx * -fy + car.vy * fx;
  const s = [...rays, vF / 175, vR / 100, car.angVel / 4];
  if (s.length !== SENSOR_COUNT || rays.length !== RAY_COUNT) throw new Error("sensor size mismatch");
  return s;
}

/** Ogledalo senzora (levo<->desno), za duplanje podataka u treningu. */
export function mirrorSensors(s: number[]): number[] {
  const rays = s.slice(0, RAY_COUNT).reverse();
  return [...rays, s[RAY_COUNT], -s[RAY_COUNT + 1], -s[RAY_COUNT + 2]];
}
