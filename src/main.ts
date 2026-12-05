import "./ui/style.css";
import { Track } from "./physics";
import { Brain } from "./ml";
import { LocalBackend, ServerBackend, type GameBackend } from "./net";
import { createMenu } from "./ui/menu";
import { Renderer } from "./ui/render";
import { renderAdmin } from "./ui/admin";
import { playTrain } from "./game/trainMode";
import { playRush } from "./game/rushMode";

// ----- spajanje modula -----
async function boot() {
  const track = new Track();
  // Laptop server (npm run dev / preview) => svi dele vožnje, AI i leaderboard. Bez servera: samo ovaj browser.
  const backend: GameBackend = (await ServerBackend.available()) ? new ServerBackend() : new LocalBackend();
  const brain = new Brain(backend, track);
  const renderer = new Renderer(document.getElementById("game-canvas") as HTMLCanvasElement, track);
  const gameEl = document.getElementById("game")!;
  const adminEl = document.getElementById("admin")!;

  let inGame = false;
  const menu = createMenu(backend, async (mode) => {
    inGame = true;
    menu.hide();
    gameEl.classList.remove("hidden");
    if (mode === "train") await playTrain(track, renderer, brain);
    else await playRush(track, renderer, brain, backend);
    gameEl.classList.add("hidden");
    inGame = false;
    menu.show(await backend.getStats());
  });

  async function route() {
    if (location.hash === "#admin") {
      menu.hide(); adminEl.classList.remove("hidden");
      await renderAdmin(adminEl, backend, brain);
    } else {
      adminEl.classList.add("hidden");
      menu.show(await backend.getStats());
    }
  }

  // za debug iz konzole u dev modu: __da.brain, __da.backend ...
  if (import.meta.env.DEV) Object.assign(window, { __da: { track, backend, brain, renderer } });

  await brain.init();

  // Kad laptop istrenira nov model (od bilo čije vožnje), preuzmi ga.
  // Tokom trke se ne menja: shadow auto vozi model sa kojim je trka počela.
  if (backend.modelVersion) {
    let version = await backend.modelVersion().catch(() => 0);
    setInterval(async () => {
      if (inGame || brain.isTraining) return;
      const v = await backend.modelVersion!().catch(() => version);
      if (v !== version) { version = v; await brain.init(); }
    }, 5000);
  }

  window.addEventListener("hashchange", route);
  route();
}

void boot();
