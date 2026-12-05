// Headless provera: bot vozi stazu (umesto čoveka), snimamo, treniramo, merimo AI SKILL.
// Pokretanje: npm run sim
import { Track, createCar, stepCar, readSensors, isDrifting } from "../src/physics";
import { Recorder, Brain } from "../src/ml";
import { MemoryBackend } from "../src/net/memoryBackend";
import { DECISION_EVERY, PHYSICS_HZ, type Controls } from "../src/shared/types";

const track = new Track();

function bot(car: ReturnType<typeof createCar>, noise: number): Controls {
  const look = Math.round(18 + car.speed * 0.12);
  const tgt = track.pts[(car.trackIndex + look) % track.n];
  let diff = Math.atan2(tgt.y - car.y, tgt.x - car.x) - car.heading;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  const curve = Math.abs(Math.atan2(Math.sin(track.tangent((car.trackIndex + 40) % track.n) - track.tangent(car.trackIndex)), Math.cos(track.tangent((car.trackIndex + 40) % track.n) - track.tangent(car.trackIndex))));
  const vMax = 175 - curve * 110;
  return {
    steer: Math.max(-1, Math.min(1, diff * 2.6 + (Math.random() - 0.5) * noise)),
    throttle: car.speed < vMax ? 1 : 0,
    brake: car.speed > vMax + 25 ? 1 : 0,
    handbrake: Math.abs(diff) > 0.7 && car.speed > 90 ? 1 : 0,
  };
}

function drive(noise: number, laps = 2) {
  const p = track.startPose(0);
  const car = createCar(p.x, p.y, p.heading, track);
  const rec = new Recorder();
  const dt = 1 / PHYSICS_HZ;
  let c: Controls = { steer: 0, throttle: 0, brake: 0, handbrake: 0 }, off = 0, wasOn = true, drift = 0, steps = 0;
  const lapTimes: number[] = []; let lastLap = 0;
  for (; steps < 90 * PHYSICS_HZ && car.progress < laps; steps++) {
    if (steps % DECISION_EVERY === 0) { const s = readSensors(car, track); c = bot(car, noise); rec.push(s, c, car.onTrack); }
    stepCar(car, c, track, dt);
    if (wasOn && !car.onTrack) off++;
    wasOn = car.onTrack;
    if (isDrifting(car)) drift++;
    if (Math.floor(car.progress) > lapTimes.length) { lapTimes.push((steps - lastLap) * dt * 1000); lastLap = steps; }
  }
  return { run: rec.finish({ mode: "train", durationMs: steps * dt * 1000, progress: car.progress, lapTimesMs: lapTimes, offTrackCount: off }), drift: drift / steps };
}

const backend = new MemoryBackend();
const brain = new Brain(backend, track);
const r0 = drive(0.2);
console.log("bot run: progress", r0.run.progress.toFixed(2), "laps ms", r0.run.lapTimesMs.map(Math.round), "offtrack", r0.run.offTrackCount, "drift%", (r0.drift * 100).toFixed(0));

for (let i = 0; i < 10; i++) {
  const { run } = drive(0.5);
  const t0 = Date.now();
  await brain.addRunAndTrain(run, p => { if (p.phase === "done") console.log(`run ${i + 1}: prog ${run.progress.toFixed(2)} off ${run.offTrackCount} -> skill ${p.oldSkill} -> ${p.newSkill} (prihvaćen: ${p.accepted}) ${Date.now() - t0}ms`); });
}
