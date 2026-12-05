// Blimp na početnom ekranu: pixel art cepelin (crtan u kodu) koji vuče zastavu sa JetBrains logom.
// Logo je zvanični SVG iz src/ui/brand/ (lokalno, oštar na svakoj veličini).
import jetbrainsUrl from "./brand/jetbrains.svg";

const W = 48, H = 20; // pixel art cepelina (uvećava se CSS-om)

function drawBlimp(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  c.className = "blimp-body";
  const g = c.getContext("2d")!;
  const px = (x: number, y: number, col: string) => { g.fillStyle = col; g.fillRect(x, y, 1, 1); };
  // telo: elipsa sa senkom (nos desno, leti nadesno)
  const cx = 26, cy = 8, rx = 18, ry = 6.5;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry, d = dx * dx + dy * dy;
    if (d > 1) continue;
    const col = d > 0.82 ? "#3a3566" : dy < -0.35 ? "#e4e1ff" : dy > 0.4 ? "#7d78b8" : "#b9b5e8";
    px(x, y, col);
  }
  // pruga u bojama igre
  for (let x = 10; x < 43; x++) if (((x + 0.5 - cx) / rx) ** 2 + ((9.5 - cy) / ry) ** 2 < 0.9) { px(x, 9, "#ff2e88"); px(x, 10, "#29f3ff"); }
  // repna peraja (levo, pozadi)
  for (const [x, y] of [[6, 2], [7, 2], [7, 3], [8, 3], [8, 4], [9, 4], [6, 14], [7, 14], [7, 13], [8, 13], [8, 12], [9, 12], [5, 7], [6, 7], [6, 8], [7, 8], [5, 9], [6, 9]]) px(x, y, "#ff2e88");
  // gondola sa prozorima
  for (let x = 21; x < 32; x++) { px(x, 15, "#3a3566"); px(x, 16, "#26224d"); }
  for (const x of [23, 26, 29]) px(x, 15, "#ffd23f");
  px(22, 14, "#3a3566"); px(30, 14, "#3a3566");
  // žmigavac na nosu
  px(44, 8, "#3dff8a");
  return c;
}

/** Ubaci blimp iza menija (iznad pozadine). Vraća element da meni može da ga sakrije u igri. */
export function createBlimp(): HTMLElement {
  const fly = document.createElement("div");
  fly.className = "blimp-fly";
  fly.setAttribute("aria-hidden", "true");
  const banner = document.createElement("div");
  banner.className = "blimp-banner";
  const logo = document.createElement("img");
  logo.src = jetbrainsUrl;
  logo.alt = "";
  banner.append(logo);
  const rope = document.createElement("span");
  rope.className = "blimp-rope";
  fly.append(banner, rope, drawBlimp());
  document.getElementById("bg")!.after(fly);
  return fly;
}
