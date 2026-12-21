import { BTN } from '@vr/shared';
import { Input } from '../input/input';
import { settings, saveSettings } from '../engine/settings';
import { h } from './dom';

/**
 * Mobile / tablet controls: floating move stick (push past the ring to sprint),
 * drag-to-look on the right, configurable action buttons, optional gyro aiming.
 * Every parkour move maps onto JUMP / CROUCH: wall-run & mantle are automatic from momentum.
 */
interface BtnDef { id: string; label: string; btn: number; x: number; y: number; size: number; look?: boolean }

const DEFAULT_LAYOUT: BtnDef[] = [
  { id: 'fire', label: 'FIRE', btn: BTN.FIRE, x: 0.86, y: 0.52, size: 84, look: true },
  { id: 'fire2', label: 'FIRE', btn: BTN.FIRE, x: 0.1, y: 0.42, size: 60, look: false },
  { id: 'jump', label: 'JUMP', btn: BTN.JUMP, x: 0.9, y: 0.8, size: 76 },
  { id: 'crouch', label: 'SLIDE', btn: BTN.CROUCH, x: 0.78, y: 0.86, size: 62 },
  { id: 'ads', label: 'AIM', btn: BTN.ADS, x: 0.75, y: 0.6, size: 58, look: true },
  { id: 'reload', label: 'RLD', btn: BTN.RELOAD, x: 0.64, y: 0.5, size: 48 },
  { id: 'swap', label: 'SWAP', btn: BTN.SWAP, x: 0.68, y: 0.3, size: 48 },
  { id: 'heal', label: 'HEAL', btn: BTN.HEAL, x:.57, y:.68, size:48 },
  { id: 'use', label: 'RESET', btn: BTN.USE, x: 0.67, y: 0.88, size: 48 },
];

export class TouchControls {
  readonly root: HTMLElement;
  private stick: HTMLElement;
  private knob: HTMLElement;
  private stickId = -1;
  private stickOrigin = { x: 0, y: 0 };
  private lookTouches = new Map<number, { x: number; y: number }>();
  private btnEls = new Map<string, HTMLElement>();
  private held = new Map<number, number>(); // touch id -> button bits
  private editing = false;
  private track = false;
  onInventory: () => void = () => {};
  private bag = h('button', { class:'t-bag', onclick:()=>this.onInventory(), 'aria-label':'Inventory' },'BAG');
  onPause: () => void = () => {};
  onBoard: (show: boolean) => void = () => {};
  private board = h('button', {
    onpointerdown: () => this.onBoard(true), onpointerup: () => this.onBoard(false),
    onpointercancel: () => this.onBoard(false), 'aria-label': 'Scoreboard',
  }, 'TAB');
  onChat: () => void = () => {};
  onCamera: () => void = () => {};
  onInspect: () => void = () => {};
  onEmote: () => void = () => {};
  private gyroOn = false;
  private defs: BtnDef[];

