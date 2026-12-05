import type { CarState, Controls } from "../shared/types";

/**
 * Tastatura i touch kontrole -> komande. Volan se ne prebacuje odmah na -1/1 nego "klizi",
 * da vožnja bude glatka i da AI dobije lepše podatke.
 * Strelice/WASD upravljaju autom, džojstik bira smer kretanja, SPACE ili DRIFT = ručna kočnica.
 */
export class KeyboardInput {
  private keys = new Set<string>();
  private steer = 0;
  private controls: HTMLDivElement | null = null;
  private joystick: HTMLDivElement | null = null;
  private stick: HTMLDivElement | null = null;
  private driftButton: HTMLButtonElement | null = null;
  private joystickPointer: number | null = null;
  private handbrakePointers = new Set<number>();
  private touchX = 0;
  private touchY = 0;
  private touchMagnitude = 0;
  private touchReverse = false;
  private onDown = (e: KeyboardEvent) => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(e.key)) e.preventDefault();
    this.keys.add(e.key.toLowerCase());
  };
  private onUp = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase());
  private onJoystickDown = (e: PointerEvent) => {
    if (!this.joystick || this.joystickPointer !== null) return;
    e.preventDefault();
    this.joystickPointer = e.pointerId;
    this.joystick.setPointerCapture(e.pointerId);
    this.updateJoystick(e);
  };
  private onJoystickMove = (e: PointerEvent) => {
    if (e.pointerId === this.joystickPointer) this.updateJoystick(e);
  };
  private onJoystickUp = (e: PointerEvent) => {
    if (e.pointerId === this.joystickPointer) this.resetJoystick();
  };
  private onDriftDown = (e: PointerEvent) => {
    e.preventDefault();
    this.handbrakePointers.add(e.pointerId);
    this.driftButton?.classList.add("pressed");
    this.driftButton?.setAttribute("aria-pressed", "true");
    this.driftButton?.setPointerCapture(e.pointerId);
  };
  private onDriftUp = (e: PointerEvent) => {
    this.handbrakePointers.delete(e.pointerId);
    if (this.handbrakePointers.size === 0) {
      this.driftButton?.classList.remove("pressed");
      this.driftButton?.setAttribute("aria-pressed", "false");
    }
  };

  constructor() {
    window.addEventListener("keydown", this.onDown);
    window.addEventListener("keyup", this.onUp);
    const stage = document.querySelector<HTMLElement>(".stage");
    if (stage) {
      const controls = document.createElement("div");
      controls.className = "touch-controls";

      const joystick = document.createElement("div");
      joystick.className = "touch-joystick";
      joystick.setAttribute("role", "group");
      joystick.setAttribute("aria-label", "HOLD THE STICK IN A DIRECTION TO DRIVE THAT WAY");
      const stick = document.createElement("div");
      stick.className = "touch-stick";
      joystick.append(stick);

      const driftButton = document.createElement("button");
      driftButton.type = "button";
      driftButton.className = "touch-drift";
      driftButton.textContent = "DRIFT";
      driftButton.setAttribute("aria-label", "DRIFT HANDBRAKE");
      driftButton.setAttribute("aria-pressed", "false");

      const hint = document.createElement("span");
      hint.className = "touch-hint";
      hint.textContent = "HOLD STICK = DRIVE THAT WAY";

      controls.append(joystick, driftButton, hint);
      stage.append(controls);
      this.controls = controls;
      this.joystick = joystick;
      this.stick = stick;
      this.driftButton = driftButton;

      joystick.addEventListener("pointerdown", this.onJoystickDown);
      joystick.addEventListener("pointermove", this.onJoystickMove);
      joystick.addEventListener("pointerup", this.onJoystickUp);
      joystick.addEventListener("pointercancel", this.onJoystickUp);
      joystick.addEventListener("lostpointercapture", this.onJoystickUp);
      driftButton.addEventListener("pointerdown", this.onDriftDown);
      driftButton.addEventListener("pointerup", this.onDriftUp);
      driftButton.addEventListener("pointercancel", this.onDriftUp);
      driftButton.addEventListener("lostpointercapture", this.onDriftUp);
    }
  }
  dispose() {
    window.removeEventListener("keydown", this.onDown);
    window.removeEventListener("keyup", this.onUp);
    this.controls?.remove();
  }

  private has(...k: string[]) { return k.some(x => this.keys.has(x)); }

  private updateJoystick(e: PointerEvent) {
    if (!this.joystick || !this.stick) return;
    const rect = this.joystick.getBoundingClientRect();
    const max = Math.max(1, (Math.min(rect.width, rect.height) - this.stick.offsetWidth) / 2);
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    const distance = Math.hypot(dx, dy);
    const scale = distance > max ? max / distance : 1;
    this.touchX = dx * scale / max;
    this.touchY = dy * scale / max;
    this.touchMagnitude = Math.min(1, distance / max);
    this.stick.style.left = `calc(50% + ${dx * scale}px)`;
    this.stick.style.top = `calc(50% + ${dy * scale}px)`;
  }

  private resetJoystick() {
    this.joystickPointer = null;
    this.touchX = 0;
    this.touchY = 0;
    this.touchMagnitude = 0;
    this.touchReverse = false;
    if (this.stick) {
      this.stick.style.left = "50%";
      this.stick.style.top = "50%";
    }
  }

  read(dt: number, car: CarState): Controls {
    const keyboardSteer = (this.has("arrowright", "d") ? 1 : 0) - (this.has("arrowleft", "a") ? 1 : 0);
    let touchSteer = 0, touchThrottle = 0, touchBrake = 0;
    if (this.touchMagnitude > 0.08) {
      const targetAngle = Math.atan2(this.touchY, this.touchX);
      const headingError = Math.atan2(Math.sin(targetAngle - car.heading), Math.cos(targetAngle - car.heading));
      const halfTurn = Math.PI / 2;
      if (this.touchReverse ? Math.abs(headingError) < halfTurn - 0.08 : Math.abs(headingError) > halfTurn + 0.08) {
        this.touchReverse = !this.touchReverse;
      }

      const direction = this.touchReverse ? -1 : 1;
      const movementAngle = car.heading + (this.touchReverse ? Math.PI : 0);
      const movementError = Math.atan2(Math.sin(targetAngle - movementAngle), Math.cos(targetAngle - movementAngle));
      touchSteer = Math.max(-1, Math.min(1, movementError / halfTurn)) * direction;
      if (this.touchReverse) touchBrake = this.touchMagnitude;
      else touchThrottle = this.touchMagnitude;
    }
    const target = Math.max(-1, Math.min(1, keyboardSteer + touchSteer));
    const rate = target === 0 ? 7 : 5; // vraćanje volana je brže
    const d = target - this.steer;
    this.steer += Math.sign(d) * Math.min(Math.abs(d), rate * dt);
    return {
      steer: this.steer,
      throttle: Math.max(touchThrottle, this.has("arrowup", "w") ? 1 : 0),
      brake: Math.max(touchBrake, this.has("arrowdown", "s") ? 1 : 0),
      handbrake: this.handbrakePointers.size > 0 || this.has(" ") ? 1 : 0,
    };
  }
}
