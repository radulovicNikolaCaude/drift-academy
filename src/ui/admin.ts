import type { GameBackend } from "../net";
import type { Brain } from "../ml";

/** Mini admin (otvara se na /#admin). Kasnije: pravi /admin na serveru. */
export async function renderAdmin(el: HTMLElement, backend: GameBackend, brain: Brain) {
  const st = await backend.getStats();
  const runs = await backend.getRuns();
  el.innerHTML = `
    <div class="admin-shell">
      <header class="admin-header">
        <div>
          <p class="admin-eyebrow">DRIFT ACADEMY / CONTROL PANEL</p>
          <h2>ADMIN</h2>
        </div>
        <a class="admin-back" href="#">BACK TO GAME</a>
      </header>
      <section class="admin-stats" aria-label="Game statistics">
        <article class="admin-card admin-card-skill"><span>AI SKILL</span><b>${st.aiSkill}%</b></article>
        <article class="admin-card"><span>RUNS</span><b>${st.runs}</b></article>
        <article class="admin-card"><span>HUMAN LAPS</span><b>${st.humanLaps}</b></article>
        <article class="admin-card"><span>SAMPLES</span><b>${st.samples}</b></article>
        <article class="admin-card admin-card-trained"><span>LAST TRAINED</span><b>${st.trainedAt ? new Date(st.trainedAt).toLocaleTimeString() : "-"}</b></article>
      </section>
      <section class="admin-actions" aria-label="Admin actions">
        <h3>TOOLS</h3>
        <div class="admin-action-buttons">
          <button id="adm-train" type="button">RETRAIN NOW</button>
          ${backend.setMaintenance ? `<button id="adm-maint" type="button" aria-pressed="false">MAINTENANCE: OFF</button>` : ""}
          <button id="adm-export" type="button">EXPORT DATA</button>
          <button id="adm-reset" type="button" aria-controls="adm-reset-confirm" aria-expanded="false">RESET ALL</button>
        </div>
        <div id="adm-reset-confirm" class="admin-confirm" role="group" aria-labelledby="adm-reset-title" aria-describedby="adm-reset-warning" hidden>
          <div>
            <h4 id="adm-reset-title">RESET ALL SAVED DATA?</h4>
            <p id="adm-reset-warning">THIS DELETES RUNS, THE AI MODEL AND THE LEADERBOARD. THIS CANNOT BE UNDONE.</p>
          </div>
          <div class="admin-confirm-buttons">
            <button id="adm-reset-cancel" type="button">KEEP DATA</button>
            <button id="adm-reset-confirm-button" type="button">YES, RESET ALL</button>
          </div>
        </div>
      </section>
      <p id="adm-msg" class="admin-message" role="status" aria-live="polite"></p>
    </div>`;

  const msg = el.querySelector("#adm-msg")!;

  // MAINTENANCE: telefoni (preko linka) dobiju ekran "UNDER MAINTENANCE"; laptop igra normalno
  const maintButton = el.querySelector<HTMLButtonElement>("#adm-maint");
  if (maintButton && backend.getMaintenance && backend.setMaintenance) {
    const renderMaint = (on: boolean) => {
      maintButton.textContent = on ? "MAINTENANCE: ON" : "MAINTENANCE: OFF";
      maintButton.setAttribute("aria-pressed", String(on));
      maintButton.classList.toggle("is-on", on);
    };
    renderMaint(await backend.getMaintenance().catch(() => false));
    maintButton.addEventListener("click", async () => {
      maintButton.disabled = true;
      try {
        const on = await backend.setMaintenance!(maintButton.getAttribute("aria-pressed") !== "true");
        renderMaint(on);
        msg.textContent = on ? "MAINTENANCE ON: PLAYERS CANNOT PLAY." : "MAINTENANCE OFF: GAME IS OPEN.";
      } catch {
        msg.textContent = "ONLY THE HOST LAPTOP CAN CHANGE MAINTENANCE.";
      } finally {
        maintButton.disabled = false;
      }
    });
  }
  const trainButton = el.querySelector<HTMLButtonElement>("#adm-train")!;
  trainButton.addEventListener("click", async () => {
    trainButton.disabled = true;
    msg.textContent = "TRAINING...";
    try {
      await brain.train(p => {
        msg.textContent = p.phase === "epoch" ? `EPOCH ${p.epoch}/${p.of} LOSS ${p.loss.toFixed(4)}` : p.phase === "done" ? `SKILL ${p.oldSkill}% -> ${p.newSkill}%` : p.phase.toUpperCase();
      });
    } catch {
      msg.textContent = "TRAINING FAILED. TRY AGAIN.";
    } finally {
      trainButton.disabled = false;
    }
  });

  el.querySelector("#adm-export")!.addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(runs)], { type: "application/json" }));
    a.download = `drift-runs-${Date.now()}.json`; a.click();
    msg.textContent = "DATA EXPORTED.";
  });

  const resetButton = el.querySelector<HTMLButtonElement>("#adm-reset")!;
  const resetConfirm = el.querySelector<HTMLElement>("#adm-reset-confirm")!;
  const cancelResetButton = el.querySelector<HTMLButtonElement>("#adm-reset-cancel")!;
  const confirmResetButton = el.querySelector<HTMLButtonElement>("#adm-reset-confirm-button")!;
  resetButton.addEventListener("click", () => {
    resetConfirm.hidden = false;
    resetButton.setAttribute("aria-expanded", "true");
    confirmResetButton.focus();
  });
  cancelResetButton.addEventListener("click", () => {
    resetConfirm.hidden = true;
    resetButton.setAttribute("aria-expanded", "false");
    msg.textContent = "";
    resetButton.focus();
  });
  confirmResetButton.addEventListener("click", async () => {
    confirmResetButton.disabled = true;
    cancelResetButton.disabled = true;
    resetButton.disabled = true;
    msg.textContent = "RESETTING ALL SAVED DATA...";
    try {
      await backend.resetAll();
      location.reload();
    } catch {
      msg.textContent = "RESET FAILED. CHECK YOUR DATA BEFORE RETRYING.";
      confirmResetButton.disabled = false;
      cancelResetButton.disabled = false;
      resetButton.disabled = false;
    }
  });
}
