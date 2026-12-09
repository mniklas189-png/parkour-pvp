import { BTN } from '@vr/shared';
import { settings } from '../engine/settings';

/**
 * Device-agnostic input. Keyboard/mouse, gamepad and touch all write into the same
 * action state; gameplay only ever reads `buttons`, `move` and consumes look deltas.
 */
export type Device = 'kbm' | 'pad' | 'touch';

export class Input {
  /** Accumulated look delta in radians since last consume. */
  lookX = 0;
  lookY = 0;
  device: Device = 'kbm';
  locked = false;
  private keys = new Set<string>();
  private mouseButtons = 0;
  private crouchToggled = false;
  private adsToggled = false;
  private sprintToggled = false;
  /** Touch & virtual controls write here. */
  touch = { moveX: 0, moveY: 0, buttons: 0, sprint: false, pulse: 0 };
  /** Keys/buttons pressed since the last tick (so sub-tick taps are never lost). */
  private tapped = new Set<string>();
  private mouseTapped = 0;
  pad = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, buttons: 0, connected: false };
  /** UI-level one-shot actions (pause, scoreboard...) */
  onAction: (a: 'pause' | 'scoreboard-down' | 'scoreboard-up' | 'restart' | 'debug') => void = () => {};
  enabled = false;

  constructor(private target: HTMLElement) {
    window.addEventListener('keydown', (e) => this.key(e, true));
    window.addEventListener('keyup', (e) => this.key(e, false));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouseButtons = 0; });
    target.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (!this.locked) { this.lock(); return; }
      this.device = 'kbm';
      this.mouseButtons |= 1 << e.button;
      this.mouseTapped |= 1 << e.button;
      if (e.button === 2 && settings.toggleAds) this.adsToggled = !this.adsToggled;
      e.preventDefault();
    });
    window.addEventListener('mouseup', (e) => { this.mouseButtons &= ~(1 << e.button); });
    target.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === target;
      if (!this.locked) { this.mouseButtons = 0; if (this.enabled) this.onAction('pause'); }
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.device = 'kbm';
      const k = 0.0022 * settings.sensitivity;
      this.lookX -= e.movementX * k;
      this.lookY -= e.movementY * k * (settings.invertY ? -1 : 1);
    });
    window.addEventListener('gamepadconnected', () => { this.pad.connected = true; });
  }

  async lock() {
    if (this.device === 'touch') return;
    try {
      // raw (unaccelerated) mouse input where supported
      await (this.target as any).requestPointerLock(settings.rawInput ? { unadjustedMovement: true } : undefined);
    } catch {
      try { await (this.target as any).requestPointerLock(); } catch { /* ignore */ }
    }
  }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }

  private key(e: KeyboardEvent, down: boolean) {
    const k = settings.keys;
    if (this.enabled && (e.code === 'Tab' || e.code === k.jump || e.code === k.scoreboard)) e.preventDefault();
    if (down && e.repeat) return;
    if (down) { this.keys.add(e.code); this.tapped.add(e.code); this.device = 'kbm'; } else this.keys.delete(e.code);
    if (!this.enabled) return;
    if (e.code === k.scoreboard) this.onAction(down ? 'scoreboard-down' : 'scoreboard-up');
    if (down && e.code === k.crouch && settings.toggleCrouch) this.crouchToggled = !this.crouchToggled;
    if (down && e.code === k.sprint && settings.toggleSprint) this.sprintToggled = !this.sprintToggled;
    if (down && e.code === 'F3') { this.onAction('debug'); e.preventDefault(); }
    if (down && e.code === 'KeyP') this.onAction('pause');
  }

  private pollPad() {
    const pads = navigator.getGamepads?.() ?? [];
    let gp: Gamepad | null = null;
    for (const p of pads) if (p && p.connected) { gp = p; break; }
    const P = this.pad;
    P.connected = !!gp;
    if (!gp) { P.buttons = 0; P.moveX = P.moveY = P.lookX = P.lookY = 0; return; }
    const dz = settings.padDeadzone;
    const axis = (v: number) => (Math.abs(v) < dz ? 0 : Math.sign(v) * ((Math.abs(v) - dz) / (1 - dz)));
    P.moveX = axis(gp.axes[0] ?? 0); P.moveY = -axis(gp.axes[1] ?? 0);
    const lx = axis(gp.axes[2] ?? 0), ly = axis(gp.axes[3] ?? 0);
    // response curve for fine aim
    P.lookX = Math.sign(lx) * lx * lx; P.lookY = Math.sign(ly) * ly * ly;
    const b = (i: number) => !!gp!.buttons[i]?.pressed || (gp!.buttons[i]?.value ?? 0) > 0.4;
    let btn = 0;
    if (b(0)) btn |= BTN.JUMP;
    if (b(1)) btn |= BTN.CROUCH;
    if (b(10)) btn |= BTN.SPRINT;
    if (b(7)) btn |= BTN.FIRE;
    if (b(6)) btn |= BTN.ADS;
    if (b(2)) btn |= BTN.RELOAD;
    if (b(3)) btn |= BTN.SWAP;
    if (b(11)) btn |= BTN.USE;
    const prev = P.buttons;
    P.buttons = btn;
    if (b(9) && !(prev & 0x10000)) this.onAction('pause');
    if (b(9)) P.buttons |= 0x10000;
    if (btn || P.moveX || P.moveY || lx || ly) this.device = this.device === 'touch' ? 'touch' : 'pad';
  }

  /** Called once per frame: integrates gamepad look into the look accumulators. */
  frame(dt: number, adsMul: number) {
    this.pollPad();
    if (this.pad.connected) {
      const speed = 3.6 * settings.padSensitivity * adsMul;
      this.lookX -= this.pad.lookX * speed * dt;
      this.lookY -= this.pad.lookY * speed * dt * 0.75 * (settings.invertY ? -1 : 1);
    }
  }

  consumeLook(): [number, number] {
    const r: [number, number] = [this.lookX, this.lookY];
    this.lookX = 0; this.lookY = 0;
    return r;
  }

  /** Movement vector: [right, forward], each -1..1. */
  move(): [number, number] {
    const k = settings.keys;
    let x = 0, y = 0;
    if (this.keys.has(k.forward)) y += 1;
    if (this.keys.has(k.back)) y -= 1;
    if (this.keys.has(k.right)) x += 1;
    if (this.keys.has(k.left)) x -= 1;
    x += this.pad.moveX + this.touch.moveX;
    y += this.pad.moveY + this.touch.moveY;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return [x, y];
  }

  buttons(): number {
    const k = settings.keys;
    let b = this.pad.buttons & 0xffff;
    b |= this.touch.buttons | this.touch.pulse;
    this.touch.pulse = 0;
    const has = (c: string) => this.keys.has(c) || this.tapped.has(c);
    const mouse = this.mouseButtons | this.mouseTapped;
    this.mouseTapped = 0;
    if (has(k.jump)) b |= BTN.JUMP;
    if (settings.toggleCrouch ? this.crouchToggled : has(k.crouch) || has('KeyC')) b |= BTN.CROUCH;
    if (has(k.reload)) b |= BTN.RELOAD;
    if (has(k.swap)) b |= BTN.SWAP;
    if (has(k.slot1)) b |= BTN.SLOT1;
    if (has(k.slot2)) b |= BTN.SLOT2;
    if (has(k.use)) b |= BTN.USE;
    if (mouse & 1) b |= BTN.FIRE;
    if (settings.toggleAds ? this.adsToggled : mouse & 4) b |= BTN.ADS;
    const sprintKey = settings.toggleSprint ? this.sprintToggled : has(k.sprint);
    const [, fwd] = this.move();
    if (sprintKey || this.touch.sprint || ((settings.autoSprint || this.device !== 'kbm') && fwd > 0.6)) b |= BTN.SPRINT;
    if (settings.toggleSprint && fwd <= 0) this.sprintToggled = false;
    this.tapped.clear();
    return b;
  }

  resetToggles() { this.crouchToggled = false; this.adsToggled = false; this.sprintToggled = false; }
  isKeyDown(code: string) { return this.keys.has(code); }
}
