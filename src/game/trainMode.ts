import type { Brain } from "../ml";
import type { Track } from "../physics";
import type { Renderer } from "../ui/render";
import { hidePanel, showPanel, waitForEnter } from "../ui/hud";
import { beep } from "../ui/audio";
import { getPlayerName } from "../ui/player";
import { formatTime, runSession } from "./session";

/** TRAIN JET: 2 kruga, vožnja se snima, AI uči posle svake vožnje. */
export async function playTrain(track: Track, renderer: Renderer, brain: Brain) {
  let res = await runSession(track, renderer, { mode: "train", laps: 2, timeLimitS: 90, record: true, ai: brain.driver });
  while (res.reset) res = await runSession(track, renderer, { mode: "train", laps: 2, timeLimitS: 90, record: true, ai: brain.driver });
  const run = res.run!;
  if (run.progress < 0.15) {
    showPanel(`<h2>RUN TOO SHORT</h2><p>DRIVE AT LEAST A BIT OF THE LAP<br>SO THE AI CAN LEARN</p><p class="hint">ENTER: MENU</p>`);
    await waitForEnter(); hidePanel(); return;
  }
  const driver = getPlayerName() ?? "DRIVER";
  const laps = res.lapTimesMs.map((t, i) => `<li>LAP ${i + 1} <b>${formatTime(t)}</b></li>`).join("");
  const head = `<h2>THANKS, ${driver}!</h2><ul class="laps">${laps}</ul>
    <p>RECORDED <b>${run.samples.length}</b> MOMENTS &middot; OFF TRACK <b>${run.offTrackCount}x</b></p>`;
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
