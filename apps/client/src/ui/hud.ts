import * as THREE from 'three';
import { RoyaleHud } from './royale';
import { emoteIcon } from './emoteIcons';
import { wallet } from '../game/shop';
import { LootState, LOOT_TIERS, MAX_SHIELD, bladeModel, EMOTES, MapDef, ModeId, RosterEntry, WEAPONS, WeaponId, MAX_HEALTH, MoveState } from '@vr/shared';
import { h, clear, fmtTime } from './dom';
import { settings } from '../engine/settings';

export interface HudState {
  hp: number; alive: boolean; respawnT: number;
  weapon: string; cls: string; mag: number; magSize: number; reload: boolean; reloadK: number; secondary: string;
  spreadPx: number; ads: number; scope: boolean; scopeKind?: 'scope' | 'prism';
  speed: number; state: MoveState;
  timeLeft: number; teamScores: [number, number]; phase: string;
  ping: number; fps: number; drawCalls: number; tris: number; scale: number;
  trialTime: number; trialCp: number; trialTotal: number;
  dps: number; debug: string;
  loot?: LootState; weaponSlots: WeaponId[]; active: number; emoting: boolean;
  wallrun: number; airJumps: number;
}

const proj = new THREE.Vector3();

/** In-game HUD. Built once; per-frame updates only touch text/transform of existing nodes. */
export class Hud {
  readonly root: HTMLElement;
  private els: Record<string, HTMLElement> = {};
  private feed: HTMLElement;
  private board: HTMLElement;
  private mode: ModeId = 'ffa';
  /** Breach: which side the local player is on, and whether the Core is armed (timer turns red). */
  breachSide: 'ATTACK' | 'DEFEND' = 'ATTACK';
  corePlanted = false;
  private localId = -1;
  private roster: RosterEntry[] = [];
  private hitT = 0;
  private killT = 0;
  private bannerTimer?: number;
  private fpsAcc = 0; private fpsFrames = 0; private fps = 0;
  private lastState: Partial<Record<string, string>> = {};
  private dmgNums: { el: HTMLElement; pos: THREE.Vector3; t: number }[] = [];
  private indicators: { el: HTMLElement; t: number }[] = [];
  readonly royale = new RoyaleHud();
  private trialRows: HTMLElement;

