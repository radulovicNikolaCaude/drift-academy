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
    let input: HTMLInputElement;
    let submit: HTMLButtonElement;
    const finish = () => {
      if (name.length > 0) res(name);
    };
    showPanel(`${head}<p>ENTER YOUR NAME</p><p class="name"><input class="name-input" type="text" inputmode="text" autocapitalize="characters" autocomplete="off" maxlength="3" aria-label="ENTER THREE LETTER NAME"></p><button class="name-submit" type="button">OK</button><p class="hint">A-Z, ENTER OK</p>`);
    input = document.querySelector<HTMLInputElement>("#panel .name-input")!;
    submit = document.querySelector<HTMLButtonElement>("#panel .name-submit")!;
    submit.disabled = true;
    input.addEventListener("input", () => {
      name = input.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3);
      input.value = name;
      submit.disabled = name.length === 0;
      if (name.length > 0) beep(660, 0.04);
    });
    input.addEventListener("keydown", e => {
      if (e.key === "Enter" && name.length > 0) { e.preventDefault(); finish(); }
    });
    submit.addEventListener("click", finish);
    input.focus();
  });
}
