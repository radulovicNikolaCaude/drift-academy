// HUD preko canvasa (HTML, da font bude oštar).
const $ = (id: string) => document.getElementById(id)!;

let flashTimer = 0, alertTimer = 0;

export const hud = {
  show(mode: "train" | "rush", laps: number, hasAI: boolean) {
    $("hud-mode").textContent = mode === "train" ? "TRAIN JET" : "RUSH JET";
    $("hud-mode").className = mode;
    $("hud-laps-total").textContent = String(laps);
    $("hud-ai").style.display = hasAI ? "" : "none";
    $("hud-noai").style.display = hasAI ? "none" : "";
    $("hud-rec").style.display = mode === "train" ? "" : "none";
    hud.setResetVisible(true);
  },
  setResetVisible(visible: boolean) { $("hud-reset").classList.toggle("hidden", !visible); },
  setSoundMuted(muted: boolean) { $("hud-sfx").textContent = `M SFX ${muted ? "OFF" : "ON"}`; },
  update(s: { lap: number; time: string; speed: number; offTrack: boolean; aiGap: number | null; aiWon?: boolean; samples: number | null }) {
    $("hud-lap").textContent = String(s.lap);
    $("hud-time").textContent = s.time;
    $("hud-speed").textContent = String(s.speed).padStart(3, "0");
    $("hud-off").style.visibility = s.offTrack ? "visible" : "hidden";
    if (s.aiWon) {
      // AI je već prošao cilj: i kad ga igrač posle prestigne, AI je pobedio
      $("hud-gap").textContent = "AI WON";
      $("hud-gap").className = "behind";
    } else if (s.aiGap !== null) {
      const ahead = s.aiGap >= 0;
      $("hud-gap").textContent = ahead ? "YOU LEAD" : "AI LEADS";
      $("hud-gap").className = ahead ? "lead" : "behind";
    }
    if (s.samples !== null) $("hud-samples").textContent = String(s.samples);
  },
  center(text: string) { $("hud-center").textContent = text; },
  /** Veliki alert preko ekrana (npr. kad AI pobedi), nestaje posle ms. */
  alert(html: string, ms = 3500) {
    const el = $("hud-alert");
    el.innerHTML = html;
    el.classList.remove("hidden");
    clearTimeout(alertTimer);
    alertTimer = window.setTimeout(() => el.classList.add("hidden"), ms);
  },
  flash(text: string, ms = 1000) {
    hud.center(text);
    clearTimeout(flashTimer);
    flashTimer = window.setTimeout(() => hud.center(""), ms);
  },
};

/** Panel u sredini ekrana (rezultati, trening, unos imena). */
export function showPanel(html: string) {
  const p = $("panel");
  p.innerHTML = html;
  p.classList.remove("hidden");
}
export function hidePanel() { $("panel").classList.add("hidden"); }

/** Čeka Enter (ili klik na panel). */
export function waitForEnter(): Promise<void> {
  return new Promise(res => {
    const done = () => { window.removeEventListener("keydown", k); $("panel").removeEventListener("click", done); res(); };
    const k = (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); done(); } };
    setTimeout(() => { window.addEventListener("keydown", k); $("panel").addEventListener("click", done); }, 300);
  });
}