  constructor(private input: Input, parent: HTMLElement) {
    this.defs = DEFAULT_LAYOUT.map((d) => ({ ...d, ...(settings.touchLayout[d.id] ?? {}) }));
    this.knob = h('div', { class: 'knob' });
    this.stick = h('div', { class: 't-stick' }, this.knob);
    const zoneL = h('div', { class: 't-zone', style: 'left:0;width:42%' });
    const zoneR = h('div', { class: 't-zone', style: 'right:0;width:58%' });
    const top = h('div', { class: 't-top' }, this.bag,
      h('button', { onclick: () => this.onPause(), 'aria-label': 'Pause' }, 'II'),
      this.board,
      h('button', { onclick: () => this.onCamera(), 'aria-label': 'Switch camera' }, 'CAM'),
      h('button', { onclick: () => this.onInspect(), 'aria-label': 'Inspect' }, 'VIEW'),
      h('button', { onclick: () => this.onEmote(), 'aria-label': 'Emotes' }, 'EMO'),
      h('button', { onclick: () => this.onChat(), 'aria-label': 'Chat' }, 'CHAT'));
    this.root = h('div', { class: 'touch hidden' }, zoneL, zoneR, this.stick, top);
    for (const d of this.defs) {
      const el = h('div', { class: `t-btn ${d.id === 'fire' || d.id === 'fire2' ? 'fire' : ''}`, role: 'button', 'aria-label': d.label.toLowerCase() }, d.label);
      this.btnEls.set(d.id, el);
      this.root.appendChild(el);
      el.addEventListener('touchstart', (e) => this.btnStart(e, d), { passive: false });
      el.addEventListener('touchmove', (e) => this.btnMove(e, d), { passive: false });
      el.addEventListener('touchend', (e) => this.btnEnd(e, d), { passive: false });
      el.addEventListener('touchcancel', (e) => this.btnEnd(e, d), { passive: false });
    }
    this.layout();
    window.addEventListener('resize', () => this.layout());
    zoneL.addEventListener('touchstart', (e) => this.stickStart(e), { passive: false });
    zoneR.addEventListener('touchstart', (e) => this.lookStart(e), { passive: false });
    const move = (e: TouchEvent) => this.onMove(e);
    const end = (e: TouchEvent) => this.onEnd(e);
    window.addEventListener('touchmove', move, { passive: false });
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', end);
    parent.appendChild(this.root);
  }

  show(v: boolean) {
    this.root.classList.toggle('hidden', !v);
    if (v) { this.input.device = 'touch'; this.applyGyro(); }
    else this.reset();
  }

  applyStyle() {
    this.defs = DEFAULT_LAYOUT.map((d) => ({ ...d, ...(settings.touchLayout[d.id] ?? {}) }));
    this.layout();
    this.applyGyro();
  }

  setModeButtons(mode: string, track = false, race = false) {
    this.track = track;
    this.bag.hidden = mode !== 'royale';
    const action = this.btnEls.get('use')!;
    action.style.display = mode === 'range' || (mode === 'trial' && !race) || mode === 'royale' ? '' : 'none';
    action.textContent = mode === 'range' ? 'GUIDE' : mode === 'royale' ? 'OPEN' : 'RESET';
    action.setAttribute('aria-label',action.textContent.toLowerCase());
    const heal = this.btnEls.get('heal')!;
    heal.style.display = mode === 'royale' || mode === 'trial' ? '' : 'none';
    heal.textContent = mode === 'trial' ? 'GATE' : 'HEAL';
    heal.setAttribute('aria-label', heal.textContent.toLowerCase());
    this.root.classList.toggle('racing', mode === 'trial');
    this.board.textContent = mode === 'trial' ? 'SPLITS' : 'TAB';
    this.board.setAttribute('aria-label', mode === 'trial' ? 'Splits' : 'Scoreboard');
    for (const id of ['fire','fire2','reload','swap','ads']) this.btnEls.get(id)!.style.display = track ? 'none' : '';
    this.layout();
  }

  private layout() {
    const W = window.innerWidth, H = window.innerHeight;
    for (const d of this.defs) {
      const el = this.btnEls.get(d.id)!;
      const s = d.size * settings.touchScale * Math.min(1.2, Math.max(0.75, Math.min(W, H) / 420));
      el.style.width = el.style.height = `${s}px`;
      el.style.margin = `${-s / 2}px 0 0 ${-s / 2}px`;
      // Use the empty hotbar space on speed courses. Never move a player's custom controls.
      const shortcut = this.track && !settings.touchLayout[d.id] && (d.id === 'heal' || d.id === 'use');
      const offset = (d.id === 'heal' ? -1 : 1) * (s / 2 + 9);
      el.style.left = (shortcut ? W / 2 + offset : d.x * W) + 'px';
      el.style.top = (shortcut ? H * .88 : d.y * H) + 'px';
      el.style.opacity = String(settings.touchOpacity + 0.25);
    }
    this.stick.style.opacity = '';
  }

  /** Drops aim (opening the emote wheel): the finger has to press AIM again. */
  clearAim() { for (const [id, b] of this.held) if (b & BTN.ADS) this.held.set(id, b & ~BTN.ADS); this.updateButtons(); }

