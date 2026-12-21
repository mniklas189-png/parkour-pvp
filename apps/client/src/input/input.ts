import { BTN } from '@vr/shared';
import { settings } from '../engine/settings';

/**
 * Device-agnostic input. Keyboard/mouse, gamepad and touch all write into the same
 * action state; gameplay only ever reads `buttons`, `move` and consumes look deltas.
 *
 * Pointer-locked mousemove supplies relative movement, including unadjusted movement
 * when the browser grants the raw-input lock request.
 */
export type Device = 'kbm' | 'pad' | 'touch';
type UiAction = 'inventory' | 'pause' | 'scoreboard-down' | 'scoreboard-up' | 'restart' | 'debug' | 'camera' | 'inspect' | 'locked' | 'lock-failed' | 'emote-down' | 'emote-up' | 'chat';

/** Key codes that, combined with Ctrl/Meta/Alt, trigger protected browser shortcuts. */
export const RISKY_KEYS = new Set(['ControlLeft', 'ControlRight', 'MetaLeft', 'MetaRight', 'AltLeft', 'AltRight', 'OSLeft', 'OSRight']);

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
  pad = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, buttons: 0, connected: false, active: false };
  private padIndex = -1;
  private ignoredPad = 0;
  /** UI-level one-shot actions (pause, scoreboard...) */
  onAction: (a: UiAction) => void = () => {};
  onWheelMove?: (dx: number, dy: number) => boolean;
  onWheelClick?: (button: number) => boolean;
  onScroll?: (delta: number) => void;
  private wheelPixels = 0;
  private scrollAt = 0;
  enabled = false;
  private lockedAt = 0;
  private wantLock = false;
  /** Telemetry for the debug overlay / tests. */
  stats = { dropped: 0, events: 0, zero: 0, sumAbs: 0, minAbs: Infinity };
  /**
   * 'raw'  = browser delivers unaccelerated device counts (pointer lock with unadjustedMovement).
   * 'os'   = browser applies the OS pointer speed/acceleration. With a reduced OS pointer speed each
   *          mouse count becomes < 1 pixel, and browsers report movement as whole pixels per event,
   *          so very slow movements can round to zero and be lost before the game ever sees them.
   */
  mouseMode: 'raw' | 'os' | 'unknown' = 'unknown';

  constructor(private target: HTMLElement) {
    window.addEventListener('keydown', (e) => this.key(e, true));
    window.addEventListener('keyup', (e) => this.key(e, false));
    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.releaseAll(); });
    target.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (this.onWheelClick?.(e.button)) { e.preventDefault(); return; }
      if (!this.locked) { this.lock(); e.preventDefault(); return; }
      this.device = 'kbm';
      this.mouseButtons |= 1 << e.button;
      this.mouseTapped |= 1 << e.button;
      if (e.button === 2 && settings.toggleAds) this.adsToggled = !this.adsToggled;
      e.preventDefault();
    });
    window.addEventListener('wheel', (e) => {
      if (!this.enabled || e.ctrlKey || !e.deltaY) return;
      e.preventDefault();
      if (e.timeStamp - this.scrollAt > 150 || e.deltaY * this.wheelPixels < 0) this.wheelPixels = 0;
      this.scrollAt = e.timeStamp;
      this.wheelPixels += e.deltaMode === 0 ? e.deltaY : e.deltaY * 40;
      if (Math.abs(this.wheelPixels) < 32) return;
      this.device = 'kbm';
      this.onScroll?.(Math.sign(this.wheelPixels));
      this.wheelPixels = 0;
    }, { passive: false });
    window.addEventListener('mouseup', (e) => { this.mouseButtons &= ~(1 << e.button); });
    target.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === target;
      if (this.locked && !was) { this.lockedAt = performance.now(); this.lookX = this.lookY = 0; this.wantLock = false; this.onAction('locked'); }
      if (!this.locked && was) { this.releaseAll(); if (this.enabled) this.onAction('pause'); }
    });
    document.addEventListener('pointerlockerror', () => { if (this.wantLock) this.onAction('lock-failed'); this.wantLock = false; });
    document.addEventListener('mousemove', (e) => this.mouseDelta(e.movementX, e.movementY));
    window.addEventListener('gamepadconnected', () => { this.pad.connected = true; });
    window.addEventListener('gamepaddisconnected', () => { this.pad.connected = false; this.pad.active = false; this.padIndex = -1; if (this.device === 'pad') this.device = 'kbm'; });
  }

  private mouseDelta(dx: number, dy: number) {
    if (!this.locked) return;
    this.stats.events++;
    const a = Math.abs(dx) + Math.abs(dy);
    if (a === 0) this.stats.zero++;
    else { this.stats.sumAbs += a; if (a < this.stats.minAbs) this.stats.minAbs = a; }
    // Lock acquisition can report a cursor warp. Keep small movements responsive
    // immediately and preserve the direction of large batched movements during play.
    const magnitude = Math.max(Math.abs(dx), Math.abs(dy));
    const maxDelta = 180;
    if (magnitude > maxDelta && performance.now() - this.lockedAt < 60) {
      this.stats.dropped++;
      return;
    }
    const scale = magnitude > maxDelta ? maxDelta / magnitude : 1;
    this.device = 'kbm';
    if (this.onWheelMove?.(dx, dy)) return;
    const k = 0.0022 * settings.sensitivity * scale;
    this.lookX -= dx * k;
    this.lookY -= dy * k * (settings.invertY ? -1 : 1);
  }

  /** Request pointer lock (raw input when enabled & supported, with a reliable fallback). */
  async lock(): Promise<boolean> {
    if (this.device === 'touch' || this.locked) return this.locked;
    this.wantLock = true;
    const el = this.target as any;
    // Firefox ignores the unadjustedMovement option (no raw input support) without throwing.
    const firefox = /firefox/i.test(navigator.userAgent);
    try {
      const p = el.requestPointerLock(settings.rawInput ? { unadjustedMovement: true } : undefined);
      if (p && typeof p.then === 'function') await p;
      this.mouseMode = settings.rawInput && !firefox && p && typeof p.then === 'function' ? 'raw' : 'os';
    } catch (err: any) {
      // NotSupportedError => raw input unavailable on this platform: retry without it.
      if (err?.name === 'NotSupportedError') {
        this.mouseMode = 'os';
        try { const p = el.requestPointerLock(); if (p?.then) await p; } catch { this.wantLock = false; this.onAction('lock-failed'); return false; }
      } else { this.wantLock = false; this.onAction('lock-failed'); return false; }
    }
    return true;
  }
  unlock() { this.wantLock = false; if (document.pointerLockElement) document.exitPointerLock(); }

  /** Drop every held key, button, toggle and pending look delta. */
  releaseAll() {
    this.keys.clear(); this.tapped.clear(); this.wheelPixels = 0;
    this.mouseButtons = 0; this.mouseTapped = 0;
    this.touch.buttons = 0; this.touch.pulse = 0; this.touch.moveX = 0; this.touch.moveY = 0; this.touch.sprint = false;
    this.lookX = 0; this.lookY = 0;
    this.resetToggles();
  }

  private key(e: KeyboardEvent, down: boolean) {
    const k = settings.keys;
    if (this.enabled) {
      // stop the browser acting on game keys (scrolling, quick-find, focus changes, history nav)
      const bound = Object.values(k).includes(e.code);
      if (bound || e.code === 'Tab' || e.code === 'Space' || e.code === 'Quote' || e.code === 'Slash' || e.code === 'Backspace' || e.code === 'F3') e.preventDefault();
    }
    if (down && e.repeat) return;
    if (down) { this.keys.add(e.code); this.tapped.add(e.code); this.device = 'kbm'; } else this.keys.delete(e.code);
    if (!this.enabled) return;
    if (e.code === k.scoreboard) this.onAction(down ? 'scoreboard-down' : 'scoreboard-up');
    if (down && e.code === k.crouch && settings.toggleCrouch) this.crouchToggled = !this.crouchToggled;
    if (down && e.code === k.sprint && settings.toggleSprint) this.sprintToggled = !this.sprintToggled;
    if (down && e.code === k.inventory) this.onAction('inventory');
    if (down && e.code === k.camera) this.onAction('camera');
    if (down && e.code === k.inspect) this.onAction('inspect');
    if (e.code === k.emote) this.onAction(down ? 'emote-down' : 'emote-up');
    if (down && e.code === k.chat) { e.preventDefault(); this.onAction('chat'); }
    if (down && e.code === 'F3') this.onAction('debug');
    if (down && e.code === 'KeyP') this.onAction('pause');
  }

  /** Menu confirm, back and down overlap jump, slide and gate recovery. */
  releaseMenuButtons() { this.ignoredPad = BTN.JUMP | BTN.CROUCH | BTN.HEAL; }

  private pollPad() {
    const pads = navigator.getGamepads?.() ?? [];
    let gp: Gamepad | null = null;
    // keep using the pad that was last actively used; otherwise the first "standard" mapping pad
    if (this.padIndex >= 0) gp = pads[this.padIndex] ?? null;
    if (!gp) for (const p of pads) if (p && p.connected && p.mapping === 'standard') { gp = p; break; }
    const P = this.pad;
    P.connected = !!gp;
    if (!gp) { this.ignoredPad = P.buttons = 0; P.moveX = P.moveY = P.lookX = P.lookY = 0; P.active = false; return; }
    const dz = settings.padDeadzone;
    // radial deadzone (prevents drift on one axis leaking through)
    const stick = (x: number, y: number): [number, number] => {
      const m = Math.hypot(x, y);
      if (m < dz) return [0, 0];
      const s = Math.min(1, (m - dz) / (1 - dz)) / m;
      return [x * s, y * s];
    };
    const [mx, my] = stick(gp.axes[0] ?? 0, gp.axes[1] ?? 0);
    const [lx, ly] = stick(gp.axes[2] ?? 0, gp.axes[3] ?? 0);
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
    if (b(13)) btn |= BTN.HEAL;
    this.ignoredPad &= btn;
    btn &= ~this.ignoredPad;
    // The pad only takes over after deliberate input: a button, or a stick pushed well past the deadzone.
    const deliberate = b(14) || b(4) || b(15) || b(12) || b(8) || b(9) || btn !== 0 || Math.hypot(mx, my) > 0.45 || Math.hypot(lx, ly) > 0.45;
    if (deliberate && !P.active) { P.active = true; this.padIndex = gp.index; }
    if (deliberate && this.device !== 'touch') this.device = 'pad';
    if (!P.active) { P.buttons = 0; P.moveX = P.moveY = P.lookX = P.lookY = 0; return; }
    P.moveX = mx; P.moveY = -my;
    // response curve for fine aim
    const lm = Math.hypot(lx, ly);
    const curve = lm > 0 ? (lm * lm) / lm : 0;
    P.lookX = lx * curve; P.lookY = ly * curve;
    const prev = P.buttons;
    P.buttons = btn;
    if (b(9) && !(prev & 0x10000)) this.onAction('pause');
    if (b(9)) P.buttons |= 0x10000;
    if (b(8) && !(prev & 0x20000)) this.onAction('scoreboard-down');
    if (!b(8) && prev & 0x20000) this.onAction('scoreboard-up');
    if (b(8)) P.buttons |= 0x20000;
    if (b(14) && !(prev & 0x100000)) this.onAction('inventory');
    if (b(14)) P.buttons |= 0x100000;
    if (b(4) && !(prev & 0x200000)) this.onAction('camera');
    if (b(4)) P.buttons |= 0x200000;
    if (b(15) && !(prev & 0x80000)) this.onAction('inspect');
    if (b(15)) P.buttons |= 0x80000;
    // D-pad up: hold for the emote wheel (right stick picks)
    if (b(12) && !(prev & 0x40000)) this.onAction('emote-down');
    if (!b(12) && prev & 0x40000) this.onAction('emote-up');
    if (b(12)) P.buttons |= 0x40000;
  }

  /** Called once per frame: integrates gamepad look into the look accumulators. */
  frame(dt: number) {
    this.pollPad();
    if (this.pad.active && this.device === 'pad') {
      const speed = 3.6 * settings.padSensitivity;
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
    if (settings.toggleCrouch ? this.crouchToggled : has(k.crouch)) b |= BTN.CROUCH;
    if (has(k.reload)) b |= BTN.RELOAD;
    if (has(k.swap)) b |= BTN.SWAP;
    if (has(k.slot1)) b |= BTN.SLOT1;
    if (has(k.slot2)) b |= BTN.SLOT2;
    if (has(k.slot3)) b |= BTN.MELEE;
    if (has(k.use)) b |= BTN.USE;
    if (has(k.heal)) b |= BTN.HEAL;
    if (mouse & 1) b |= BTN.FIRE;
    if (settings.toggleAds ? this.adsToggled : mouse & 4) b |= BTN.ADS;
    const sprintKey = settings.toggleSprint ? this.sprintToggled : has(k.sprint);
    const [, fwd] = this.move();
    if (sprintKey || this.touch.sprint || (settings.autoSprint && fwd > 0.6)) b |= BTN.SPRINT;
    if (settings.toggleSprint && fwd <= 0) this.sprintToggled = false;
    this.tapped.clear();
    return b;
  }

  resetToggles() { this.crouchToggled = false; this.adsToggled = false; this.sprintToggled = false; }
  isKeyDown(code: string) { return this.keys.has(code); }
}
