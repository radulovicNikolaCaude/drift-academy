import { usableMoments, type Brain } from "../ml";
import type { GameBackend } from "../net";
import type { Track } from "../physics";
import type { Renderer } from "../ui/render";
import { hidePanel, showPanel, waitForEnter } from "../ui/hud";
import { beep } from "../ui/audio";
import { getPlayerName } from "../ui/player";
import { formatTime, runSession } from "./session";

const esc = (s: string) => s.replace(/[<>&"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "\"": "&quot;" }[c]!));

/** TRAIN JET: "nauči AI da vozi". Voziš sam (bez AI-a), vožnja se snima, AI uči od nje u pozadini.
 *  Bitno je voziti čisto: delovi van staze se bacaju. Učitelji se rangiraju po korisnim trenucima. */
export async function playTrain(track: Track, renderer: Renderer, brain: Brain, backend: GameBackend) {
  const cfg = { mode: "train" as const, laps: 2, timeLimitS: 90, record: true, ai: null, intro: "TEACH THE AI!<br><small>DRIVE CLEAN, IT LEARNS FROM YOU</small>" };
  let res = await runSession(track, renderer, cfg);
  while (res.reset) res = await runSession(track, renderer, { ...cfg, intro: undefined });
  const run = res.run!;
  if (run.progress < 0.15) {
    showPanel(`<h2>RUN TOO SHORT</h2><p>DRIVE AT LEAST A BIT OF THE LAP<br>SO THE AI CAN LEARN</p><p class="hint">ENTER: MENU</p>`);
    await waitForEnter(); hidePanel(); return;
  }
  const name = getPlayerName();
  const driver = name ?? "DRIVER";
  const laps = res.lapTimesMs.map((t, i) => `<li>LAP ${i + 1} <b>${formatTime(t)}</b></li>`).join("");
  // lekcija: koliko vožnje AI stvarno može da iskoristi
  const useful = usableMoments(run);
  const clean = Math.round((100 * useful) / Math.max(1, run.samples.length));
  let board = "";
  if (backend.addLesson && backend.getTeachers) {
    try {
      if (name) {
        const place = await backend.addLesson(name, useful);
        const top = await backend.getTeachers(5);
        board = `<p>TOP TEACHERS</p><ol class="board">${top.map((t, i) => `<li class="${t.name === name.toUpperCase() ? "best" : ""}">${i + 1}. ${esc(t.name)} <b>${t.points}</b></li>`).join("")}</ol><p>YOU ARE TEACHER <b>#${place}</b></p>`;
      } else board = `<p class="dim">SET YOUR NAME IN THE MENU<br>TO JOIN THE TOP TEACHERS</p>`;
    } catch { /* rang lista nije dostupna: vožnja je svakako sačuvana */ }
  }
  const head = `<h2>THANKS, ${esc(driver)}!</h2><ul class="laps">${laps}</ul>
    <p>YOUR LESSON: <b>${clean}%</b> CLEAN</p><p>THE AI GOT <b>${useful}</b> USEFUL MOMENTS</p>${board}`;
  showPanel(`${head}<p class="train">SAVING YOUR DRIVING...</p>`);

  let status = "";
  await brain.addRunAndTrain(run, p => {
    if (p.phase === "queued") {
      showPanel(`${head}<p class="up">SENT TO THE AI!</p><p>THE AI IS LEARNING FROM YOUR RUN.<br>WATCH THE AI SKILL IN THE MENU.</p><p class="hint">ENTER: MENU</p>`);
      beep(660, 0.1);
    }
    if (p.phase === "data") status = `DATASET: <b>${p.samples}</b> SAMPLES FROM <b>${p.runs}</b> BEST RUNS`;
    if (p.phase === "epoch") {
      const bar = "&#9608;".repeat(p.epoch) + "&#9617;".repeat(p.of - p.epoch);
      showPanel(`${head}<p>${status}</p><p class="train">TEACHING THE AI ${bar}</p>`);
    }
    if (p.phase === "eval") showPanel(`${head}<p>${status}</p><p class="train">AI IS TESTING ITSELF ALONE...</p>`);
    if (p.phase === "done") {
      const msg = p.newSkill > p.oldSkill
        ? `<p class="up">AI SKILL ${p.oldSkill}% &#9654; <b>${p.newSkill}%</b></p><p>YOU MADE THE AI BETTER!</p>`
        : `<p class="same">AI SKILL <b>${p.newSkill}%</b></p><p>NO JUMP THIS TIME,<br>YOUR LAPS ARE IN THE DATASET</p>`;
      if (p.newSkill > p.oldSkill) { beep(660, 0.1); setTimeout(() => beep(990, 0.2), 120); }
      showPanel(`${head}<p>${status}</p>${msg}<p class="hint">ENTER: MENU</p>`);
    }
  });
  await waitForEnter();
  hidePanel();
}
