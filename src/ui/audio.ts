let audio: AudioContext | null = null;
let muted = typeof localStorage !== "undefined" && localStorage.getItem("da_muted") === "1";
let engineOscillator: OscillatorNode | null = null;
let engineFilter: BiquadFilterNode | null = null;
let engineGain: GainNode | null = null;
let tireNoise: AudioBufferSourceNode | null = null;
let tireFilter: BiquadFilterNode | null = null;
let tireGain: GainNode | null = null;
let tirePan: StereoPannerNode | null = null;

function getAudio(): AudioContext | null {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume().catch(() => {});
    return audio;
  } catch { return null; }
}

export function isMuted(): boolean { return muted; }

export function toggleMute(): boolean {
  muted = !muted;
  try { localStorage.setItem("da_muted", muted ? "1" : "0"); } catch { /* ignore */ }
  return muted;
}

/** Kratak 8-bit "bip" (square talas). */
export function beep(freq: number, dur: number, vol = 0.06) {
  if (muted) return;
  try {
    const context = getAudio();
    if (!context) return;
    const o = context.createOscillator();
    const g = context.createGain();
    o.type = "square";
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, context.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + dur);
    o.connect(g).connect(context.destination);
    o.start();
    o.stop(context.currentTime + dur);
  } catch { /* bez zvuka */ }
}

/** Pokreće lokalno sintetisan zvuk motora i pneumatika. */
export function startDrivingSound() {
  const context = getAudio();
  if (!context || engineOscillator) return;
  try {
    const engine = context.createOscillator();
    const engineTone = context.createBiquadFilter();
    const engineVolume = context.createGain();
    engine.type = "sawtooth";
    engine.frequency.value = 52;
    engineTone.type = "lowpass";
    engineTone.frequency.value = 420;
    engineVolume.gain.value = 0;
    engine.connect(engineTone).connect(engineVolume).connect(context.destination);
    engine.start();

    const noiseBuffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const noiseSamples = noiseBuffer.getChannelData(0);
    for (let i = 0; i < noiseSamples.length; i++) noiseSamples[i] = Math.random() * 2 - 1;

    const noise = context.createBufferSource();
    const tireTone = context.createBiquadFilter();
    const tireVolume = context.createGain();
    const pan = context.createStereoPanner();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    tireTone.type = "bandpass";
    tireTone.frequency.value = 900;
    tireTone.Q.value = 0.7;
    tireVolume.gain.value = 0;
    noise.connect(tireTone).connect(tireVolume).connect(pan).connect(context.destination);
    noise.start();

    engineOscillator = engine;
    engineFilter = engineTone;
    engineGain = engineVolume;
    tireNoise = noise;
    tireFilter = tireTone;
    tireGain = tireVolume;
    tirePan = pan;
  } catch { /* bez zvuka */ }
}

/** Menja ton i jačinu zvuka prema brzini, gasu, volanu i driftu. */
export function updateDrivingSound(speed: number, steer: number, driftAngle: number, throttle: number, brake: number) {
  startDrivingSound();
  const context = getAudio();
  if (!context || !engineOscillator || !engineFilter || !engineGain || !tireFilter || !tireGain || !tirePan) return;

  const now = context.currentTime;
  const speedRatio = Math.max(0, Math.min(1, speed / 175));
  const moving = speed > 1;
  const engineVolume = !muted && moving ? 0.018 + speedRatio * 0.025 + throttle * 0.012 : 0;
  engineOscillator.frequency.setTargetAtTime(52 + speedRatio * 105 + throttle * 12 - brake * 5, now, 0.08);
  engineFilter.frequency.setTargetAtTime(360 + speedRatio * 520 + throttle * 180, now, 0.08);
  engineGain.gain.setTargetAtTime(engineVolume, now, 0.08);

  const speedFactor = Math.min(1, speed / 38);
  const turn = Math.max(Math.abs(steer) * 0.72, Math.min(1, Math.abs(driftAngle) / 0.5));
  const tireVolume = !muted ? turn * speedFactor * 0.028 : 0;
  tireFilter.frequency.setTargetAtTime(850 + turn * 1500, now, 0.08);
  tireGain.gain.setTargetAtTime(tireVolume, now, 0.08);
  tirePan.pan.setTargetAtTime(Math.max(-1, Math.min(1, steer * 0.7)), now, 0.08);
}

/** Utišava i oslobađa generatore kada se trka završi ili resetuje. */
export function stopDrivingSound() {
  const engine = engineOscillator;
  const noise = tireNoise;
  const context = audio;
  if (!engine || !noise || !context || !engineGain || !tireGain) return;

  const now = context.currentTime;
  engineGain.gain.setTargetAtTime(0, now, 0.025);
  tireGain.gain.setTargetAtTime(0, now, 0.025);
  engineOscillator = null;
  engineFilter = null;
  engineGain = null;
  tireNoise = null;
  tireFilter = null;
  tireGain = null;
  tirePan = null;

  window.setTimeout(() => {
    try { engine.stop(); noise.stop(); } catch { /* već zaustavljeno */ }
    engine.disconnect();
    noise.disconnect();
  }, 180);
}
