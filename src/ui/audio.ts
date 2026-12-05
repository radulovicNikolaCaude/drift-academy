let audio: AudioContext | null = null;
let muted = typeof localStorage !== "undefined" && localStorage.getItem("da_muted") === "1";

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
    audio ??= new AudioContext();
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = "square";
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + dur);
  } catch { /* bez zvuka */ }
}
