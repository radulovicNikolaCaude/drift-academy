import type { Brain } from "../ml";
import type { GameBackend } from "../net";
import type { Track } from "../physics";
import type { Renderer } from "../ui/render";
import { hidePanel, showPanel, waitForEnter } from "../ui/hud";
import { beep, sfx } from "../ui/audio";
import { getPlayerName, sanitizePlayerName, setPlayerName } from "../ui/player";
import { formatTime, runSession } from "./session";

const LAPS = 3;
const esc = (s: string) => s.replace(/[<>&"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "\"": "&quot;" }[c]!));

/** RUSH JET: dvoboj 1 na 1 sa AI-em koji ste naučili (3 kruga, ne snima se), rang lista najboljih krugova. */
export async function playRush(track: Track, renderer: Renderer, brain: Brain, backend: GameBackend) {
  const intro = brain.driver ? `AI SKILL ${brain.skill}%<br><small>CAN YOU BEAT IT?</small>` : undefined;
  const cfg = { mode: "rush" as const, laps: LAPS, timeLimitS: 150, record: false, ai: brain.driver, intro };
  let res = await runSession(track, renderer, cfg);
  while (res.reset) res = await runSession(track, renderer, { ...cfg, intro: undefined });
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
  // kraj trke: fanfara ako si pobedio (ili nema AI-a), inače "wah-wah"
  const won = !brain.driver || (res.finished && (res.aiTotalMs === null || res.totalMs < res.aiTotalMs));
  if (won) sfx.win(); else if (res.aiTotalMs === null || !res.finished) sfx.lose();

  const title = !res.finished ? "TIME UP" : !brain.driver ? "FINISH!" : won ? "YOU WIN!" : "YOU LOSE";
  const head = `<h2>${title}</h2><ul class="laps">${laps}</ul>${verdict}`;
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
  if (place === 1) sfx.record(); // novi rekord staze
  const top = await backend.getLeaderboard(8);
  const rows = top.map((e, i) => `<li class="${i === place - 1 ? "best" : ""}">${i + 1}. ${esc(e.name)} <b>${formatTime(e.lapMs)}</b></li>`).join("");
  showPanel(`<h2>BEST LAPS</h2><ol class="board">${rows}</ol><p><b>${esc(name)}</b> &middot; RANK <b>#${place}</b></p><p class="hint">ENTER: MENU</p>`);
  await waitForEnter();
  hidePanel();
}

function enterName(head: string): Promise<string | null> {
  return new Promise(res => {
    // input polje (radi i sa tastaturom na telefonu) + pravila iz main-a: do 8 znakova, ESC = preskoči
    let name = "";
    let done = false;
    const finish = (value: string | null) => {
      if (done || (value !== null && value.length === 0)) return;
      done = true;
      res(value);
    };
    showPanel(`${head}<p>ENTER YOUR NAME</p><p class="name"><input class="name-input" type="text" inputmode="text" autocapitalize="characters" autocomplete="off" maxlength="8" aria-label="ENTER YOUR NAME"></p><button class="name-submit" type="button">OK</button><p class="hint">A-Z 0-9 &middot; ENTER OK &middot; ESC SKIP</p>`);
    const input = document.querySelector<HTMLInputElement>("#panel .name-input")!;
    const submit = document.querySelector<HTMLButtonElement>("#panel .name-submit")!;
    submit.disabled = true;
    input.addEventListener("input", () => {
      const clean = sanitizePlayerName(input.value);
      if (clean.length > name.length) beep(660, 0.04);
      name = clean;
      input.value = name;
      submit.disabled = name.length === 0;
    });
    input.addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); finish(name); }
      else if (e.key === "Escape") { e.preventDefault(); finish(null); }
    });
    submit.addEventListener("click", () => finish(name));
    input.focus();
  });
}
