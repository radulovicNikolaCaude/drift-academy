import type { Brain } from "../ml";
import type { GameBackend } from "../net";
import type { Track } from "../physics";
import type { Renderer } from "../ui/render";
import { hidePanel, showPanel, waitForEnter } from "../ui/hud";
import { beep } from "../ui/audio";
import { formatTime, runSession } from "./session";

const LAPS = 3;

/** RUSH FORMULA: 3 kruga protiv AI-a, rang lista najboljih krugova. */
export async function playRush(track: Track, renderer: Renderer, brain: Brain, backend: GameBackend) {
  const res = await runSession(track, renderer, { mode: "rush", laps: LAPS, timeLimitS: 150, record: false, ai: brain.driver });
  if (res.aborted || res.lapTimesMs.length === 0) { hidePanel(); return; }

  const best = Math.min(...res.lapTimesMs);
  const laps = res.lapTimesMs.map((t, i) => `<li class="${t === best ? "best" : ""}">LAP ${i + 1} <b>${formatTime(t)}</b></li>`).join("");
  let verdict = "";
  if (brain.driver) {
    const youWin = res.finished && (res.aiTotalMs === null || res.totalMs < res.aiTotalMs);
    verdict = youWin ? `<p class="up">YOU BEAT THE AI!</p>` : `<p class="same">THE AI WINS THIS ONE</p>`;
    if (res.aiTotalMs !== null) verdict += `<p>AI TIME <b>${formatTime(res.aiTotalMs)}</b></p>`;
    else verdict += `<p>AI CRASHED AT ${Math.round(Math.max(0, res.aiProgress) / LAPS * 100)}% OF THE RACE</p>`;
  }
  beep(880, 0.1);

  // unos 3 slova
  const name = await enterName(`<h2>${res.finished ? "FINISH!" : "TIME UP"}</h2><ul class="laps">${laps}</ul>${verdict}`);
  const place = await backend.submitScore({ name, lapMs: best, totalMs: res.totalMs, at: Date.now() });
  const top = await backend.getLeaderboard(8);
  const rows = top.map((e, i) => `<li class="${i === place - 1 ? "best" : ""}">${i + 1}. ${e.name} <b>${formatTime(e.lapMs)}</b></li>`).join("");
  showPanel(`<h2>BEST LAPS</h2><ol class="board">${rows}</ol><p>YOU ARE <b>#${place}</b></p><p class="hint">ENTER: MENU</p>`);
  await waitForEnter();
  hidePanel();
}

function enterName(head: string): Promise<string> {
  return new Promise(res => {
    let name = "";
    const draw = () => showPanel(`${head}<p>ENTER YOUR NAME</p><p class="name">${(name + "___").slice(0, 3)}</p><p class="hint">A-Z, ENTER OK</p>`);
    draw();
    const k = (e: KeyboardEvent) => {
      if (/^[a-z0-9]$/i.test(e.key) && name.length < 3) { name += e.key.toUpperCase(); beep(660, 0.04); }
      else if (e.key === "Backspace") name = name.slice(0, -1);
      else if (e.key === "Enter" && name.length > 0) { window.removeEventListener("keydown", k); res(name); return; }
      draw();
    };
    setTimeout(() => window.addEventListener("keydown", k), 300);
  });
}