  private reset() {
    this.stickId = -1; this.lookTouches.clear(); this.held.clear();
    this.input.touch.moveX = 0; this.input.touch.moveY = 0; this.input.touch.buttons = 0; this.input.touch.sprint = false;
    this.stick.classList.remove('on');
    for (const el of this.btnEls.values()) el.classList.remove('on');
  }

  private updateButtons() {
    let b = 0;
    for (const v of this.held.values()) b |= v;
    this.input.touch.buttons = b;
    for (const d of this.defs) this.btnEls.get(d.id)!.classList.toggle('on', ((b & d.btn) !== 0 && (d.id !== 'fire2' || [...this.held.values()].some((x) => x & d.btn))));
  }

  private stickStart(e: TouchEvent) {
    e.preventDefault();
    this.input.device = 'touch';
    const t = e.changedTouches[0];
    if (this.stickId !== -1) return;
    this.stickId = t.identifier;
    this.stickOrigin = { x: t.clientX, y: t.clientY };
    this.stick.style.left = `${t.clientX - 64}px`; this.stick.style.top = `${t.clientY - 64}px`;
    this.stick.classList.add('on');
  }

  private lookStart(e: TouchEvent) {
    e.preventDefault();
    this.input.device = 'touch';
    for (const t of Array.from(e.changedTouches)) this.lookTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
  }

