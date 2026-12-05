import "./ui/style.css";
import { Track } from "./physics";
import { Brain } from "./ml";
import { LocalBackend } from "./net";
import { createMenu } from "./ui/menu";
import { Renderer } from "./ui/render";
import { renderAdmin } from "./ui/admin";
import { playTrain } from "./game/trainMode";
import { playRush } from "./game/rushMode";

// ----- spajanje modula -----
const track = new Track();
const backend = new LocalBackend();      // net tim: ovde ubaci ServerBackend
const brain = new Brain(backend, track);
const renderer = new Renderer(document.getElementById("game-canvas") as HTMLCanvasElement, track);
const gameEl = document.getElementById("game")!;
const adminEl = document.getElementById("admin")!;

const menu = createMenu(async (mode) => {
  menu.hide();
  gameEl.classList.remove("hidden");
  if (mode === "train") await playTrain(track, renderer, brain);
  else await playRush(track, renderer, brain, backend);
  gameEl.classList.add("hidden");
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

brain.init().then(() => {
  window.addEventListener("hashchange", route);
  route();
});
