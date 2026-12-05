export const PALETTE = {
  sky: "#07061a",
  ground: "#0b0a22",
  groundDot: "#151335",
  asphalt: "#1a1838",
  asphaltDot: "#221f47",
  pink: "#ff2e88",
  cyan: "#29f3ff",
  yellow: "#ffd23f",
  green: "#3dff8a",
  white: "#f4f1ff",
  tire: "#0b0a14",
};

/** Pixel formula odozgo, nos gleda desno. 18 x 11 piksela, crtano u kodu. */
export function makeCarSprite(body: string, accent: string, helmet: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 18; c.height = 11;
  const g = c.getContext("2d")!;
  const rect = (x0: number, y0: number, x1: number, y1: number, col: string) => { g.fillStyle = col; g.fillRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1); };
  rect(0, 1, 1, 9, "#2a2550");           // zadnje krilo
  rect(0, 1, 1, 1, accent); rect(0, 9, 1, 9, accent);
  rect(3, 0, 6, 2, PALETTE.tire);         // zadnji točkovi
  rect(3, 8, 6, 10, PALETTE.tire);
  rect(12, 0, 14, 2, PALETTE.tire);       // prednji točkovi
  rect(12, 8, 14, 10, PALETTE.tire);
  rect(4, 1, 5, 1, "#3a3560"); rect(4, 9, 5, 9, "#3a3560");
  rect(2, 4, 15, 6, body);                // šasija
  rect(5, 3, 10, 3, body); rect(5, 7, 10, 7, body);
  rect(2, 5, 7, 5, accent);               // traka
  rect(8, 4, 10, 6, "#1a1733");           // kokpit
  rect(9, 5, 9, 5, helmet);               // kaciga
  rect(16, 5, 16, 5, body);               // nos
  rect(16, 2, 17, 8, "#2a2550");          // prednje krilo
  rect(17, 2, 17, 2, accent); rect(17, 8, 17, 8, accent);
  return c;
}

export const PLAYER_SPRITE = () => makeCarSprite(PALETTE.pink, PALETTE.white, PALETTE.yellow);
export const AI_SPRITE = () => makeCarSprite(PALETTE.cyan, PALETTE.white, PALETTE.white);
