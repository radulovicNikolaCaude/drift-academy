import type { Controls } from "../shared/types";

/**
 * Tastatura -> komande. Volan se ne prebacuje odmah na -1/1 nego "klizi",
 * da vožnja bude glatka i da AI dobije lepše podatke.
 * Strelice ili WASD, SPACE = ručna (drift).
 */
export class KeyboardInput {
  private keys = new Set<string>();
  private touchKeys = new Set<string>();
  private touchControls: HTMLElement | null = null;
  private steer = 0;
  private onDown = (e: KeyboardEvent) => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(e.key)) e.preventDefault();
    this.keys.add(e.key.toLowerCase());
  };
  private onUp = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase());

  constructor() {
    window.addEventListener("keydown", this.onDown);
    window.addEventListener("keyup", this.onUp);

    const stage = document.querySelector(".stage");
    if (stage) {
      const controls = document.createElement("div");
      controls.className = "touch-controls";
      controls.setAttribute("role", "group");
      controls.setAttribute("aria-label", "Touch driving controls");
      this.touchControls = controls;

      const steering = document.createElement("div");
      steering.className = "touch-control-group touch-steering";
      const actions = document.createElement("div");
      actions.className = "touch-control-group touch-actions";
      const bindings = [
        { key: "arrowleft", label: "LEFT", group: steering },
        { key: "arrowright", label: "RIGHT", group: steering },
        { key: "arrowup", label: "GAS", group: actions },
        { key: "arrowdown", label: "BRAKE", group: actions },
        { key: " ", label: "DRIFT", group: actions },
      ];

      bindings.forEach(({ key, label, group }) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `touch-control touch-${label.toLowerCase()}`;
        button.textContent = label;
        button.setAttribute("aria-label", label);
        button.addEventListener("pointerdown", e => {
          e.preventDefault();
          this.touchKeys.add(key);
          button.setPointerCapture(e.pointerId);
        });
        const release = () => this.touchKeys.delete(key);
        button.addEventListener("pointerup", release);
        button.addEventListener("pointercancel", release);
        button.addEventListener("lostpointercapture", release);
        group.appendChild(button);
      });

      controls.append(steering, actions);
      stage.appendChild(controls);
    }
  }
  dispose() {
    window.removeEventListener("keydown", this.onDown);
    window.removeEventListener("keyup", this.onUp);
    this.touchKeys.clear();
    this.touchControls?.remove();
  }

  private has(...k: string[]) { return k.some(x => this.keys.has(x)); }

  read(dt: number): Controls {
    const target = (this.has("arrowright", "d") || this.touchKeys.has("arrowright") ? 1 : 0)
      - (this.has("arrowleft", "a") || this.touchKeys.has("arrowleft") ? 1 : 0);
    const rate = target === 0 ? 7 : 5; // vraćanje volana je brže
    const d = target - this.steer;
    this.steer += Math.sign(d) * Math.min(Math.abs(d), rate * dt);
    return {
      steer: this.steer,
      throttle: this.has("arrowup", "w") || this.touchKeys.has("arrowup") ? 1 : 0,
      brake: this.has("arrowdown", "s") || this.touchKeys.has("arrowdown") ? 1 : 0,
      handbrake: this.has(" ") || this.touchKeys.has(" ") ? 1 : 0,
    };
  }
}
