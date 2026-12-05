import type { GameBackend } from "../net";
import type { Brain } from "../ml";

/** Mini admin (otvara se na /#admin). Kasnije: pravi /admin na serveru. */
export async function renderAdmin(el: HTMLElement, backend: GameBackend, brain: Brain) {
  const st = await backend.getStats();
  const runs = await backend.getRuns();
  el.innerHTML = `
    <h2>ADMIN</h2>
    <p>AI SKILL: <b>${st.aiSkill}%</b></p>
    <p>RUNS: <b>${st.runs}</b> &middot; HUMAN LAPS: <b>${st.humanLaps}</b> &middot; SAMPLES: <b>${st.samples}</b></p>
    <p>LAST TRAINED: <b>${st.trainedAt ? new Date(st.trainedAt).toLocaleTimeString() : "-"}</b></p>
    <p><button id="adm-train">RETRAIN NOW</button> <button id="adm-export">EXPORT DATA</button> <button id="adm-reset">RESET ALL</button></p>
    <p id="adm-msg"></p>
    <p><a href="#">BACK TO GAME</a></p>`;
  const msg = el.querySelector("#adm-msg")!;
  el.querySelector("#adm-train")!.addEventListener("click", async () => {
    await brain.train(p => { msg.textContent = p.phase === "epoch" ? `EPOCH ${p.epoch}/${p.of} LOSS ${p.loss.toFixed(4)}` : p.phase === "done" ? `SKILL ${p.oldSkill}% -> ${p.newSkill}%` : p.phase.toUpperCase(); });
  });
  el.querySelector("#adm-export")!.addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(runs)], { type: "application/json" }));
    a.download = `drift-runs-${Date.now()}.json`; a.click();
  });
  el.querySelector("#adm-reset")!.addEventListener("click", async () => {
    if (prompt('Type RESET to delete all runs, model and leaderboard') === "RESET") { await backend.resetAll(); location.reload(); }
  });
}
