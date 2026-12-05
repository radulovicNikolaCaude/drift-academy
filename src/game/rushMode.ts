import type { Brain } from "../ml";
import type { GameBackend } from "../net";
import type { Track } from "../physics";
import type { Renderer } from "../ui/render";
import { hidePanel, showPanel, waitForEnter } from "../ui/hud";
import { beep } from "../ui/audio";
import { getPlayerName, sanitizePlayerName, setPlayerName } from "../ui/player";
import { formatTime, runSession } from "./session";

const LAPS = 3;
const esc = (s: string) => s.replace(/[<>&"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "\"": "&quot;" }[c]!));

/** RUSH FORMULA: 3 kruga protiv AI-a, rang lista najboljih krugova. */
export async function playRush(track: Track, renderer: Renderer, brain: Brain, backend: GameBackend) {
  let res = await runSession(track, renderer, { mode: "rush", laps: LAPS, timeLimitS: 150, record: false, ai: brain.driver });
  while (res.reset) res = await runSession(track, renderer, { mode: "rush", laps: LAPS, timeLimitS: 150, record: false, ai: brain.driver });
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

  const head = `<h2>${res.finished ? "FINISH!" : "TIME UP"}</h2><ul class="laps">${laps}</ul>${verdict}`;
  let name = getPlayerName();
  if (name) {
    showPanel(`${head}<p>DRIVER <b>${esc(name)}</b></p><p class="hint">ENTER: LEADERBOARD</p>`);
    await waitForEnter();
  } else {
    name = await enterName(head);
    if (!name) { hidePanel(); return; }
    setPlayerName(name);
  }

  const place = await backend.submitScore({ name, lapMs: best, totalMs: res.totalMs, at: Date.now() });
  const top = await backend.getLeaderboard(8);
  const rows = top.map((e, i) => `<li class="${i === place - 1 ? "best" : ""}">${i + 1}. ${esc(e.name)} <b>${formatTime(e.lapMs)}</b></li>`).join("");
  showPanel(`<h2>BEST LAPS</h2><ol class="board">${rows}</ol><p><b>${esc(name)}</b> &middot; RANK <b>#${place}</b></p><p class="hint">ENTER: MENU</p>`);
  await waitForEnter();
  hidePanel();
}

function enterName(head: string): Promise<string | null> {
  return new Promise(res => {
    let name = "";
    const draw = () => {
      const shown = name.padEnd(3, "_");
      showPanel(`${head}<p>ENTER YOUR NAME</p><p class="name">${shown}</p><p class="hint">A-Z 0-9 &middot; ENTER OK &middot; ESC SKIP</p>`);
    };
    draw();
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") { window.removeEventListener("keydown", k); res(null); return; }
      if (/^[a-z0-9]$/i.test(e.key) && name.length < 8) {
        name = sanitizePlayerName(name + e.key);
        beep(660, 0.04);
      } else if (e.key === "Backspace") {
        name = name.slice(0, -1);
      } else if (e.key === "Enter" && name.length > 0) {
        window.removeEventListener("keydown", k);
        res(name);
        return;
      }
      draw();
    };
    setTimeout(() => window.addEventListener("keydown", k), 300);
  });
}
