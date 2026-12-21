/**
 * Spatial focus navigation for menus with a controller (and arrow keys):
 * D-pad / left stick moves focus to the nearest control in that direction,
 * A activates, B goes back, LB/RB cycle tabs.
 */
export class MenuNavigator {
  private prev = 0;
  private ignored = 0;
  private repeatT = 0;
  enabled = true;
  onBack: () => void = () => {};
  onPadInput: () => void = () => {};

  constructor(private root: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (!this.enabled || !this.root.firstChild) return;
      const map: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
      const d = map[e.code];
      if (!d) return;
      const t = e.target as HTMLElement;
      if (t?.tagName === 'INPUT' && (t as HTMLInputElement).type === 'range' && d[1] === 0) return; // let sliders work
      if (t?.tagName === 'INPUT' && ['text', 'password'].includes((t as HTMLInputElement).type)) return;
      e.preventDefault();
      this.move(d[0], d[1]);
    });
  }

  private focusables(): HTMLElement[] {
    // An open crate sits on top of the shop: only its controls can take focus.
    const scope = this.root.querySelector<HTMLElement>('.crate-overlay') ?? this.root;
    return Array.from(scope.querySelectorAll<HTMLElement>('button, input, [data-nav]')).filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && !(el as HTMLButtonElement).disabled;
    });
  }

  private current(): HTMLElement | null {
    const a = document.activeElement as HTMLElement | null;
    return a && this.root.contains(a) ? a : null;
  }

  focus(el: HTMLElement) {
    this.root.querySelectorAll('.gp-focus').forEach((x) => x.classList.remove('gp-focus'));
    el.classList.add('gp-focus');
    el.focus({ preventScroll: false });
    el.scrollIntoView({ block: 'nearest' });
  }

  move(dx: number, dy: number) {
    const els = this.focusables();
    if (!els.length) return;
    const cur = this.current();
    if (!cur) { this.focus(els[0]); return; }
    const a = cur.getBoundingClientRect();
    const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best: HTMLElement | null = null, bestScore = Infinity;
    for (const el of els) {
      if (el === cur) continue;
      const b = el.getBoundingClientRect();
      const bx = b.left + b.width / 2, by = b.top + b.height / 2;
      const ddx = bx - ax, ddy = by - ay;
      const along = ddx * dx + ddy * dy;
      if (along <= 4) continue;
      const across = Math.abs(ddx * dy) + Math.abs(ddy * dx);
      const score = along + across * 2.5;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    if (best) this.focus(best);
  }

  /** A jump or slide held across the finish line must not activate a menu button. */
  ignoreHeld() { this.ignored = 0xff; this.prev = 0; }

  /** Poll from the frame loop while menus are open. */
  poll(dt: number) {
    if (!this.enabled || !this.root.firstChild) return;
    const pads = navigator.getGamepads?.() ?? [];
    let gp: Gamepad | null = null;
    for (const p of pads) if (p?.connected && p.mapping === 'standard') { gp = p; break; }
    if (!gp) { this.ignored = this.prev = 0; return; }
    const b = (i: number) => !!gp!.buttons[i]?.pressed;
    let bits = 0;
    const ax = gp.axes[0] ?? 0, ay = gp.axes[1] ?? 0;
    if (b(12) || ay < -0.6) bits |= 1;
    if (b(13) || ay > 0.6) bits |= 2;
    if (b(14) || ax < -0.6) bits |= 4;
    if (b(15) || ax > 0.6) bits |= 8;
    if (b(0)) bits |= 16;
    if (b(1)) bits |= 32;
    if (b(4)) bits |= 64;
    if (b(5)) bits |= 128;
    this.ignored &= bits;
    bits &= ~this.ignored;
    const pressed = bits & ~this.prev;
    if (pressed) this.onPadInput();
    const held = bits & 15;
    this.repeatT -= dt;
    const dir = pressed & 15 ? pressed & 15 : held && this.repeatT <= 0 ? held : 0;
    if (dir) {
      this.repeatT = pressed & 15 ? 0.38 : 0.12;
      if (dir & 1) this.move(0, -1); else if (dir & 2) this.move(0, 1); else if (dir & 4) this.move(-1, 0); else if (dir & 8) this.move(1, 0);
    }
    if (pressed & 16) { const c = this.current(); if (c) c.click(); else this.move(0, 1); }
    if (pressed & 32) this.onBack();
    if (pressed & (64 | 128)) {
      const tabs = Array.from(this.root.querySelectorAll<HTMLElement>('.stabs button, .slot-tabs button'));
      const on = tabs.findIndex((t) => t.classList.contains('on'));
      if (tabs.length) tabs[(on + (pressed & 128 ? 1 : tabs.length - 1)) % tabs.length].click();
    }
    this.prev = bits;
  }
}