  private btnStart(e: TouchEvent, d: BtnDef) {
    e.preventDefault(); e.stopPropagation();
    this.input.device = 'touch';
    if (this.editing) return;
    for (const t of Array.from(e.changedTouches)) {
      // AIM is held like every other button: aim while the finger is down (and drag it to look)
      this.held.set(t.identifier, d.btn);
      if (d.id !== 'ads') this.input.touch.pulse |= d.btn;
      if (d.look) this.lookTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
    }
    this.updateButtons();
  }
  private btnMove(e: TouchEvent, d: BtnDef) { e.preventDefault(); void d; }
  private btnEnd(e: TouchEvent, d: BtnDef) {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) { this.held.delete(t.identifier); this.lookTouches.delete(t.identifier); }
    this.updateButtons();
    void d;
  }

  private onMove(e: TouchEvent) {
    if (this.root.classList.contains('hidden')) return;
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.stickId) {
        e.preventDefault();
        const R = 56;
        let dx = t.clientX - this.stickOrigin.x, dy = t.clientY - this.stickOrigin.y;
        const d = Math.hypot(dx, dy);
        const sprint = d > R * 1.35 && dy < -Math.abs(dx) * 0.6;
        if (d > R) { dx = (dx / d) * R; dy = (dy / d) * R; }
        this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
        this.input.touch.moveX = dx / R; this.input.touch.moveY = -dy / R;
        this.input.touch.sprint = sprint;
        this.stick.classList.toggle('sprint', sprint);
      }
      const lt = this.lookTouches.get(t.identifier);
      if (lt) {
        e.preventDefault();
        const dx = t.clientX - lt.x, dy = t.clientY - lt.y;
        lt.x = t.clientX; lt.y = t.clientY;
        // mild acceleration curve for fast flicks
        const sp = Math.hypot(dx, dy);
        const accel = 1 + Math.min(1.2, sp / 40) * 0.6;
        const k = 0.0042 * settings.touchSensitivity * accel;
        this.input.lookX -= dx * k;
        this.input.lookY -= dy * k * (settings.invertY ? -1 : 1);
      }
    }
  }

  private onEnd(e: TouchEvent) {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.stickId) {
        this.stickId = -1;
        this.input.touch.moveX = 0; this.input.touch.moveY = 0; this.input.touch.sprint = false;
        this.knob.style.transform = ''; this.stick.classList.remove('on', 'sprint');
      }
      this.lookTouches.delete(t.identifier);
      if (this.held.delete(t.identifier)) this.updateButtons();
    }
  }

  // ----- gyro -----
  private gyroHandler = (e: DeviceMotionEvent) => {
    const r = e.rotationRate;
    if (!r || this.root.classList.contains('hidden')) return;
    const angle = (screen.orientation?.angle ?? (window as any).orientation ?? 90) as number;
    const sgn = angle === 270 || angle === -90 ? -1 : 1;
    const k = (Math.PI / 180) * (e.interval > 1 ? e.interval / 1000 : e.interval || 1 / 60) * settings.gyroSensitivity;
    // landscape: device X axis (beta) maps to yaw, device Y axis (gamma) maps to pitch
    this.input.lookX += (r.beta ?? 0) * k * sgn;
    this.input.lookY += (r.gamma ?? 0) * k * -sgn;
  };

  async applyGyro() {
    if (settings.gyro && !this.gyroOn) {
      const DME = (window as any).DeviceMotionEvent;
      if (DME && typeof DME.requestPermission === 'function') {
        try { if ((await DME.requestPermission()) !== 'granted') return; } catch { return; }
      }
      window.addEventListener('devicemotion', this.gyroHandler);
      this.gyroOn = true;
    } else if (!settings.gyro && this.gyroOn) {
      window.removeEventListener('devicemotion', this.gyroHandler);
      this.gyroOn = false;
    }
  }

  // ----- layout editor -----
  startEditing(onDone: () => void) {
    this.editing = true;
    this.root.classList.remove('hidden');
    const bar = h('div', { class: 'ui', style: 'z-index:30;pointer-events:none' },
      h('div', { style: 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:flex;gap:10px;pointer-events:auto;flex-direction:column;align-items:center;background:rgba(11,13,16,.85);padding:14px 18px;border:1px solid var(--line2)' },
        h('div', { style: 'font-size:18px;font-weight:700;letter-spacing:.1em' }, 'DRAG BUTTONS TO MOVE'),
        h('div', { class: 'row' },
          h('button', { class: 'btn small', onclick: () => { settings.touchLayout = {}; saveSettings(); this.applyStyle(); } }, 'Reset'),
          h('button', { class: 'btn small accent', onclick: () => { done(); } }, 'Done'))));
    document.body.appendChild(bar);
    const drags = new Map<number, BtnDef>();
    const ms = (e: TouchEvent | MouseEvent, d: BtnDef) => {
      e.preventDefault();
      const id = 'changedTouches' in e ? e.changedTouches[0].identifier : -1;
      drags.set(id, d);
    };
    const mm = (e: TouchEvent | MouseEvent) => {
      const pts = 'changedTouches' in e ? Array.from(e.changedTouches).map((t) => ({ id: t.identifier, x: t.clientX, y: t.clientY })) : [{ id: -1, x: e.clientX, y: e.clientY }];
      for (const p of pts) {
        const d = drags.get(p.id);
        if (!d) continue;
        d.x = Math.max(0.03, Math.min(0.97, p.x / window.innerWidth)); d.y = Math.max(0.05, Math.min(0.95, p.y / window.innerHeight));
        settings.touchLayout[d.id] = { x: d.x, y: d.y, size: d.size };
        this.layout();
      }
    };
    const mu = (e: TouchEvent | MouseEvent) => {
      if ('changedTouches' in e) for (const t of Array.from(e.changedTouches)) drags.delete(t.identifier); else drags.delete(-1);
    };
    const handlers: [HTMLElement, any][] = [];
    for (const d of this.defs) {
      const el = this.btnEls.get(d.id)!;
      el.classList.add('editing');
      const f1 = (e: any) => ms(e, d);
      el.addEventListener('touchstart', f1, { passive: false }); el.addEventListener('mousedown', f1);
      handlers.push([el, f1]);
    }
    window.addEventListener('touchmove', mm, { passive: false }); window.addEventListener('mousemove', mm);
    window.addEventListener('touchend', mu); window.addEventListener('mouseup', mu);
    const done = () => {
      this.editing = false;
      saveSettings();
      for (const [el, f] of handlers) { el.removeEventListener('touchstart', f); el.removeEventListener('mousedown', f); el.classList.remove('editing'); }
      window.removeEventListener('touchmove', mm); window.removeEventListener('mousemove', mm);
      window.removeEventListener('touchend', mu); window.removeEventListener('mouseup', mu);
      bar.remove();
      this.root.classList.add('hidden');
      onDone();
    };
  }
}
