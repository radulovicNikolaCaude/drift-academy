import type { ScoreEntry, Stats } from "../shared/types";
import type { GameBackend, TeacherEntry } from "../net";
import { formatTime } from "../game/session";
import { startScene } from "./menuScene";
import { beep, isMuted, playMusic, toggleMute } from "./audio";
import { getPlayerName, logoutPlayer, sanitizePlayerName, setPlayerName } from "./player";
import * as QRCode from "qrcode";
import { createBlimp } from "./blimp";
import { createMenuMascots } from "./fans";

export type Mode = "train" | "rush";

const esc = (s: string) => s.replace(/[<>&"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "\"": "&quot;" }[c]!));

/** Početni ekran: animirana scena, prijava takmičara, AI SKILL bar, Top 5 lista, dva dugmeta. */
export function createMenu(backend: GameBackend, onStart: (mode: Mode) => void) {
  const bgCanvas = document.getElementById("bg") as HTMLCanvasElement;
  startScene(bgCanvas);
  const blimp = createBlimp(); // cepelin sa JetBrains zastavom iza menija
  const mascots = createMenuMascots(); // gegajuće IDE ikonice u donjim uglovima
  const root = document.getElementById("menu")!;
  const bar = document.getElementById("skill-bar")!;
  const pctEl = document.getElementById("skill-pct")!;
  const rankEl = document.getElementById("skill-rank")!;
  const runsEl = document.getElementById("stat-runs")!;
  const lapsEl = document.getElementById("laps")!;
  const samplesEl = document.getElementById("stat-samples")!;
  const boardEl = document.getElementById("menu-board")!;
  const boardCard = document.getElementById("board-card")!;
  const boardActionHint = document.getElementById("board-action-hint")!;
  const boardName = document.getElementById("board-name")!;
  const tabLaps = document.getElementById("tab-laps")!, tabTeachers = document.getElementById("tab-teachers")!;
  // rang liste: najbrži krugovi (RUSH) ili najbolji učitelji AI-a (TRAIN)
  let boardMode: "laps" | "teachers" = "laps";
  let lastTeachers: TeacherEntry[] = [];
  if (!backend.getTeachers) tabTeachers.style.display = "none";
  const skillCard = document.getElementById("skill-card")!;
  const skillActionHint = document.getElementById("skill-action-hint")!;
  const deck = document.querySelector<HTMLElement>(".menu-deck")!;
  const rushSubEl = document.getElementById("rush-sub")!;
  const muteBtn = document.getElementById("menu-mute") as HTMLButtonElement;
  const shareBtn = document.getElementById("menu-share") as HTMLButtonElement;
  const shareDialog = document.createElement("dialog");
  shareDialog.className = "qr-dialog";
  shareDialog.setAttribute("aria-labelledby", "qr-title");
  shareDialog.innerHTML = `
    <div class="qr-content">
      <button type="button" class="qr-close" id="qr-close" aria-label="CLOSE QR CODE">X</button>
      <h2 id="qr-title">PLAY ON YOUR PHONE</h2>
      <p class="qr-instructions">SCAN THIS CODE TO OPEN THE GAME</p>
      <canvas id="game-qr" role="img" aria-label="QR CODE LINK TO THE GAME"></canvas>
      <p class="qr-local-warning" id="qr-local-warning" hidden>LOCALHOST ONLY WORKS ON THIS PC. USE THE NETWORK ADDRESS AND PORT SHOWN IN THE DEV SERVER TERMINAL.</p>
      <label class="qr-url-label" for="qr-url">GAME ADDRESS</label>
      <input id="qr-url" class="qr-url" type="url" autocomplete="url" spellcheck="false" aria-label="Game address for QR code" />
      <div class="qr-actions">
        <button type="button" class="pill pill-btn" id="qr-update">UPDATE QR</button>
        <button type="button" class="pill pill-btn" id="qr-copy">COPY LINK</button>
      </div>
      <p class="qr-status" id="qr-status" role="status" aria-live="polite"></p>
    </div>`;
  document.body.append(shareDialog);
  const qrCanvas = shareDialog.querySelector<HTMLCanvasElement>("#game-qr")!;
  const qrUrl = shareDialog.querySelector<HTMLInputElement>("#qr-url")!;
  const qrWarning = shareDialog.querySelector<HTMLElement>("#qr-local-warning")!;
  const qrStatus = shareDialog.querySelector<HTMLElement>("#qr-status")!;
  let qrRenderId = 0;

  async function renderQr() {
    let url: URL;
    try { url = new URL(qrUrl.value.trim()); }
    catch { qrStatus.textContent = "ENTER A VALID GAME ADDRESS."; return; }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      qrStatus.textContent = "USE AN HTTP OR HTTPS GAME ADDRESS.";
      return;
    }

    const renderId = ++qrRenderId;
    try {
      await QRCode.toCanvas(qrCanvas, url.href, {
        width: 240, margin: 2, errorCorrectionLevel: "M",
        color: { dark: "#07061a", light: "#f4f1ff" },
      });
      if (renderId !== qrRenderId) return;
      const hostname = url.hostname.toLowerCase();
      const localOnly = hostname === "localhost" || hostname.endsWith(".localhost") || hostname === "::1" || hostname === "[::1]" || hostname.startsWith("127.");
      qrWarning.hidden = !localOnly;
      qrStatus.textContent = localOnly ? "REPLACE LOCALHOST WITH THE PC'S NETWORK ADDRESS." : "READY TO SCAN.";
    } catch {
      qrStatus.textContent = "COULD NOT GENERATE THE QR CODE.";
    }
  }

  shareBtn.addEventListener("click", async () => {
    const url = new URL(location.href);
    url.hash = "";
    qrUrl.value = url.href;
    qrStatus.textContent = "GENERATING QR CODE...";
    shareDialog.showModal();
    // laptop zna svoju LAN adresu: telefoni na istom Wi-Fi-ju otvaraju nju, ne localhost
    const lan = await backend.shareUrl?.();
    if (lan) qrUrl.value = lan;
    void renderQr();
  });
  shareDialog.querySelector("#qr-close")!.addEventListener("click", () => shareDialog.close());
  shareDialog.querySelector("#qr-update")!.addEventListener("click", () => { void renderQr(); });
  shareDialog.querySelector("#qr-copy")!.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(qrUrl.value);
      qrStatus.textContent = "GAME LINK COPIED.";
    } catch {
      qrUrl.focus();
      qrUrl.select();
      qrStatus.textContent = "SELECTED — COPY THE GAME LINK.";
    }
  });
  shareDialog.addEventListener("click", event => {
    if (event.target === shareDialog) shareDialog.close();
  });
  shareDialog.addEventListener("close", () => shareBtn.focus());
  const SEGMENTS = 20;
  const cells = Array.from({ length: SEGMENTS }, () => bar.appendChild(document.createElement("i")));
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>(".btn"));
  let selected = 0, active = true, fillTimer = 0, loadSeq = 0;
  let lastBoard: ScoreEntry[] = [];

  function setSkillExpanded(expanded: boolean) {
    skillCard.classList.toggle("is-expanded", expanded);
    deck.classList.toggle("has-expanded-skill", expanded);
    root.classList.toggle("menu-expanded", expanded || boardCard.getAttribute("aria-expanded") === "true");
    skillCard.setAttribute("aria-expanded", String(expanded));
    skillCard.setAttribute("aria-label", expanded ? "AI BRAIN, CLICK TO CLOSE DETAILS" : "AI BRAIN, CLICK TO EXPAND DETAILS");
    skillActionHint.textContent = expanded ? "CLICK TO CLOSE" : "CLICK TO EXPAND";
  }

  function toggleSkill() {
    setSkillExpanded(skillCard.getAttribute("aria-expanded") !== "true");
  }

  skillCard.addEventListener("click", toggleSkill);
  skillCard.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      event.stopPropagation();
      toggleSkill();
    }
  });

  function setBoardExpanded(expanded: boolean) {
    boardCard.classList.toggle("is-expanded", expanded);
    root.classList.toggle("menu-expanded", expanded || skillCard.getAttribute("aria-expanded") === "true");
    boardCard.setAttribute("aria-expanded", String(expanded));
    boardCard.setAttribute("aria-label", expanded ? "TOP LAPS, CLICK TO CLOSE LEADERBOARD" : "TOP LAPS, CLICK TO EXPAND LEADERBOARD");
    boardActionHint.textContent = expanded ? "CLICK TO CLOSE" : "CLICK TO EXPAND";
    renderBoard(lastBoard);
  }

  function toggleBoard() {
    setBoardExpanded(boardCard.getAttribute("aria-expanded") !== "true");
  }

  boardCard.addEventListener("click", toggleBoard);
  boardCard.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      event.stopPropagation();
      toggleBoard();
    }
  });

  // Bar za prijavu takmičara (ubacuje se iznad .menu-deck)
  const playerBar = document.createElement("section");
  playerBar.className = "player-bar";
  playerBar.innerHTML = `
    <div class="player-info">
      <span class="player-label">DRIVER</span>
      <span class="player-name" id="player-name">GUEST</span>
      <span class="player-pb hidden" id="player-pb"></span>
    </div>
    <form class="player-form" id="player-form" autocomplete="off">
      <input class="player-input" id="player-input" type="text" maxlength="8" placeholder="NAME..." spellcheck="false" aria-label="Competitor name" />
      <button type="submit" class="pill pill-btn player-btn-in">LOG IN</button>
    </form>
    <button type="button" class="pill pill-btn player-btn-out hidden" id="player-logout">LOG OUT</button>
  `;
  root.insertBefore(playerBar, root.querySelector(".menu-deck"));

  const playerNameEl = playerBar.querySelector("#player-name")!;
  const playerPbEl = playerBar.querySelector("#player-pb")!;
  const playerForm = playerBar.querySelector("#player-form") as HTMLFormElement;
  const playerInput = playerBar.querySelector("#player-input") as HTMLInputElement;
  const logoutBtn = playerBar.querySelector("#player-logout") as HTMLButtonElement;

  function renderMute() {
    const m = isMuted();
    muteBtn.textContent = m ? "[M] SFX: OFF" : "[M] SFX: ON";
    muteBtn.classList.toggle("muted", m);
  }

  function renderPlayer() {
    const name = getPlayerName();
    const logged = name !== null;
    playerNameEl.textContent = name ?? "GUEST";
    playerNameEl.classList.toggle("logged", logged);
    playerForm.classList.toggle("hidden", logged);
    logoutBtn.classList.toggle("hidden", !logged);

    const pb = logged ? lastBoard.find(e => e.name.toUpperCase() === name) : undefined;
    if (pb) {
      playerPbEl.textContent = `PB ${formatTime(pb.lapMs)}`;
      playerPbEl.classList.remove("hidden");
    } else {
      playerPbEl.textContent = "";
      playerPbEl.classList.add("hidden");
    }
  }

  function renderSkill(v: number) {
    pctEl.textContent = `${Math.round(v)}%`;
    const on = Math.round((v / 100) * SEGMENTS);
    cells.forEach((c, i) => { c.className = i < on ? (i >= 17 ? "on max" : i >= 12 ? "on hot" : "on") : ""; });
  }

  function renderRank(skill: number) {
    if (skill <= 0) { rankEl.textContent = "UNTRAINED"; rankEl.className = "skill-rank"; }
    else if (skill < 40) { rankEl.textContent = "ROOKIE"; rankEl.className = "skill-rank rookie"; }
    else if (skill < 75) { rankEl.textContent = "DRIFTER"; rankEl.className = "skill-rank drifter"; }
    else { rankEl.textContent = "PRO AI"; rankEl.className = "skill-rank pro"; }
  }

  function setBoardMode(mode: "laps" | "teachers") {
    boardMode = mode;
    tabLaps.classList.toggle("is-on", mode === "laps"); tabLaps.setAttribute("aria-selected", String(mode === "laps"));
    tabTeachers.classList.toggle("is-on", mode === "teachers"); tabTeachers.setAttribute("aria-selected", String(mode === "teachers"));
    boardName.textContent = mode === "laps" ? "TOP LAPS" : "TOP TEACHERS";
    beep(660, 0.05);
    renderBoard(lastBoard);
    if (mode === "teachers") backend.getTeachers?.(100).then(renderTeachers).catch(() => {});
  }
  for (const [tab, mode] of [[tabLaps, "laps"], [tabTeachers, "teachers"]] as const) {
    tab.addEventListener("click", e => { e.stopPropagation(); setBoardMode(mode); }); // ne otvara/zatvara karticu
    tab.addEventListener("keydown", e => e.stopPropagation());
  }

  /** Najbolji učitelji: ko je AI-u dao najviše korisnih trenutaka vožnje (TRAIN JET). */
  function renderTeachers(entries: TeacherEntry[]) {
    lastTeachers = entries;
    if (boardMode !== "teachers") return;
    if (!entries.length) {
      boardEl.innerHTML = `<li class="board-empty">NO TEACHERS YET<br><span>DRIVE TRAIN JET TO TEACH THE AI!</span></li>`;
      return;
    }
    const current = getPlayerName();
    const visible = boardCard.classList.contains("is-expanded") ? entries : entries.slice(0, 5);
    boardEl.innerHTML = visible.map((e, i) => {
      const isMe = current !== null && e.name.toUpperCase() === current;
      const cls = [i < 3 ? `r${i + 1}` : "", isMe ? "me" : ""].filter(Boolean).join(" ");
      const you = isMe ? `<em class="you-tag">YOU</em>` : "";
      return `<li${cls ? ` class="${cls}"` : ""}><span class="b-pos">#${i + 1}</span><span class="b-name">${esc(e.name)}${you}</span><span class="b-time">${e.points} PTS</span></li>`;
    }).join("");
  }

  function renderBoard(entries: ScoreEntry[]) {
    lastBoard = entries;
    renderPlayer();
    if (boardMode === "teachers") { renderTeachers(lastTeachers); return; }
    if (!entries.length) {
      boardEl.innerHTML = `<li class="board-empty">NO RECORDS YET<br><span>BE THE FIRST!</span></li>`;
      return;
    }
    const current = getPlayerName();
    const visibleEntries = boardCard.classList.contains("is-expanded") ? entries : entries.slice(0, 5);
    boardEl.innerHTML = visibleEntries.map((e, i) => {
      const isMe = current !== null && e.name.toUpperCase() === current;
      const cls = [i < 3 ? `r${i + 1}` : "", isMe ? "me" : ""].filter(Boolean).join(" ");
      const you = isMe ? `<em class="you-tag">YOU</em>` : "";
      return `<li${cls ? ` class="${cls}"` : ""}><span class="b-pos">#${i + 1}</span><span class="b-name">${esc(e.name)}${you}</span><span class="b-time">${formatTime(e.lapMs)}</span></li>`;
    }).join("");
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

  playerInput.addEventListener("input", () => {
    const clean = sanitizePlayerName(playerInput.value);
    if (playerInput.value !== clean) playerInput.value = clean;
    playerInput.classList.remove("invalid");
  });

  playerInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { playerInput.blur(); }
  });

  playerForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const saved = setPlayerName(playerInput.value);
    if (!saved) {
      playerInput.classList.add("invalid");
      playerInput.focus();
      beep(220, 0.08);
      return;
    }
    playerInput.value = "";
    playerInput.blur();
    beep(880, 0.06); setTimeout(() => beep(1180, 0.08), 70);
    renderBoard(lastBoard);
  });

  logoutBtn.addEventListener("click", () => {
    logoutPlayer();
    logoutBtn.blur();
    beep(440, 0.06);
    renderBoard(lastBoard);
  });

  muteBtn.addEventListener("click", () => { toggleMute(); renderMute(); beep(720, 0.05); });

  buttons.forEach((b, i) => {
    b.addEventListener("mouseenter", () => { if (selected !== i) select(i); });
    b.addEventListener("click", () => start(b.dataset.mode as Mode));
  });

  window.addEventListener("keydown", (e) => {
    if (!active || shareDialog.open) return;
    if (e.key === "Escape") {
      if (skillCard.getAttribute("aria-expanded") === "true") {
        setSkillExpanded(false);
        skillCard.focus();
        return;
      }
      if (boardCard.getAttribute("aria-expanded") === "true") {
        setBoardExpanded(false);
        boardCard.focus();
        return;
      }
    }
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.target instanceof HTMLElement && e.target.closest("[role='button']")) return;
    if (["ArrowLeft", "ArrowUp", "a", "w", "A", "W"].includes(e.key)) { e.preventDefault(); select(selected - 1); }
    else if (["ArrowRight", "ArrowDown", "d", "s", "D", "S"].includes(e.key)) { e.preventDefault(); select(selected + 1); }
    else if (e.target instanceof HTMLElement && e.target.closest("button, a, select")) return;
    else if (e.key === "1") start("train");
    else if (e.key === "2") start("rush");
    else if ((e.key === "l" || e.key === "L") && getPlayerName() === null) { e.preventDefault(); playerInput.focus(); }
    else if (e.key === "m" || e.key === "M") { toggleMute(); renderMute(); beep(720, 0.05); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); start(buttons[selected].dataset.mode as Mode); }
  });

  renderMute();
  renderPlayer();

  function renderCounts(stats: Stats) {
    runsEl.textContent = String(stats.runs);
    lapsEl.textContent = String(stats.humanLaps);
    samplesEl.textContent = stats.samples >= 10000 ? `${(stats.samples / 1000).toFixed(1)}K` : String(stats.samples);
    renderRank(stats.aiSkill);
    rushSubEl.textContent = stats.aiSkill > 0 ? "BEAT THE SHADOW AI" : "TIME TRIAL · SET RECORD";
  }

  // Zajednički leaderboard i AI: dok je meni otvoren, osvežava se na par sekundi
  // (nove rezultate i nov AI skill sa drugih telefona).
  const POLL_MS = 3000;
  let pollTimer = 0, skillShown = 0, filling = false;
  async function poll() {
    const seq = loadSeq;
    try {
      const [stats, rows] = await Promise.all([backend.getStats(), backend.getLeaderboard(100)]);
      if (!active || seq !== loadSeq) return;
      renderCounts(stats);
      renderBoard(rows);
      if (boardMode === "teachers" && backend.getTeachers) renderTeachers(await backend.getTeachers(100));
      if (!filling && stats.aiSkill !== skillShown) { skillShown = stats.aiSkill; renderSkill(skillShown); }
    } catch { /* server privremeno nedostupan: probaj ponovo za par sekundi */ }
  }

  return {
    show(stats: Stats, leaderboard?: ScoreEntry[]) {
      active = true;
      root.style.display = ""; bgCanvas.style.display = ""; blimp.style.display = ""; mascots.style.display = "";
      playMusic("menu");
      renderMute();
      renderPlayer();
      renderCounts(stats);

      const seq = ++loadSeq;
      if (leaderboard) renderBoard(leaderboard);
      else backend.getLeaderboard(100).then(rows => { if (seq === loadSeq) renderBoard(rows); }).catch(() => { if (seq === loadSeq) renderBoard([]); });

      clearInterval(fillTimer);
      let shown = 0; renderSkill(0);
      filling = true; skillShown = stats.aiSkill;
      fillTimer = window.setInterval(() => {
        shown = Math.min(stats.aiSkill, shown + 1); renderSkill(shown);
        if (shown >= stats.aiSkill) { clearInterval(fillTimer); filling = false; }
      }, 28);

      clearInterval(pollTimer);
      pollTimer = window.setInterval(() => void poll(), POLL_MS);
    },
    hide() { active = false; clearInterval(pollTimer); root.style.display = "none"; bgCanvas.style.display = "none"; blimp.style.display = "none"; mascots.style.display = "none"; },
  };
}
