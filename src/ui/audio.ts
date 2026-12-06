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

// ---------------------------------------------------------------------------
// Arkadna muzika (8-bit, generisana u kodu, bez fajlova) i kratki "džinglovi".
// Namerno tiha: bas + lagani arpeđo; u trci malo brža sa tihim bubnjem.

type MusicKind = "menu" | "race";
const MUSIC_VOL = 0.8;                        // jačina muzike u meniju
const MUSIC_DRIVE = 0.35;                     // tokom vožnje tiše, da se čuje motor
const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);
// Am - F - C - G (po jedan takt)
const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
const ROOTS = [45, 41, 48, 43];
const BPM: Record<MusicKind, number> = { menu: 120, race: 145 }; // bilo 96 / 128

let musicKind: MusicKind | null = null;
let musicGain: GainNode | null = null;
let musicTimer = 0, musicStep = 0, musicNext = 0;
let noiseBuf: AudioBuffer | null = null;

/** Jedna nota. soft = legato (meki početak, drži, pa se lagano gasi), inače kratak "pik". */
function tone(ctx: AudioContext, out: AudioNode, type: OscillatorType, freq: number, t: number, dur: number, vol: number, soft = false) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  if (soft) {
    g.gain.exponentialRampToValueAtTime(vol, t + 0.03);
    g.gain.setValueAtTime(vol, t + dur * 0.6);
  } else {
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  }
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t); o.stop(t + dur + 0.02);
}

function hat(ctx: AudioContext, out: AudioNode, t: number, vol: number) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.1, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  n.buffer = noiseBuf; f.type = "highpass"; f.frequency.value = 7000;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
  n.connect(f).connect(g).connect(out);
  n.start(t); n.stop(t + 0.05);
}

/** Jedan šesnaestinski korak muzike: tihi pad akorda, lagani bas, tekući arpeđo (legato, ne seckano). */
function musicStepAt(ctx: AudioContext, out: AudioNode, kind: MusicKind, step: number, t: number, sixteenth: number) {
  const bar = Math.floor(step / 16) % 4, s = step % 16;
  const chord = CHORDS[bar], root = ROOTS[bar];
  const arp = [0, 1, 2, 1];
  // pad: ceo takt drži akord (popunjava prostor između nota)
  if (s === 0) for (const n of chord) tone(ctx, out, "triangle", midi(n), t, sixteenth * 16, 0.022, true);
  if (kind === "menu") {
    if (s % 4 === 0) tone(ctx, out, "triangle", midi(root + 12), t, sixteenth * 4, 0.06, true);
    if (s % 2 === 0) tone(ctx, out, "square", midi(chord[arp[(s / 2) % 4]] + 12), t, sixteenth * 2.4, 0.016, true);
    if (s % 4 === 2) hat(ctx, out, t, 0.008);
  } else {
    if (s % 2 === 0) tone(ctx, out, "triangle", midi(root + 12 + (s % 4 === 2 ? 12 : 0)), t, sixteenth * 2, 0.06, true);
    tone(ctx, out, "square", midi(chord[arp[s % 4]] + 12 + (s >= 8 ? 12 : 0)), t, sixteenth * 1.3, 0.013, true);
    if (s % 4 === 2) hat(ctx, out, t, 0.016);
    if (s % 8 === 0) tone(ctx, out, "sine", 70, t, 0.12, 0.07); // meki "kick"
  }
}

function musicTick() {
  const ctx = audio;
  if (!ctx || !musicKind || !musicGain) return;
  const sixteenth = 60 / BPM[musicKind] / 4;
  if (musicNext < ctx.currentTime) musicNext = ctx.currentTime + 0.05; // posle pauze (tab u pozadini)
  while (musicNext < ctx.currentTime + 0.25) {
    if (!muted) musicStepAt(ctx, musicGain, musicKind, musicStep, musicNext, sixteenth);
    musicStep++;
    musicNext += sixteenth;
  }
}

/** Pusti muziku za meni ili trku (null = tišina). driving = tiše (vožnja). Ista muzika se ne restartuje. */
export function playMusic(kind: MusicKind | null, driving = false) {
  const ctx = getAudio();
  if (!ctx) return;
  if (!musicGain) { musicGain = ctx.createGain(); musicGain.gain.value = 0; musicGain.connect(ctx.destination); }
  musicGain.gain.setTargetAtTime(driving ? MUSIC_DRIVE : MUSIC_VOL, ctx.currentTime, 0.3); // glatko utiša/pojača
  if (kind === musicKind) return;
  musicKind = kind;
  musicStep = 0;
  musicNext = ctx.currentTime + 0.1;
  clearInterval(musicTimer);
  if (kind) musicTimer = window.setInterval(musicTick, 60);
}

/** Kratka melodija od nekoliko nota (8-bit). */
function jingle(notes: [number, number][], vol = 0.035) {
  if (muted) return;
  const ctx = getAudio();
  if (!ctx) return;
  let t = ctx.currentTime + 0.02;
  for (const [n, d] of notes) { if (n > 0) tone(ctx, ctx.destination, "square", midi(n), t, d * 0.95, vol); t += d; }
}

/** Arkadni efekti za događaje u igri. */
export const sfx = {
  lap: () => jingle([[76, 0.07], [84, 0.12]]),
  win: () => jingle([[72, 0.1], [76, 0.1], [79, 0.1], [84, 0.3]]),
  lose: () => jingle([[67, 0.18], [66, 0.18], [65, 0.18], [64, 0.4]], 0.03),
  record: () => jingle([[79, 0.08], [84, 0.08], [88, 0.08], [91, 0.08], [96, 0.3]]),
};

// browser pušta zvuk tek posle prvog klika/tastera: tad "probudi" audio
if (typeof window !== "undefined") {
  const wake = () => { getAudio(); window.removeEventListener("pointerdown", wake); window.removeEventListener("keydown", wake); };
  window.addEventListener("pointerdown", wake);
  window.addEventListener("keydown", wake);
}
