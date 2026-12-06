// HUD preko canvasa (HTML, da font bude oštar).
import { WORLD_H, WORLD_W } from "../shared/types";

const $ = (id: string) => document.getElementById(id)!;
const tagEls = new Map<string, HTMLElement>();

let flashTimer = 0, alertTimer = 0;

export const hud = {
  show(mode: "train" | "rush", laps: number, hasAI: boolean) {
    $("hud-mode").textContent = mode === "train" ? "TRAIN JET" : "RUSH JET";
    $("hud-mode").className = mode;
    $("hud-laps-total").textContent = String(laps);
    // TRAIN se vozi sam (nema AI-a na stazi), RUSH je dvoboj sa AI-em
    $("hud-ai").style.display = hasAI ? "" : "none";
    $("hud-noai").style.display = hasAI || mode === "train" ? "none" : "";
    $("hud-rec").style.display = mode === "train" ? "" : "none";
    hud.setResetVisible(true);
    $("hud-best").textContent = "--:--.--";
    $("hud-best").classList.remove("flash");
  },
  /** Ime vozača u sredini gornje trake. */
  setDriver(name: string | null) { $("hud-driver").textContent = (name ?? "GUEST").toUpperCase(); },
  /** Najbolji krug u ovoj trci; record = oboren tvoj najbolji (kratko trepne). */
  setBest(text: string, record: boolean) {
    const el = $("hud-best");
    el.textContent = text;
    if (record) { el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); }
  },
  setResetVisible(visible: boolean) { $("hud-reset").classList.toggle("hidden", !visible); },
  setSoundMuted(muted: boolean) { $("hud-sfx").textContent = `M SFX ${muted ? "OFF" : "ON"}`; },
  update(s: { lap: number; time: string; speed: number; offTrack: boolean; aiGap: number | null; aiWon?: boolean; clean: number | null }) {
    $("hud-lap").textContent = String(s.lap);
    $("hud-time").textContent = s.time;
    $("hud-speed").textContent = String(s.speed).padStart(3, "0");
    $("hud-speed-bar").style.width = `${Math.min(100, (s.speed / 175) * 100)}%`; // 175 = skoro maksimalna brzina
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
    if (s.clean !== null) $("hud-clean").textContent = String(s.clean);
  },
  /** "Pinovi" sa imenom iznad brodova (RUSH). null = skloni sve. Pozicije su u px scene (480x270). */
  tags(list: { id: string; x: number; y: number; text: string; cls: string }[] | null) {
    if (!list) { for (const el of tagEls.values()) el.remove(); tagEls.clear(); return; }
    for (const t of list) {
      let el = tagEls.get(t.id);
      if (!el) {
        el = document.createElement("div");
        el.className = `car-tag ${t.cls}`;
        el.textContent = t.text;
        document.querySelector(".stage")!.append(el);
        tagEls.set(t.id, el);
      }
      el.style.left = `${(t.x / WORLD_W) * 100}%`;
      el.style.top = `${((t.y - 11) / WORLD_H) * 100}%`;
    }
  },
  center(text: string) { $("hud-center").textContent = text; },
  /** Veliki alert preko ekrana (npr. kad AI pobedi), nestaje posle ms. */
  alert(html: string, ms = 3500, kind: "danger" | "info" = "danger") {
    const el = $("hud-alert");
    el.innerHTML = html;
    el.classList.toggle("info", kind === "info"); // info: tirkizno i gore, da ne pokriva 3-2-1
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