  constructor(parent: HTMLElement) {
    const E = this.els;
    const r = (k: string, el: HTMLElement) => (E[k] = el);
    this.feed = h('div', { class: 'hud-feed' });
    this.board = h('div', { class: 'scoreboard hidden' });
    this.trialRows = h('div', { class: 'trial-splits' });
    this.root = h('div', { class: 'hud hidden' },
      r('vignette', h('div', { class: 'hud-vignette' })),
      r('speedlines', h('div', { class: 'hud-speedlines' })),
      r('scope', h('div', { class: 'hud-scope hidden' }, h('div', { class: 'scope-ring' }), h('div', { class: 'scope-h' }), h('div', { class: 'scope-v' }), h('div', { class: 'prism-chev' }))),
      r('xhair', h('div', { class: 'xhair' }, h('i', { class: 'xl t' }), h('i', { class: 'xl b' }), h('i', { class: 'xl l' }), h('i', { class: 'xl r' }), h('i', { class: 'xdot' }), h('i', { class: 'xcircle' }))),
      r('hit', h('div', { class: 'hitmarker' }, h('i'), h('i'), h('i'), h('i'))),
      r('dmgind', h('div', { class: 'dmg-ind' })),
      r('cues', h('div', { class: 'snd-cues', 'aria-hidden': 'true' })),
      r('live', h('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite' })),
      r('kill', h('div', { class: 'kill-confirm' }, r('killName', h('div', { class: 'kc-name' })), r('killSub', h('div', { class: 'kc-sub' })))),
      r('top', h('div', { class: 'hud-top' },
        r('timer', h('div', { class: 'hud-timer mono' }, '0:00')),
        r('scores', h('div', { class: 'hud-scores' })),
      )),
      r('trial', h('div', { class: 'hud-trial hidden' },
        r('trialTime', h('div', { class: 'trial-time mono' }, '0:00.000')),
        r('trialSub', h('div', { class: 'trial-sub' }, 'Move to start')),
      )),
      this.royale.root,
      this.trialRows,
      r('lesson', h('div', { class: 'range-lesson hidden', 'aria-live': 'polite' },
        r('lessonTitle', h('b')), r('lessonToggle', h('small')), r('lessonHint', h('div')),
      )),
      r('range', h('div', { class: 'hud-range hidden' },
        h('div', { class: 'stat' }, h('label', null, 'DPS'), r('dps', h('b', { class: 'mono' }, '0'))),
        h('div', { class: 'stat' }, h('label', null, 'Last hit'), r('lastHit', h('b', { class: 'mono' }, '—'))),
        h('div', { class: 'stat' }, h('label', null, 'Distance'), r('lastDist', h('b', { class: 'mono' }, '—'))),
      )),
      r('perf', h('div', { class: 'hud-perf mono' })),
      r('debug', h('div', { class: 'hud-debug mono' })),
      this.feed,
      r('notices', h('div', { class: 'hud-notices', role: 'status', 'aria-live': 'polite' })),
      r('chat', h('div', { class: 'hud-chat', role: 'log', 'aria-live': 'polite', 'aria-label': 'Chat' },
        r('chatLog', h('div', { class: 'chat-log' })),
        r('chatBox', h('div', { class: 'chat-box hidden' }, h('span', { class: 'chat-to' }, 'ALL'),
          r('chatInput', h('input', { type: 'text', maxLength: 120, placeholder: 'Say something…  (Enter to send, Esc to close)', 'aria-label': 'Chat message', autocomplete: 'off', spellcheck: false })))))),
      r('wheel', h('div', { class: 'emote-wheel hidden', role: 'menu', 'aria-label': 'Emotes' })),
      r('vitals', h('div', { class: 'hud-vitals' },
        r('shield',h('div',{class:'shield-meter mono hidden'},r('shieldNum',h('b')),
          h('div',null,r('shieldFill',h('i'))))),
        r('hpNum', h('div', { class: 'hp-num mono' }, '150')),
        h('div', { class: 'hp-bar' }, r('hpFill', h('div', { class: 'hp-fill' })), r('hpGhost', h('div', { class: 'hp-ghost' }))),
        h('div', { class: 'move-row' },
          r('jumpPips', h('div', { class: 'pips' }, h('i'))),
          r('runState', h('span', { class: 'run-state' })),
          r('wallBar', h('div', { class: 'wall-bar' }, h('div'))),
          r('speed', h('div', { class: 'speed mono' }, '')),
        ),
      )),
      r('weapon', h('div', { class: 'hud-weapon' },
        h('div', { class: 'ammo' }, r('mag', h('span', { class: 'mag mono' }, '28')), r('magSize', h('span', { class: 'mag-size mono' }, '/28'))),
        r('tier', h('div', {class:'weapon-tier mono'})),
        r('wname', h('div', { class: 'wname' }, 'KESTREL')),
        r('reload', h('div', { class: 'reload-bar' }, h('div'))),
      )),
      r('wslots', h('div', { class: 'hotbar', role: 'group', 'aria-label': 'Weapons' })),
      r('waypoint', h('div', { class: 'waypoint hidden' }, r('wpLabel', h('b')), r('wpDist', h('span', { class: 'mono' })))),
      r('death', h('div', { class: 'death hidden' },
        h('div', { class: 'death-title' }, 'ELIMINATED'),
        r('deathBy', h('div', { class: 'death-by' })),
        r('deathT', h('div', { class: 'death-t mono' })),
      )),
      r('duel', h('div', { class: 'duel-clock hidden' },
        r('roundLabel', h('div', { class: 'duel-title mono' })),
        h('div', { class: 'duel-line' },
          r('duelMe', h('div', { class: 'duel-name' })),
          h('div', { class: 'duel-ring' }, r('digit', h('b', { role: 'status' }))),
          r('duelRival', h('div', { class: 'duel-name' }))),
        r('goal', h('div', { class: 'duel-goal mono' })))),
      r('banner', h('div', { class: 'hud-banner hidden' })),
      r('marks', h('div', { class: 'breach-marks' })),
      r('watch', h('div', { class: 'breach-watch mono hidden' })),
      r('obj', h('div', { class: 'breach-obj hidden', role: 'status' }, r('objText', h('b')), h('div', { class: 'breach-bar' }, r('objFill', h('i'))))),
      this.board,
    );
    parent.appendChild(this.root);
    this.applyCrosshair();
    this.applyTeamColors();
  }

  show(v: boolean) { this.root.classList.toggle('hidden', !v); this.applyAccessibility(); }

  /** Interface scale, high-contrast HUD. */
  applyAccessibility() {
    this.root.classList.toggle('hc', settings.highContrastHud);
    (this.root.style as any).zoom = String(settings.uiScale);
  }

  private cues: { el: HTMLElement; t: number }[] = [];
  /** Visualised sound: a directional chevron for nearby gunfire/footsteps (accessibility option). */
  soundCue(angle: number, kind: 'shot' | 'step') {
    if (!settings.soundCues || this.cues.length > 8) return;
    const el = h('div', { class: `cue ${kind}` });
    el.style.transform = `rotate(${-angle}rad)`;
    this.els.cues.appendChild(el);
    this.cues.push({ el, t: kind === 'shot' ? 0.9 : 0.5 });
  }

  /** Short announcement for screen readers (kills, round end). */
  announce(text: string) { this.els.live.textContent = text; }

  // ---------------------------------------------------------------- chat
  private chatOpen = false;
  /** kind: 'me' | 'friend' | 'enemy' | 'sys' */
  chatLine(name: string, text: string, kind: string) {
    const log = this.els.chatLog;
    const line = h('div', { class: `chat-line ${kind}` }, kind === 'sys' ? null : h('b', null, name + ': '), text);
    log.appendChild(line);
    while (log.children.length > 30) log.firstChild!.remove();
    // fade out after a while (kept visible while the chat box is open)
    setTimeout(() => line.classList.add('old'), 9000);
    log.scrollTop = log.scrollHeight;
  }
  get chatting() { return this.chatOpen; }
  openChat(onSend: (text: string) => void, onClose: () => void) {
    if (this.chatOpen) return;
    this.chatOpen = true;
    const box = this.els.chatBox, input = this.els.chatInput as HTMLInputElement;
    this.els.chat.classList.add('open');
    box.classList.remove('hidden');
    input.value = '';
    const close = () => {
      if (!this.chatOpen) return;
      this.chatOpen = false;
      box.classList.add('hidden');
      this.els.chat.classList.remove('open');
      input.removeEventListener('keydown', onKey);
      input.removeEventListener('blur', onBlur);
      input.blur();
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); const t = input.value.trim(); if (t) onSend(t); close(); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
    };
    const onBlur = () => setTimeout(close, 0);
    input.addEventListener('keydown', onKey);
    input.addEventListener('blur', onBlur);
    input.focus();
  }
  clearChat() { clear(this.els.chatLog); }

  // ---------------------------------------------------------------- emote wheel
  private wheelItems: HTMLElement[] = [];
  private wheelPick?: (i: number) => void;
  onSlot?: (i: number) => void;

  showWheel(slots: number[], pick: (i: number) => void, device: string) {
    const w = this.els.wheel;
    this.wheelPick = pick;
    if (!this.wheelItems.length || slots.some((id, i) => this.wheelItems[i]?.ariaLabel !== EMOTES[id].name)) {
      w.replaceChildren();
      this.wheelItems = slots.map((id, i) => {
        const em = EMOTES[id], name = em.name;
        const el = h('button', { class: 'ew-item', role: 'menuitem', 'aria-label': name,
          style: '--angle:' + (i * 360) / slots.length + 'deg', onclick: () => this.wheelPick?.(i) },
          h('span', { class: 'ew-content' },
            h('i', { innerHTML: emoteIcon(em.id) }),
            h('span', { class: 'ew-label' }, h('kbd', null, String(i + 1)), name)));
        el.addEventListener('pointerenter', () => { if (!document.pointerLockElement) this.highlightEmote(i); });
        return el;
      });
      this.els.wheelTitle = h('b', { 'aria-live': 'polite' });
      this.els.wheelHint = h('small');
      w.append(h('div', { class: 'ew-ring' }, ...this.wheelItems,
        h('button', { class: 'ew-center', 'aria-label': 'Cancel emote', onclick: () => this.wheelPick?.(-1) },
          this.els.wheelTitle, this.els.wheelHint)));
      w.onclick = e => { if (e.target === w) this.wheelPick?.(-1); };
    }
    this.els.wheelHint.textContent = device === 'touch' ? 'Tap to pick' : device === 'pad' ? 'Right stick' : `Mouse or 1–${slots.length}`;
    this.highlightEmote(-1);
    w.classList.remove('hidden');
  }

  highlightEmote(sel: number) {
    this.wheelItems.forEach((el, i) => el.classList.toggle('on', sel === i));
    this.els.wheelTitle.textContent = this.wheelItems[sel]?.ariaLabel ?? 'Emotes';
  }

  hideWheel() { this.wheelPick = undefined; this.els.wheel.classList.add('hidden'); }

  /** Team colours are user-configurable (colorblind presets) and drive every friend/enemy cue. */
  applyTeamColors() {
    const st = document.documentElement.style;
    st.setProperty('--friend', settings.teamColors.friend);
    st.setProperty('--enemy', settings.teamColors.enemy);
  }

  applyCrosshair() {
    const c = settings.crosshair;
    const x = this.els.xhair;
    x.style.setProperty('--xc', c.color);
    x.style.setProperty('--xlen', `${c.size}px`);
    x.style.setProperty('--xth', `${c.thickness}px`);
    x.style.setProperty('--xo', c.outline ? '1' : '0');
    x.style.opacity = String(c.opacity);
    x.dataset.style = c.style;
    x.classList.toggle('with-dot', c.dot || c.style === 'dot');
  }

  setMode(mode: ModeId, map: MapDef) {
    this.mode = mode;
    this.royale.setMap(map);
    this.root.classList.remove('spectating');
    this.lastState = {};
    this.roster = [];
    this.localId = -1;
    this.els.lastHit.textContent = this.els.lastDist.textContent = '—';
    this.els.trialSub.textContent = 'Move to start';
    for (const key of ['lesson','waypoint','death','banner','wheel','duel','obj','watch']) this.els[key].classList.add('hidden');
    clear(this.els.marks);
    this.corePlanted = false;
    for (const key of ['hit','kill']) this.els[key].classList.remove('on');
    for (const list of [this.cues, this.indicators, this.dmgNums]) {
      list.forEach(item => item.el.remove());
      list.length = 0;
    }
    clear(this.els.notices);
    this.els.trial.classList.toggle('hidden', mode !== 'trial');
    this.trialRows.classList.toggle('hidden', mode !== 'trial');
    this.els.range.classList.toggle('hidden', mode !== 'range');
    this.els.top.classList.toggle('hidden', mode === 'trial' || mode === 'range' || mode === 'royale');
    clear(this.trialRows);
    if (mode === 'trial' && map.trial) {
      map.trial.checkpoints.forEach((_, i) => this.trialRows.appendChild(h('div', { class: 'split' }, h('span', null, i === map.trial!.checkpoints.length - 1 ? 'FINISH' : `CP ${i + 1}`), h('b', { class: 'mono' }, '—'), h('i', { class: 'mono' }, ''))));
    }
    clear(this.feed);
  }

  setRoster(list: RosterEntry[], localId: number, mode: ModeId) {
    if (this.roster.find(e => e.id === this.localId)?.team !== list.find(e => e.id === localId)?.team ||
        (mode === 'duel' && this.roster.find(e => e.id !== this.localId)?.name !== list.find(e => e.id !== localId)?.name)) {
      delete this.lastState.scores;
    }
    this.roster = list; this.localId = localId; this.mode = mode;
    if (!this.board.classList.contains('hidden')) this.renderBoard();
  }

  showBoard(v: boolean) { this.board.classList.toggle('hidden', !v); if (v) this.renderBoard(); }

  private renderBoard() {
    clear(this.board);
    const teams = this.mode === 'tdm' || this.mode === 'breach';
    const row = (e: RosterEntry, i: number) => h('div', { class: `sb-row${e.id === this.localId ? ' me' : ''}${teams ? ' t' + e.team : ''}` },
      h('span', { class: 'mono rank' }, this.mode === 'royale' ? (e.placement ? String(e.placement) : '•') : String(i + 1)), h('span', { class: 'sb-name' }, e.name, e.bot ? h('em', null, 'BOT') : null),
      h('span', { class: 'mono' }, String(e.kills)), h('span', { class: 'mono' }, String(e.deaths)), h('span', { class: 'mono' }, String(e.score)), h('span', { class: 'mono dim' }, e.bot ? '—' : String(e.ping)));
    const head = h('div', { class: 'sb-row head' }, h('span', null, '#'), h('span', null, 'PLAYER'), h('span', null, 'K'), h('span', null, 'D'), h('span', null, 'SCORE'), h('span', null, 'PING'));
    if (teams) {
      const myTeam = this.roster.find((e) => e.id === this.localId)?.team ?? 0;
      for (const t of [0, 1]) {
        const ls = this.roster.filter((e) => e.team === t);
        const side = this.mode !== 'breach' ? '' : (t === myTeam) === (this.breachSide === 'ATTACK') ? ' · ATTACKERS' : ' · DEFENDERS';
        this.board.appendChild(h('div', { class: `sb-team t${t}` }, h('div', { class: 'sb-title' }, (t === 0 ? 'TEAM VOLT' : 'TEAM EMBER') + side), head.cloneNode(true), ...ls.map(row)));
      }
    } else this.board.appendChild(h('div', { class: 'sb-team' }, h('div', { class: 'sb-title' }, ({ royale: 'BATTLE ROYALE', ffa: 'FREE FOR ALL', trial: 'TIME TRIALS', duel: '1V1 DUEL', range: 'PRACTICE RANGE' } as Record<string, string>)[this.mode]), head, ...this.roster.map(row)));
  }

  hitmarker(head: boolean, killed: boolean) {
    const el = this.els.hit;
    el.classList.remove('on'); void el.offsetWidth;
    el.classList.toggle('head', head); el.classList.toggle('killed', killed);
    el.classList.add('on');
    this.hitT = 0.25;
  }

  killConfirm(name: string, head: boolean, streak: number) {
    this.els.killName.textContent = name;
    this.els.killSub.textContent = (head ? 'HEADSHOT' : 'ELIMINATED') + (streak >= 2 ? `  ·  ${streak} STREAK` : '');
    const el = this.els.kill;
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    this.killT = 1.6;
  }

  killfeed(killer: string, victim: string, weapon: WeaponId, head: boolean, meKiller: boolean, meVictim: boolean, fK: boolean, fV: boolean, suicide: boolean) {
    const row = h('div', { class: `kf${meKiller ? ' me' : ''}${meVictim ? ' dead' : ''}` },
      suicide ? null : h('span', { class: fK ? 'f' : 'e' }, killer),
      h('span', { class: 'kf-w' }, suicide ? (this.mode === 'royale' ? 'STORM' : 'FELL') : WEAPONS[weapon].name, head ? h('i', { class: 'hs' }, '◆') : null),
      h('span', { class: fV ? 'f' : 'e' }, victim));
    this.feed.prepend(row);
    while (this.feed.children.length > 5) this.feed.lastChild!.remove();
    setTimeout(() => row.classList.add('out'), 5000);
    setTimeout(() => row.remove(), 5400);
  }

  notice(text: string) {
    const n = h('div', { class: 'notice' }, text);
    this.els.notices.appendChild(n);
    setTimeout(() => n.remove(), 3500);
  }

  duelClock(seconds: number, round = 0, me = '', rival = '', goal = '', royale = false, total = royale ? 5 : 3) {
    const clock = this.els.duel;
    clock.classList.toggle('hidden', seconds < 0);
    if (seconds < 0) return;
    this.els.banner.classList.add('hidden');
    const digit = Math.ceil(seconds);
    clock.classList.toggle('go', !digit);
    clock.classList.toggle('still', settings.reduceMotion);
    clock.classList.toggle('point', goal === 'MATCH POINT');
    clock.style.setProperty('--arc', (seconds / total * 360) + 'deg');
    this.set('roundLabel', royale ? 'BATTLE ROYALE' : 'ROUND ' + String(round).padStart(2, '0'));
    this.set('duelMe', me);
    this.set('duelRival', rival);
    this.set('goal', goal);
    const label = digit ? String(digit) : 'GO';
    if (this.els.digit.textContent !== label) {
      this.set('digit', label);
      if (!settings.reduceMotion) this.els.digit.animate([
        { transform: 'scale(1.38)', opacity: .36 }, { transform: 'scale(1)', opacity: 1 }
      ], { duration: 250, easing: 'ease-out' });
    }
  }

  banner(text: string, ms = 2000) {
    const b = this.els.banner;
    b.classList.remove('match-end', 'still');
    b.textContent = text;
    b.classList.remove('hidden');
    clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => b.classList.add('hidden'), ms);
  }

  damageFrom(angle: number) {
    const el = h('div', { class: 'ind' });
    el.style.transform = `rotate(${-angle}rad)`;
    this.els.dmgind.appendChild(el);
    this.indicators.push({ el, t: 1.2 });
  }

  damageNumber(dmg: number, x: number, y: number, z: number, head: boolean, cam: THREE.Camera) {
    const el = h('div', { class: `dmgnum mono${head ? ' head' : ''}` }, String(dmg));
    this.root.appendChild(el);
    this.dmgNums.push({ el, pos: new THREE.Vector3(x, y + 0.3, z), t: 0.8 });
    void cam;
  }

  lesson(title: string, hint: string, toggle: string) {
    this.els.lesson.classList.toggle('hidden', !title);
    this.set('lessonTitle', title);
    this.set('lessonHint', hint);
    this.set('lessonToggle', toggle);
  }

  rangeHit(dmg: number, dist: number, head: boolean) {
    this.els.lastHit.textContent = `${dmg}${head ? ' HS' : ''}`;
    this.els.lastDist.textContent = `${dist.toFixed(1)}m`;
  }

  showDeath(by: string, weapon: string, head: boolean, self: boolean) {
    this.els.deathBy.textContent = self ? by : `by ${by} · ${weapon}${head ? ' · headshot' : ''}`;
    this.els.death.classList.remove('hidden');
  }
  hideDeath() { this.els.death.classList.add('hidden'); }
  showEnd(text: string) {
    this.hideDeath();
    this.duelClock(-1);
    const banner = this.els.banner;
    clearTimeout(this.bannerTimer);
    banner.textContent = text;
    banner.classList.add('match-end');
    banner.classList.toggle('still', settings.reduceMotion);
    banner.classList.remove('hidden');
    this.announce(text);
  }
  hideEnd() {
    if (this.els.banner.classList.contains('match-end')) this.els.banner.classList.add('hidden');
  }

  trialEvent(kind: 'start' | 'cp' | 'finish' | 'reset', index: number, time: number, pr?: number, isPR?: boolean) {
    const rows = this.trialRows.children;
    if (kind === 'reset' || kind === 'start') {
      for (const r of Array.from(rows)) { (r.children[1] as HTMLElement).textContent = '—'; (r.children[2] as HTMLElement).textContent = ''; r.className = 'split'; }
      this.els.trialSub.textContent = kind === 'start' ? 'GO' : 'Move to start';
      return;
    }
    const row = rows[index] as HTMLElement | undefined;
    if (row) {
      (row.children[1] as HTMLElement).textContent = fmtTime(time);
      if (pr !== undefined) {
        const d = time - pr;
        (row.children[2] as HTMLElement).textContent = `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(3)}`;
        row.className = 'split ' + (d <= 0 ? 'ahead' : 'behind');
      } else row.className = 'split done';
    }
    if (kind === 'finish') {
      this.els.trialSub.textContent = isPR ? 'NEW PERSONAL RECORD' : pr !== undefined ? `PR ${fmtTime(pr)}` : 'FINISHED';
      this.banner(isPR ? `NEW RECORD  ${fmtTime(time)}` : `FINISH  ${fmtTime(time)}`, 3000);
    }
  }

  /** Breach: who you are watching after going down ('' hides it). */
  watch(text: string) {
    this.els.watch.classList.toggle('hidden', !text);
    if (text) this.set('watch', text);
  }

  /** Breach: arm / neutralise progress (k < 0 hides it). */
  objective(text: string, k: number) {
    this.els.obj.classList.toggle('hidden', k < 0);
    if (k < 0) return;
    this.set('objText', text);
    this.els.objFill.style.transform = `scaleX(${Math.max(0, Math.min(1, k))})`;
  }

  /** Breach: labelled screen markers for the sites and the armed Core. */
  marks(list: { pos: THREE.Vector3; label: string; cls: string }[], cam: THREE.Camera) {
    const box = this.els.marks;
    while (box.children.length < list.length) box.appendChild(h('div', { class: 'bmark' }, h('b'), h('span', { class: 'mono' })));
    const w = window.innerWidth / settings.uiScale, hgt = window.innerHeight / settings.uiScale;
    Array.from(box.children).forEach((node, i) => {
      const el = node as HTMLElement, m = list[i];
      // (the class sets display, which would override the hidden attribute)
      el.style.display = m ? '' : 'none';
      if (!m) return;
      proj.copy(m.pos).project(cam);
      const behind = proj.z > 1 || proj.z < -1;
      let x = (proj.x * 0.5 + 0.5) * w, y = (-proj.y * 0.5 + 0.5) * hgt;
      if (behind) { x = w - x; y = hgt - 70; }
      x = Math.max(30, Math.min(w - 30, x)); y = Math.max(70, Math.min(hgt - 90, y));
      el.className = 'bmark ' + m.cls;
      el.style.transform = `translate(${x}px, ${y}px)`;
      (el.children[0] as HTMLElement).textContent = m.label;
      (el.children[1] as HTMLElement).textContent = `${Math.round(m.pos.distanceTo(cam.position))}m`;
    });
  }

  waypoint(pos: THREE.Vector3 | null, cam: THREE.Camera, label: string, dist: number) {
    const el = this.els.waypoint;
    if (!pos) { el.classList.add('hidden'); return; }
    proj.copy(pos).project(cam);
    const behind = proj.z > 1 || proj.z < -1;
    let x = (proj.x * 0.5 + 0.5) * (window.innerWidth / settings.uiScale), y = (-proj.y * 0.5 + 0.5) * (window.innerHeight / settings.uiScale);
    if (behind) { x = (window.innerWidth / settings.uiScale) - x; y = (window.innerHeight / settings.uiScale) - 40; }
    x = Math.max(40, Math.min((window.innerWidth / settings.uiScale) - 40, x)); y = Math.max(60, Math.min((window.innerHeight / settings.uiScale) - 60, y));
    el.classList.remove('hidden');
    el.style.transform = `translate(${x}px, ${y}px)`;
    this.els.wpLabel.textContent = label;
    this.els.wpDist.textContent = `${Math.round(dist)}m`;
  }

  private set(key: string, text: string) {
    if (this.lastState[key] === text) return;
    this.lastState[key] = text;
    this.els[key].textContent = text;
  }

  update(dt: number, s: HudState, cam?: THREE.Camera) {
    // fps counter
    this.fpsAcc += dt; this.fpsFrames++;
    if (this.fpsAcc >= 0.5) { this.fps = Math.round(this.fpsFrames / this.fpsAcc); this.fpsAcc = 0; this.fpsFrames = 0; }
    const perf: string[] = [];
    if (settings.showFps) perf.push(`${this.fps} FPS`);
    if (settings.showPing && s.ping > 0) perf.push(`${Math.round(s.ping)} MS`);
    if (s.debug) perf.push(`${s.drawCalls} DC · ${(s.tris / 1000).toFixed(0)}K TRI · ${Math.round(s.scale * 100)}%`);
    this.set('perf', perf.join('   '));
    this.set('debug', s.debug);
    // vitals
    const hp = Math.max(0, Math.round(s.hp));
    this.set('hpNum', String(hp));
    this.els.shield.classList.toggle('hidden', !s.loot);
    if (s.loot) {
      this.set('shieldNum', 'SHIELD  '+s.loot.shield);
      this.els.shieldFill.style.transform = 'scaleX(' + s.loot.shield / MAX_SHIELD + ')';
    }
    const tier = s.loot && s.active < 2 ? LOOT_TIERS[s.loot.tiers[s.active]] : undefined;
    this.set('tier', tier ? tier.name + (tier.bonus ? '  +'+tier.bonus+'%' : '') : '');
    this.els.tier.style.color = tier?.color ?? '';
    this.els.hpFill.style.transform = `scaleX(${hp / MAX_HEALTH})`;
    this.els.vitals.classList.toggle('low', hp < 50 && s.alive);
    this.els.vignette.style.opacity = String(s.alive ? Math.max(0, (70 - hp) / 70) * 0.9 : 0);
    this.set('runState', ['','AIR','SLIDE','WALL RUN','MANTLE'][s.state] ?? '');
    this.set('speed', settings.showSpeed || this.mode === 'trial' ? `${s.speed.toFixed(1)} m/s` : '');
    this.els.jumpPips.classList.toggle('spent', s.airJumps <= 0);
    this.els.wallBar.classList.toggle('on', s.wallrun >= 0);
    if (s.wallrun >= 0) (this.els.wallBar.firstChild as HTMLElement).style.transform = `scaleX(${s.wallrun})`;
    // speed lines at high speed
    this.els.speedlines.style.opacity = String(settings.reduceMotion ? 0 : Math.max(0, Math.min(1, (s.speed - 11) / 8)) * 0.8);
    // weapon
    const melee = s.cls === 'MELEE';
    this.set('mag', melee ? '∞' : String(s.mag));
    this.set('magSize', melee ? '' : `/${s.magSize}`);
    this.set('wname', s.weapon);
    this.els.weapon.classList.toggle('empty', !melee && s.mag === 0);
    this.els.weapon.classList.toggle('low', s.mag > 0 && s.mag <= Math.ceil(s.magSize * 0.25));
    this.els.reload.classList.toggle('on', s.reload);
    if (s.reload) (this.els.reload.firstChild as HTMLElement).style.transform = `scaleX(${s.reloadK})`;
    const keys = [settings.keys.slot1, settings.keys.slot2, settings.keys.slot3];
    const slotKey = s.weaponSlots.join(',') + keys.join(',') + wallet.blade + (s.loot?.tiers.join(',') ?? '');
    if (this.lastState.slots !== slotKey) {
      this.lastState.slots = slotKey;
      clear(this.els.wslots);
      s.weaponSlots.forEach((id, i) => {
        if (i !== 2 && id === 'knife') {
          this.els.wslots.appendChild(h('button',{class:'hot-slot empty-slot',disabled:true},
            h('kbd', null,keys[i].replace(/^(Digit|Key)/,'')),h('i',null,'+'),h('span',null,i ? 'SIDEARM' : 'PRIMARY')));
          return;
        }
        const label = id === 'knife' ? bladeModel(wallet.blade).name.toUpperCase() + ' KNIFE' : WEAPONS[id].name;
        const src = import.meta.env.BASE_URL + (id === 'knife' ? 'models/blades/' + wallet.blade + '.webp' : 'models/thumbs/' + id + '.webp');
        const rank = s.loot && i < 2 ? LOOT_TIERS[s.loot.tiers[i]] : undefined;
        this.els.wslots.appendChild(h('button', { class: rank ? 'hot-slot ranked' : 'hot-slot',
          'aria-label': rank ? rank.name+' '+label : label, style: rank ? '--rank:'+rank.color : '',
          onclick: () => this.onSlot?.(i) },
          h('kbd', null, keys[i].replace(/^(Digit|Key)/, '')),
          rank && h('small',null,rank.name),
          h('img', { alt: '', src, draggable: 'false' }),
          h('span', null, label.replace(' SIDEARM', ''))));
      });
      delete this.lastState.active;
    }
    if (this.lastState.active !== String(s.active)) {
      this.lastState.active = String(s.active);
      Array.from(this.els.wslots.children).forEach((el, i) => el.setAttribute('aria-pressed', String(i === s.active)));
    }
    this.root.classList.toggle('emoting', s.emoting);
    // crosshair
    const c = settings.crosshair;
    const gap = c.gap + (c.dynamic ? Math.min(60, s.spreadPx) : 0);
    this.els.xhair.style.setProperty('--xgap', `${gap}px`);
    this.els.xhair.style.opacity = s.alive ? String(c.opacity * Math.max(0, 1 - s.ads * 2.2)) : '0';
    this.els.scope.classList.toggle('hidden', !s.scope);
    this.els.scope.classList.toggle('prism', s.scopeKind === 'prism');
    // top: timer & scores
    const breach = this.mode === 'breach';
    if (this.mode === 'ffa' || this.mode === 'tdm' || this.mode === 'duel' || breach) {
      this.els.timer.classList.toggle('urgent', s.timeLeft > 0 && s.timeLeft <= 10);
      this.els.timer.classList.toggle('core', breach && this.corePlanted);
      this.set('timer', breach && s.phase !== 'live' ? '—' : fmtTime(s.timeLeft, false));
      let sc = '';
      if (breach) sc = `${s.teamScores[0]}|${s.teamScores[1]}|${this.breachSide}`;
      else if (this.mode === 'tdm' || this.mode === 'duel') sc = `${s.teamScores[0]}|${s.teamScores[1]}`;
      else {
        const me = this.roster.find((e) => e.id === this.localId);
        const lead = this.roster[0];
        sc = `${me?.kills ?? 0}|${lead?.kills ?? 0}`;
      }
      if (this.lastState.scores !== sc) {
        this.lastState.scores = sc;
        const [a, b] = sc.split('|');
        clear(this.els.scores);
        if (this.mode === 'tdm' || this.mode === 'duel' || breach) {
          const myTeam = this.roster.find((e) => e.id === this.localId)?.team ?? 0;
          const mine = myTeam === 0 ? a : b, theirs = myTeam === 0 ? b : a;
          if (breach) this.els.scores.append(h('span', { class: 'sc f mono' }, mine), h('span', { class: 'sc-l' }, `ROUNDS · ${this.breachSide === 'ATTACK' ? 'ATTACKING' : 'DEFENDING'}`), h('span', { class: 'sc e mono' }, theirs));
          else if (this.mode === 'duel') {
            const opp = this.roster.find((e) => e.id !== this.localId);
            this.els.scores.append(h('span', { class: 'sc f mono' }, mine), h('span', { class: 'sc-l' }, `ROUNDS · ${(opp?.name ?? '—').toUpperCase()}`), h('span', { class: 'sc e mono' }, theirs));
          } else this.els.scores.append(h('span', { class: 'sc f mono' }, mine), h('span', { class: 'sc e mono' }, theirs));
        } else this.els.scores.append(h('span', { class: 'sc f mono' }, a), h('span', { class: 'sc-l' }, 'YOU · LEAD'), h('span', { class: 'sc e mono' }, b));
      }
    }
    if (this.mode === 'trial') this.set('trialTime', s.trialTime >= 0 ? fmtTime(s.trialTime) : '0:00.000');
    if (this.mode === 'range') this.set('dps', String(Math.round(s.dps)));
    if (!s.alive) this.set('deathT', s.respawnT > 1e6 ? 'BACK NEXT ROUND' : s.respawnT > 0 ? `RESPAWN ${s.respawnT.toFixed(1)}` : '');
    // transient effects
    if (this.hitT > 0) { this.hitT -= dt; if (this.hitT <= 0) this.els.hit.classList.remove('on'); }
    if (this.killT > 0) { this.killT -= dt; if (this.killT <= 0) this.els.kill.classList.remove('on'); }
    for (let i = this.cues.length - 1; i >= 0; i--) {
      const c = this.cues[i]; c.t -= dt;
      c.el.style.opacity = String(Math.min(1, c.t * 2));
      if (c.t <= 0) { c.el.remove(); this.cues.splice(i, 1); }
    }
    for (let i = this.indicators.length - 1; i >= 0; i--) {
      const d = this.indicators[i]; d.t -= dt;
      d.el.style.opacity = String(Math.max(0, d.t));
      if (d.t <= 0) { d.el.remove(); this.indicators.splice(i, 1); }
    }
    for (let i = this.dmgNums.length - 1; i >= 0; i--) {
      const d = this.dmgNums[i]; d.t -= dt;
      d.pos.y += dt * 0.8;
      if (cam) {
        proj.copy(d.pos).project(cam);
        d.el.hidden = proj.z >= 1;
        if (proj.z < 1) d.el.style.transform = `translate(${(proj.x * 0.5 + 0.5) * (window.innerWidth / settings.uiScale)}px, ${(-proj.y * 0.5 + 0.5) * (window.innerHeight / settings.uiScale)}px)`;
      }
      d.el.style.opacity = String(Math.min(1, d.t * 3));
      if (d.t <= 0) { d.el.remove(); this.dmgNums.splice(i, 1); }
    }
  }
}
