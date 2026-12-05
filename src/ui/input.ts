import type { Controls } from "../shared/types";

/**
 * Tastatura -> komande. Volan se ne prebacuje odmah na -1/1 nego "klizi",
 * da vožnja bude glatka i da AI dobije lepše podatke.
 * Strelice ili WASD, SPACE = ručna (drift).
 */
export class KeyboardInput {
  private keys = new Set<string>();
  private steer = 0;
  private onDown = (e: KeyboardEvent) => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(e.key)) e.preventDefault();
    this.keys.add(e.key.toLowerCase());
  };
  private onUp = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase());

  constructor() {
    window.addEventListener("keydown", this.onDown);
    window.addEventListener("keyup", this.onUp);
  }
  dispose() {
    window.removeEventListener("keydown", this.onDown);
    window.removeEventListener("keyup", this.onUp);
  }

  private has(...k: string[]) { return k.some(x => this.keys.has(x)); }

  read(dt: number): Controls {
    const target = (this.has("arrowright", "d") ? 1 : 0) - (this.has("arrowleft", "a") ? 1 : 0);
    const rate = target === 0 ? 7 : 5; // vraćanje volana je brže
    const d = target - this.steer;
    this.steer += Math.sign(d) * Math.min(Math.abs(d), rate * dt);
    return {
      steer: this.steer,
      throttle: this.has("arrowup", "w") ? 1 : 0,
      brake: this.has("arrowdown", "s") ? 1 : 0,
      handbrake: this.has(" ") ? 1 : 0,
    };
  }
}
