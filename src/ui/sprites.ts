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

/** Futuristički leteći brod odozgo, nos gleda desno. 20 x 13 piksela, crtan u kodu. */
export function makeCarSprite(body: string, accent: string, core: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 20; c.height = 13;
  const g = c.getContext("2d")!;
  const rect = (x0: number, y0: number, x1: number, y1: number, col: string) => {
    g.fillStyle = col;
    g.fillRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  };

  // Zadnja krila / delta stabilizatori
  rect(3, 1, 6, 4, "#241f4a");
  rect(3, 8, 6, 11, "#241f4a");
  rect(7, 2, 10, 4, body);
  rect(7, 8, 10, 10, body);
  rect(4, 3, 9, 4, body);
  rect(4, 8, 9, 9, body);

  // Neonske ivice krila
  rect(3, 1, 7, 1, accent);
  rect(3, 11, 7, 11, accent);
  rect(8, 2, 11, 2, accent);
  rect(8, 10, 11, 10, accent);

  // Dvostruki zadnji potisnici (thruster pods)
  rect(1, 3, 4, 4, "#352f66");
  rect(1, 8, 4, 9, "#352f66");
  rect(0, 3, 1, 4, core);   // levi izduv (gornji)
  rect(0, 8, 1, 9, core);   // levi izduv (donji)

  // Centralni trup broda i šiljati nos
  rect(2, 5, 16, 7, body);
  rect(5, 5, 14, 5, accent); // gornja svetlija linija trupa
  rect(17, 5, 17, 7, body);
  rect(18, 6, 19, 6, accent); // vrh nosa

  // Prednja energetska zakrilca (canards)
  rect(14, 4, 16, 4, "#352f66");
  rect(14, 8, 16, 8, "#352f66");
  rect(16, 4, 16, 4, accent);
  rect(16, 8, 16, 8, accent);

  // Kokpit i energetsko jezgro
  rect(9, 5, 13, 7, "#141030");
  rect(10, 6, 12, 6, core);
  rect(11, 5, 12, 5, PALETTE.white); // odsjaj stakla

  // Centralni izduvni kanal
  rect(1, 5, 2, 7, "#1f1b42");
  rect(1, 6, 1, 6, core);

  return c;
}

export const PLAYER_SPRITE = () => makeCarSprite(PALETTE.pink, PALETTE.cyan, PALETTE.yellow);
export const AI_SPRITE = () => makeCarSprite(PALETTE.cyan, PALETTE.white, PALETTE.white);
