import type { Stats } from "../shared/types";
import { startScene } from "./menuScene";
import { beep } from "./audio";

export type Mode = "train" | "rush";

/** Početni ekran: animirana scena, AI SKILL bar, dva dugmeta. */
export function createMenu(onStart: (mode: Mode) => void) {
  const bgCanvas = document.getElementById("bg") as HTMLCanvasElement;
  startScene(bgCanvas);
  const root = document.getElementById("menu")!;
  const bar = document.getElementById("skill-bar")!;
  const pctEl = document.getElementById("skill-pct")!;
  const lapsEl = document.getElementById("laps")!;
  const SEGMENTS = 20;
  const cells = Array.from({ length: SEGMENTS }, () => bar.appendChild(document.createElement("i")));
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>(".btn"));
  let selected = 0, active = true, fillTimer = 0;

  function renderSkill(v: number) {
    pctEl.textContent = `${Math.round(v)}%`;
    const on = Math.round((v / 100) * SEGMENTS);
    cells.forEach((c, i) => { c.className = i < on ? (i >= 17 ? "on max" : i >= 12 ? "on hot" : "on") : ""; });
  }

  function select(i: number) {
    selected = (i + buttons.length) % buttons.length;
    buttons.forEach((b, j) => b.classList.toggle("selected", j === selected));
    beep(660, 0.05);
  }

  function start(mode: Mode) {
    if (!active) return;
    beep(880, 0.08); setTimeout(() => beep(1320, 0.12), 90);
    onStart(mode);
  }

  buttons.forEach((b, i) => {
    b.addEventListener("mouseenter", () => { if (selected !== i) select(i); });
    b.addEventListener("click", () => start(b.dataset.mode as Mode));
  });

  window.addEventListener("keydown", (e) => {
    if (!active) return;
    if (["ArrowLeft", "ArrowUp", "a", "w"].includes(e.key)) select(selected - 1);
    else if (["ArrowRight", "ArrowDown", "d", "s", "Tab"].includes(e.key)) { e.preventDefault(); select(selected + 1); }
    else if (e.key === "1") start("train");
    else if (e.key === "2") start("rush");
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); start(buttons[selected].dataset.mode as Mode); }
  });

  return {
    show(stats: Stats) {
      active = true;
      root.style.display = ""; bgCanvas.style.display = "";
      lapsEl.textContent = String(stats.humanLaps);
      clearInterval(fillTimer);
      let shown = 0; renderSkill(0);
      fillTimer = window.setInterval(() => {
        shown = Math.min(stats.aiSkill, shown + 1); renderSkill(shown);
        if (shown >= stats.aiSkill) clearInterval(fillTimer);
      }, 28);
    },
    hide() { active = false; root.style.display = "none"; bgCanvas.style.display = "none"; },
  };
}
