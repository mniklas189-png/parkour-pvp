import * as THREE from 'three';
import {
  MAPS, getMap, MatchConfig, ModeId, WEAPONS, PRIMARIES, SECONDARIES, WeaponId, MapDef, World, RoomInfo, BotSkill,
} from '@vr/shared';
import { Renderer } from '../engine/renderer';
import { Input } from '../input/input';
import { settings, saveSettings, resetSettings, IS_TOUCH, Quality, DEFAULT_KEYS, Keybinds } from '../engine/settings';
import { Hud } from './hud';
import { TouchControls } from './touch';
import { GameSession, MatchResult } from '../game/session';
import { LocalTransport } from '../net/local';
import { connectOnline, fetchRooms, serverUrl, JoinRequest } from '../net/online';
import { Transport } from '../net/transport';
import { audio } from '../audio/audio';
import { h, clear, fmtTime } from './dom';
import { ICONS } from './icons';
import { profile, level, trialPR } from '../game/profile';
import { buildMapMeshes } from '../render/mapMesh';
import { createMaterialLib } from '../render/materials';
import { createSky } from '../render/sky';

const VERSION = '1.0.0';
type Screen = () => HTMLElement;

const MODE_INFO: Record<string, { name: string; desc: string; icon: string }> = {
  ffa: { name: 'Free for All', desc: 'Everyone for themselves. First to the score limit wins.', icon: ICONS.target },
  tdm: { name: 'Team Deathmatch', desc: 'Two squads of runners. Pool kills with your team.', icon: ICONS.user },
  trial: { name: 'Time Trials', desc: 'Checkpoint runs. Chase your ghost and personal records.', icon: ICONS.timer },
  range: { name: 'Practice Range', desc: 'Targets at marked distances and a full movement course.', icon: ICONS.gun },
};

const MAP_ACCENT: Record<string, string> = { urban: '#ffb13b', industrial: '#3fe0ff', arena: '#c6ff2e', range: '#8a929c' };

/** Main-menu backdrop: a live, slowly drifting camera through one of the maps. */
class Backdrop {
  group: THREE.Group | null = null;
  sky: THREE.Mesh | null = null;
  private t = 0;
  private path: [number, number, number, number, number, number][] = [];
  constructor(private r: Renderer) {}
  load(map: MapDef) {
    this.dispose();
    const world = new World(map.brushes);
    const mats = createMaterialLib(settings.quality, map.theme.palette);
    this.group = buildMapMeshes(map, world, mats, this.r.gl.shadowMap.enabled);
    this.sky = createSky(map.theme);
    this.r.scene.add(this.group, this.sky);
    this.r.applyTheme(map.theme);
    this.path = map.menuCam ?? [[30, 15, 30, 0, 0, 0], [-30, 15, 30, 0, 0, 0]];
    this.t = 0;
  }
  frame(dt: number) {
    if (!this.group) return;
    this.t += dt * 0.025;
    const n = this.path.length;
    if (!n || !Number.isFinite(this.t)) return;
    const f = (this.t % 1) * n;
    const i = Math.floor(f), k = f - i;
    const a = this.path[i % n], b = this.path[(i + 1) % n];
    const e = k * k * (3 - 2 * k);
    const L = (j: number) => a[j] + (b[j] - a[j]) * e;
    const cam = this.r.camera;
    cam.position.set(L(0), L(1), L(2));
    cam.lookAt(L(3), L(4), L(5));
    this.r.setFov(95);
    this.r.drawViewmodel = false;
    this.r.updateShadowCenter(L(3), L(4), L(5));
  }
  dispose() {
    if (this.group) { this.r.scene.remove(this.group); this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
    if (this.sky) this.r.scene.remove(this.sky);
    this.group = null; this.sky = null;
  }
}

export class App {
  readonly renderer: Renderer;
  readonly input: Input;
  readonly hud: Hud;
  readonly touch: TouchControls;
  private ui: HTMLElement;
  private backdrop: Backdrop;
  private session: GameSession | null = null;
  private stack: Screen[] = [];
  private last = performance.now();
  private lastFrame = 0;
  private pendingOffline: MatchConfig = { mode: 'ffa', mapId: 'urban', scoreLimit: 25, timeLimit: 480, bots: 6, botSkill: 1 };
  private onlineCfg: { mode: ModeId; mapId: string; bots: number; public: boolean; botSkill: BotSkill } = { mode: 'ffa', mapId: 'urban', bots: 4, public: false, botSkill: 1 };
  private lastResult: MatchResult | null = null;
  private lastMatch: { kind: 'local'; cfg: MatchConfig } | null = null;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.renderer = new Renderer(canvas);
    this.input = new Input(canvas);
    this.hud = new Hud(document.body);
    this.touch = new TouchControls(this.input, document.body);
    this.ui = uiRoot;
    this.backdrop = new Backdrop(this.renderer);
    const menuMap = MAPS.urban ?? Object.values(MAPS)[0];
    this.backdrop.load(menuMap);
    this.input.onAction = (a) => {
      if (!this.session) return;
      if (a === 'pause') this.togglePause();
      if (a === 'scoreboard-down') this.hud.showBoard(true);
      if (a === 'scoreboard-up') this.hud.showBoard(false);
      if (a === 'debug') this.session.debug = !this.session.debug;
    };
    this.touch.onPause = () => this.togglePause(true);
    this.touch.onBoard = (v) => this.hud.showBoard(v);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && !this.session && this.stack.length > 1) this.back();
    });
    // unlock audio on first gesture
    const unlock = () => { audio.unlock(); };
    window.addEventListener('pointerdown', unlock, { once: false });
    window.addEventListener('keydown', unlock, { once: false });
    document.body.appendChild(h('div', { class: 'rotate-hint' }, h('div', null, h('b', null, 'ROTATE DEVICE'), h('span', { class: 'dim' }, 'VECTOR RUSH plays in landscape.'))));
    // deep link: ?room=CODE joins a private match
    const room = new URLSearchParams(location.search).get('room');
    this.go(this.mainMenu);
    if (room) this.startOnline({ kind: 'join', code: room.toUpperCase() });
    requestAnimationFrame((t) => this.loop(t));
  }

  // ------------------------------------------------------------ loop
  private loop(now: number) {
    requestAnimationFrame((t) => this.loop(t));
    if (settings.fpsCap > 0 && now - this.lastFrame < 1000 / settings.fpsCap - 0.5) return;
    this.lastFrame = now;
    const dt = Math.max(0, Math.min(0.1, (now - this.last) / 1000));
    this.last = now;
    if (this.session) this.session.frame(dt);
    else this.backdrop.frame(dt);
    this.renderer.render();
    this.renderer.updateDynamicResolution(dt, now / 1000);
  }

  // ------------------------------------------------------------ navigation
  private go(s: Screen) { this.stack.push(s); this.render(); }
  private back() { if (this.stack.length > 1) this.stack.pop(); this.render(); audio.play('ui_click', 1, 0.8, 'ui'); }
  private replace(s: Screen) { this.stack[this.stack.length - 1] = s; this.render(); }
  private home() { this.stack = [this.mainMenu]; this.render(); }
  private render() {
    clear(this.ui);
    const s = this.stack[this.stack.length - 1];
    if (s) {
      const el = s.call(this);
      el.querySelectorAll('button').forEach((b) => b.addEventListener('pointerenter', () => audio.play('ui_hover', 1, 1, 'ui')));
      this.ui.appendChild(el);
    }
  }
  private hideUi() { clear(this.ui); this.stack = []; }

  private crumb(label: string) {
    return h('div', { class: 'crumb' }, h('button', { onclick: () => this.back(), innerHTML: ICONS.back + '<span>BACK</span>' }), h('span', null, '/ ' + label));
  }

  private toast(msg: string, ms = 2600) {
    const t = h('div', { class: 'toast' }, msg);
    document.body.appendChild(t);
    setTimeout(() => t.remove(), ms);
  }

  // ------------------------------------------------------------ screens
  private mainMenu(): HTMLElement {
    const lv = level(profile.xp);
    const navBtn = (ix: string, label: string, sub: string, fn: () => void, primary = false) =>
      h('button', { class: `nav-btn${primary ? ' primary' : ''}`, onclick: () => { audio.play('ui_click', 1, 1, 'ui'); fn(); } }, h('span', { class: 'ix' }, ix), label, h('span', { class: 'sub' }, sub));
    return h('div', { class: 'screen scrim' }, h('div', { class: 'panel', style: 'height:100%' },
      h('div', { class: 'brand' }, h('div', { class: 'logo' }, 'VECTOR', h('b', null, '/'), 'RUSH'), h('div', { class: 'logo-sub' }, 'MOVEMENT SHOOTER')),
      h('div', { class: 'nav' },
        navBtn('01', 'Play', 'Bots · Online · Trials', () => this.go(this.playMenu), true),
        navBtn('02', 'Loadout', `${WEAPONS[settings.loadout[0] as WeaponId].name} + ${WEAPONS[settings.loadout[1] as WeaponId].name}`, () => this.go(this.loadoutMenu)),
        navBtn('03', 'Profile', `Level ${lv.level}`, () => this.go(this.profileMenu)),
        navBtn('04', 'Settings', 'Controls · Video · Audio', () => this.go(this.settingsMenu)),
      ),
      h('div', { class: 'menu-foot' },
        h('span', null, 'RUNNER ', h('b', null, settings.playerName.toUpperCase())),
        h('span', null, 'LV ', h('b', null, String(lv.level))),
        h('span', null, IS_TOUCH ? 'TOUCH CONTROLS' : 'WASD · SPACE · CTRL · SHIFT'),
        h('span', null, 'v' + VERSION),
      ),
    ));
  }

  private playMenu(): HTMLElement {
    const tile = (ix: string, name: string, desc: string, icon: string, meta: string, fn: () => void) =>
      h('button', { class: 'tile', onclick: () => { audio.play('ui_click', 1, 1, 'ui'); fn(); } }, h('span', { class: 't-ix' }, ix), h('span', { class: 't-ico', innerHTML: icon }), h('span', { class: 't-name' }, name), h('span', { class: 't-desc' }, desc), h('span', { class: 't-meta' }, meta));
    return h('div', { class: 'screen scrim' }, h('div', { class: 'panel scroll', style: 'height:100%;width:100%' },
      this.crumb('Play'),
      h('div', { class: 'h1' }, 'Choose your run'),
      h('div', { class: 'h2' }, 'Offline'),
      h('div', { class: 'tiles' },
        tile('A', 'Free for All', 'Offline match against adaptive bots.', ICONS.bot, 'VS BOTS', () => { this.pendingOffline.mode = 'ffa'; this.go(this.offlineSetup); }),
        tile('B', 'Team Deathmatch', 'Lead a bot squad against another.', ICONS.user, 'VS BOTS', () => { this.pendingOffline.mode = 'tdm'; this.go(this.offlineSetup); }),
        tile('C', 'Time Trials', 'Race checkpoint routes. Beat your ghost.', ICONS.timer, 'PERSONAL RECORDS', () => this.go(this.trialMenu)),
        tile('D', 'Practice Range', 'Zero your aim and drill every move.', ICONS.gun, 'TRAINING', () => this.startLocal({ mode: 'range', mapId: 'range', scoreLimit: 0, timeLimit: 0, bots: 0, botSkill: 1, infiniteAmmo: true })),
      ),
      h('div', { class: 'h2' }, 'Online'),
      h('div', { class: 'tiles' },
        tile('E', 'Quick Match', 'Jump into the busiest public lobby.', ICONS.play, 'PUBLIC', () => this.startOnline({ kind: 'quick' })),
        tile('F', 'Server Browser', 'Pick a public room by mode and map.', ICONS.globe, 'BROWSE', () => this.go(this.browserMenu)),
        tile('G', 'Private Match', 'Create a room and share the code with friends.', ICONS.copy, 'ROOM CODES', () => this.go(this.privateMenu)),
      ),
    ));
  }

  private mapTiles(mode: ModeId, sel: string, pick: (id: string) => void) {
    const maps = Object.values(MAPS).filter((m) => m.modes.includes(mode));
    return h('div', { class: 'tiles' }, ...maps.map((m, i) => {
      const pr = mode === 'trial' ? trialPR(m.id) : null;
      const meta = mode === 'trial' && m.trial ? (pr ? `PR ${fmtTime(pr.time)}  ·  ${medal(pr.time, m)}` : `GOLD ${fmtTime(m.trial.gold, false)}`) : m.id.toUpperCase();
      return h('button', { class: `tile${m.id === sel ? ' sel' : ''}`, onclick: () => { audio.play('ui_click', 1, 1, 'ui'); pick(m.id); } },
        h('span', { class: 't-ix' }, String(i + 1).padStart(2, '0')), h('span', { class: 't-name' }, m.name), h('span', { class: 't-desc' }, m.tagline), h('span', { class: 't-meta' }, meta),
        h('i', { class: 'map-swatch', style: `background:${MAP_ACCENT[m.id] ?? '#888'}` }));
    }));
  }

  private seg<T extends string | number>(opts: [T, string][], cur: T, set: (v: T) => void) {
    const el = h('div', { class: 'seg' });
    for (const [v, label] of opts) el.appendChild(h('button', { class: v === cur ? 'on' : '', onclick: () => { set(v); audio.play('ui_click', 1, 1, 'ui'); this.render(); } }, label));
    return el;
  }

  private offlineSetup(): HTMLElement {
    const c = this.pendingOffline;
    if (!getMap(c.mapId).modes.includes(c.mode)) c.mapId = Object.values(MAPS).find((m) => m.modes.includes(c.mode))!.id;
    if (c.mode === 'tdm' && c.bots % 2 === 0) c.bots += 1;
    return h('div', { class: 'screen scrim' }, h('div', { class: 'panel scroll', style: 'height:100%;width:100%' },
      this.crumb(MODE_INFO[c.mode].name),
      h('div', { class: 'h1' }, MODE_INFO[c.mode].name, h('span', { class: 'dim', style: 'font-size:22px;margin-left:14px' }, 'VS BOTS')),
      h('div', { class: 'h2' }, 'Map'),
      this.mapTiles(c.mode, c.mapId, (id) => { c.mapId = id; this.render(); }),
      h('div', { class: 'h2' }, 'Match'),
      h('div', { style: 'max-width:760px' },
        h('div', { class: 'field' }, h('label', null, 'Bots'), this.seg(c.mode === 'tdm' ? [[3, '3'], [5, '5'], [7, '7'], [9, '9'], [11, '11']] : [[3, '3'], [5, '5'], [7, '7'], [9, '9'], [11, '11']], c.bots, (v) => (c.bots = v)), h('span')),
        h('div', { class: 'field' }, h('label', null, 'Bot difficulty'), this.seg([[0, 'Recruit'], [1, 'Veteran'], [2, 'Elite']], c.botSkill, (v) => (c.botSkill = v as BotSkill)), h('span')),
        h('div', { class: 'field' }, h('label', null, 'Score limit'), this.seg(c.mode === 'tdm' ? [[30, '30'], [50, '50'], [75, '75']] : [[15, '15'], [25, '25'], [40, '40']], c.scoreLimit, (v) => (c.scoreLimit = v)), h('span')),
        h('div', { class: 'field' }, h('label', null, 'Time limit'), this.seg([[300, '5 MIN'], [480, '8 MIN'], [720, '12 MIN']], c.timeLimit, (v) => (c.timeLimit = v)), h('span')),
      ),
      h('div', { class: 'row', style: 'margin-top:26px' },
        h('button', { class: 'btn accent', onclick: () => this.startLocal({ ...c, scoreLimit: c.mode === 'tdm' && c.scoreLimit < 30 ? 50 : c.mode === 'ffa' && c.scoreLimit > 40 ? 25 : c.scoreLimit }), innerHTML: ICONS.play + '<span>Start match</span>' }),
        h('button', { class: 'btn', onclick: () => this.go(this.loadoutMenu) }, 'Loadout'),
      ),
    ));
  }

  private trialMenu(): HTMLElement {
    let sel = Object.values(MAPS).find((m) => m.modes.includes('trial'))?.id ?? 'urban';
    const el = h('div', { class: 'screen scrim' }, h('div', { class: 'panel scroll', style: 'height:100%;width:100%' },
      this.crumb('Time Trials'),
      h('div', { class: 'h1' }, 'Time Trials'),
      h('div', { class: 'dim', style: 'font-size:18px;margin-top:8px;max-width:640px' }, 'Hit every checkpoint in order. The timer starts when you move. Press F (or RESET) to restart instantly. Your best run is saved as a ghost.'),
      h('div', { class: 'h2' }, 'Route'),
      this.mapTiles('trial', '', (id) => { sel = id; this.startLocal({ mode: 'trial', mapId: id, scoreLimit: 0, timeLimit: 0, bots: 0, botSkill: 1 }); }),
    ));
    void sel;
    return el;
  }

  private browserMenu(): HTMLElement {
    const list = h('div', { class: 'list' }, h('div', { class: 'empty' }, `Contacting ${serverUrl()} … (free servers may take ~30s to wake)`));
    const refresh = async () => {
      clear(list);
      list.appendChild(h('div', { class: 'empty' }, 'Refreshing…'));
      try {
        const rooms = await fetchRooms();
        clear(list);
        list.appendChild(h('div', { class: 'list-row head' }, h('span', null, 'Room'), h('span', null, 'Mode'), h('span', null, 'Map'), h('span', null, 'Players')));
        if (!rooms.length) list.appendChild(h('div', { class: 'empty' }, 'No public rooms. Create one!'));
        for (const r of rooms) list.appendChild(h('div', { class: 'list-row click', onclick: () => this.startOnline({ kind: 'join', code: r.code }) },
          h('span', null, r.code), h('span', null, MODE_INFO[r.mode]?.name ?? r.mode), h('span', null, getMap(r.mapId).name), h('span', { class: 'mono' }, `${r.humans} / ${r.max}  (${r.players - r.humans} bots)`)));
      } catch {
        clear(list);
        list.appendChild(h('div', { class: 'empty' }, 'Server unreachable. It may be asleep or offline — try Refresh, or play offline.'));
      }
    };
    setTimeout(refresh, 0);
    return h('div', { class: 'screen scrim' }, h('div', { class: 'panel scroll', style: 'height:100%;width:100%' },
      this.crumb('Server Browser'),
      h('div', { class: 'row' }, h('div', { class: 'h1 grow' }, 'Server Browser'), h('button', { class: 'btn small', onclick: refresh }, 'Refresh')),
      h('div', { style: 'height:20px' }),
      list,
    ));
  }

  private privateMenu(): HTMLElement {
    const o = this.onlineCfg;
    if (!getMap(o.mapId).modes.includes(o.mode)) o.mapId = Object.values(MAPS).find((m) => m.modes.includes(o.mode))!.id;
    const code = h('input', { type: 'text', placeholder: 'ROOM CODE', maxLength: 5, style: 'width:160px;text-transform:uppercase' }) as HTMLInputElement;
    return h('div', { class: 'screen scrim' }, h('div', { class: 'panel scroll', style: 'height:100%;width:100%' },
      this.crumb('Private Match'),
      h('div', { class: 'h1' }, 'Private Match'),
      h('div', { class: 'h2' }, 'Join with a code'),
      h('div', { class: 'row' }, code, h('button', { class: 'btn accent', onclick: () => code.value.trim().length >= 4 && this.startOnline({ kind: 'join', code: code.value.trim().toUpperCase() }) }, 'Join')),
      h('div', { class: 'h2' }, 'Create a room'),
      h('div', { style: 'max-width:760px' },
        h('div', { class: 'field' }, h('label', null, 'Mode'), this.seg([['ffa', 'Free for All'], ['tdm', 'Team DM']], o.mode, (v) => (o.mode = v as ModeId)), h('span')),
        h('div', { class: 'field' }, h('label', null, 'Fill with bots up to'), this.seg([[0, 'None'], [4, '4'], [6, '6'], [8, '8']], o.bots, (v) => (o.bots = v)), h('span')),
        h('div', { class: 'field' }, h('label', null, 'Visibility'), this.seg([[0, 'Private'], [1, 'Public']], o.public ? 1 : 0, (v) => (o.public = v === 1)), h('span')),
      ),
      h('div', { class: 'h2' }, 'Map'),
      this.mapTiles(o.mode, o.mapId, (id) => { o.mapId = id; this.render(); }),
      h('div', { class: 'row', style: 'margin-top:24px' }, h('button', { class: 'btn accent', onclick: () => this.startOnline({ kind: 'create', cfg: { mode: o.mode, mapId: o.mapId, bots: o.bots, botSkill: o.botSkill }, public: o.public }), innerHTML: ICONS.play + '<span>Create room</span>' })),
    ));
  }

  private loadoutMenu(): HTMLElement {
    const bar = (label: string, v: number) => h('div', { class: 'bar' }, h('span', null, label), h('i', null, h('b', { style: `width:${Math.round(Math.max(0.04, Math.min(1, v)) * 100)}%` })));
    const card = (id: WeaponId, slot: 0 | 1) => {
      const d = WEAPONS[id];
      const dps = (d.damage * d.pellets) / d.interval * (d.burstCount ? d.burstCount / (1 + (d.burstCount - 1) * (d.burstInterval ?? 0) / d.interval) : 1);
      return h('button', { class: `wcard${settings.loadout[slot] === id ? ' sel' : ''}`, onclick: () => { settings.loadout[slot] = id; saveSettings(); this.session?.setLoadout(settings.loadout as [WeaponId, WeaponId]); audio.play('switch', 1); this.render(); } },
        h('span', { class: 'wc-cls' }, d.cls), h('span', { class: 'wc-name' }, d.name), h('span', { class: 'wc-blurb' }, d.blurb),
        h('div', { class: 'bars' }, bar('DAMAGE', (d.damage * d.pellets) / 160), bar('FIRE RATE', 0.06 / d.interval), bar('DPS', dps / 420), bar('RANGE', d.falloffEnd / 120), bar('MOBILITY', d.adsMoveSpeed), bar('CONTROL', 1 - Math.min(1, (d.recoil[0][0] * (d.cls === 'SNIPER' ? 0.3 : 1)) / 3.5))));
    };
    return h('div', { class: 'screen scrim-full' }, h('div', { class: 'panel scroll', style: 'height:100%;width:100%' },
      this.crumb('Loadout'),
      h('div', { class: 'h1' }, 'Loadout'),
      this.session ? h('div', { class: 'dim', style: 'margin-top:6px' }, 'Changes apply on your next respawn.') : null,
      h('div', { class: 'h2' }, 'Primary'),
      h('div', { class: 'wgrid' }, ...PRIMARIES.map((w) => card(w, 0))),
      h('div', { class: 'h2' }, 'Sidearm'),
      h('div', { class: 'wgrid' }, ...SECONDARIES.map((w) => card(w, 1))),
    ));
  }

  private profileMenu(): HTMLElement {
    const p = profile;
    const lv = level(p.xp);
    const stat = (label: string, v: string) => h('div', { class: 'stat-c' }, h('label', null, label), h('b', null, v));
    const fav = Object.entries(p.weaponKills).sort((a, b) => b[1] - a[1])[0];
    return h('div', { class: 'screen scrim-full' }, h('div', { class: 'panel scroll', style: 'height:100%;width:100%' },
      this.crumb('Profile'),
      h('div', { class: 'h1' }, settings.playerName),
      h('div', { class: 'lvl' }, h('span', { class: 'lvl-n' }, `LEVEL ${lv.level}`), h('div', { class: 'lvl-bar' }, h('i', { style: `width:${Math.round(lv.progress * 100)}%` })), h('span', { class: 'mono dim', style: 'font-size:11px' }, `${p.xp} XP`)),
      h('div', { class: 'h2' }, 'Career'),
      h('div', { class: 'stats' },
        stat('Matches', String(p.matches)), stat('Wins', String(p.wins)), stat('Kills', String(p.kills)), stat('K / D', (p.kills / Math.max(1, p.deaths)).toFixed(2)),
        stat('Accuracy', p.shots ? `${Math.round((p.hits / p.shots) * 100)}%` : '—'), stat('Headshots', String(p.headshots)),
        stat('Win rate', p.matches ? `${Math.round((p.wins / p.matches) * 100)}%` : '—'), stat('Favourite', fav ? WEAPONS[fav[0] as WeaponId]?.name ?? '—' : '—'),
      ),
      h('div', { class: 'h2' }, 'Time trial records'),
      h('div', { class: 'list' },
        h('div', { class: 'list-row head' }, h('span', null, 'Route'), h('span', null, 'Best'), h('span', null, 'Medal'), h('span', null, 'Date')),
        ...Object.values(MAPS).filter((m) => m.trial).map((m) => {
          const pr = trialPR(m.id);
          return h('div', { class: 'list-row' }, h('span', null, m.name), h('span', { class: 'mono' }, pr ? fmtTime(pr.time) : '—'), h('span', { class: 'mono' }, pr ? medal(pr.time, m) : '—'), h('span', { class: 'mono dim' }, pr ? new Date(pr.date).toLocaleDateString() : '—'));
        })),
    ));
  }

  // ---- settings
  private settingsTab = 'controls';
  private settingsMenu(): HTMLElement {
    const tabs: [string, string][] = [['controls', 'Controls'], ['keys', 'Keybinds'], ['video', 'Video'], ['audio', 'Audio'], ['crosshair', 'Crosshair'], ['touch', 'Touch & Pad'], ['game', 'Gameplay']];
    const body = h('div', { class: 'settings-body scroll' });
    const S = settings as any;
    const apply = () => { saveSettings(); this.hud.applyCrosshair(); this.touch.applyStyle(); };
    const slider = (label: string, key: string, min: number, max: number, step: number, fmt = (v: number) => v.toFixed(2), obj: any = S, after?: () => void) => {
      const val = h('span', { class: 'val' }, fmt(obj[key]));
      const inp = h('input', { type: 'range', min, max, step, value: obj[key] }) as HTMLInputElement;
      inp.addEventListener('input', () => { obj[key] = parseFloat(inp.value); val.textContent = fmt(obj[key]); apply(); after?.(); });
      return h('div', { class: 'field' }, h('label', null, label), inp, val);
    };
    const toggle = (label: string, key: string, obj: any = S, after?: () => void) => {
      const t = h('button', { class: `toggle${obj[key] ? ' on' : ''}` });
      t.addEventListener('click', () => { obj[key] = !obj[key]; t.classList.toggle('on', obj[key]); apply(); after?.(); audio.play('ui_click', 1, 1, 'ui'); });
      return h('div', { class: 'field' }, h('label', null, label), h('span'), t);
    };
    const choice = (label: string, key: string, opts: [any, string][], obj: any = S, after?: () => void) =>
      h('div', { class: 'field' }, h('label', null, label), this.seg(opts, obj[key], (v) => { obj[key] = v; apply(); after?.(); }), h('span'));
    const reQuality = () => {
      this.renderer.applyQuality();
      this.renderer.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true; });
    };
    switch (this.settingsTab) {
      case 'controls':
        body.append(
          slider('Mouse sensitivity', 'sensitivity', 0.1, 4, 0.01),
          slider('ADS sensitivity', 'adsSensitivity', 0.3, 1.5, 0.01),
          toggle('Invert Y', 'invertY'), toggle('Raw mouse input', 'rawInput'),
          toggle('Auto sprint', 'autoSprint'), toggle('Toggle sprint', 'toggleSprint'), toggle('Toggle crouch', 'toggleCrouch'), toggle('Toggle aim', 'toggleAds'),
        );
        break;
      case 'keys': {
        const names: [keyof Keybinds, string][] = [['forward', 'Forward'], ['back', 'Back'], ['left', 'Left'], ['right', 'Right'], ['jump', 'Jump / double jump'], ['crouch', 'Crouch / slide'], ['sprint', 'Sprint'], ['reload', 'Reload'], ['swap', 'Swap weapon'], ['slot1', 'Primary'], ['slot2', 'Sidearm'], ['use', 'Restart trial'], ['scoreboard', 'Scoreboard']];
        for (const [k, label] of names) {
          const b = h('button', { class: 'keybind' }, settings.keys[k].replace(/^Key|^Digit/, ''));
          b.addEventListener('click', () => {
            b.classList.add('listening'); b.textContent = 'PRESS A KEY';
            const on = (e: KeyboardEvent) => { e.preventDefault(); settings.keys[k] = e.code; saveSettings(); window.removeEventListener('keydown', on, true); this.render(); };
            window.addEventListener('keydown', on, true);
          });
          body.append(h('div', { class: 'field' }, h('label', null, label), h('span'), b));
        }
        body.append(h('div', { class: 'row', style: 'margin-top:16px' }, h('button', { class: 'btn small', onclick: () => { settings.keys = { ...DEFAULT_KEYS }; saveSettings(); this.render(); } }, 'Reset keybinds')));
        body.append(h('div', { class: 'dim', style: 'margin-top:14px;font-size:15px' }, 'Mouse: left fire, right aim. F3 toggles the movement debug overlay. P or Esc pauses.'));
        break;
      }
      case 'video':
        body.append(
          choice('Quality preset', 'quality', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']] as [Quality, string][], S, () => { reQuality(); this.toast('Materials update on next map load'); }),
          slider('Field of view', 'fov', 80, 120, 1, (v) => `${v}°`),
          slider('Render scale', 'renderScale', 0.5, 1.5, 0.05, (v) => `${Math.round(v * 100)}%`, S, reQuality),
          toggle('Dynamic resolution', 'dynamicResolution'),
          choice('Target FPS', 'targetFps', [[60, '60'], [90, '90'], [120, '120'], [144, '144'], [240, '240']]),
          choice('FPS cap', 'fpsCap', [[0, 'Off'], [60, '60'], [144, '144'], [240, '240']]),
          toggle('Shadows', 'shadows', S, reQuality),
          toggle('View bob', 'viewBob'), toggle('Speed FOV kick', 'speedFov'),
          toggle('Show FPS', 'showFps'), toggle('Show ping', 'showPing'), toggle('Show speed', 'showSpeed'),
        );
        break;
      case 'audio':
        body.append(slider('Master', 'masterVolume', 0, 1, 0.01, (v) => `${Math.round(v * 100)}`), slider('Effects', 'sfxVolume', 0, 1, 0.01, (v) => `${Math.round(v * 100)}`), slider('Hit & kill sounds', 'hitSoundVolume', 0, 1, 0.01, (v) => `${Math.round(v * 100)}`));
        break;
      case 'crosshair': {
        const C = settings.crosshair as any;
        const preview = h('div', { class: 'xh-preview' });
        const updPrev = () => {
          clear(preview);
          const x = h('div', { class: 'xhair' }, h('i', { class: 'xl t' }), h('i', { class: 'xl b' }), h('i', { class: 'xl l' }), h('i', { class: 'xl r' }), h('i', { class: 'xdot' }), h('i', { class: 'xcircle' }));
          x.style.cssText = `left:60px;top:60px;--xc:${C.color};--xlen:${C.size}px;--xth:${C.thickness}px;--xo:${C.outline ? 1 : 0};--xgap:${C.gap}px;opacity:${C.opacity}`;
          x.dataset.style = C.style; x.classList.toggle('with-dot', C.dot || C.style === 'dot');
          preview.appendChild(x);
        };
        updPrev();
        const colors = ['#c6ff2e', '#3fe0ff', '#ffffff', '#ff4a3d', '#ffb13b', '#ff5cf0'];
        body.append(
          h('div', { class: 'row', style: 'margin:10px 0' }, preview),
          choice('Style', 'style', [['cross', 'Cross'], ['dot', 'Dot'], ['circle', 'Circle'], ['chevron', 'T']], C, updPrev),
          h('div', { class: 'field' }, h('label', null, 'Color'), h('div', { class: 'row' }, ...colors.map((c) => h('button', { style: `width:26px;height:26px;background:${c};outline:${C.color === c ? '2px solid #fff' : 'none'};outline-offset:2px`, onclick: () => { C.color = c; apply(); this.render(); } }))), h('span')),
          slider('Length', 'size', 2, 20, 1, (v) => `${v}`, C, updPrev), slider('Gap', 'gap', 0, 16, 1, (v) => `${v}`, C, updPrev), slider('Thickness', 'thickness', 1, 5, 1, (v) => `${v}`, C, updPrev),
          slider('Opacity', 'opacity', 0.2, 1, 0.05, (v) => v.toFixed(2), C, updPrev),
          toggle('Outline', 'outline', C, updPrev), toggle('Center dot', 'dot', C, updPrev), toggle('Dynamic spread', 'dynamic', C),
        );
        break;
      }
      case 'touch':
        body.append(
          slider('Touch look sensitivity', 'touchSensitivity', 0.2, 3, 0.05),
          slider('Button size', 'touchScale', 0.6, 1.6, 0.05),
          slider('Button opacity', 'touchOpacity', 0.1, 1, 0.05),
          toggle('Gyro aiming', 'gyro'), slider('Gyro sensitivity', 'gyroSensitivity', 0.2, 3, 0.05),
          toggle('Aim assist (touch & controller)', 'aimAssist'),
          slider('Controller sensitivity', 'padSensitivity', 0.2, 3, 0.05), slider('Stick deadzone', 'padDeadzone', 0.02, 0.4, 0.01),
          h('div', { class: 'row', style: 'margin-top:16px' }, h('button', { class: 'btn small', onclick: () => { this.hideUi(); this.touch.startEditing(() => { this.stack = [this.mainMenu, this.settingsMenu]; this.render(); }); } }, 'Edit touch layout')),
        );
        break;
      case 'game': {
        const name = h('input', { type: 'text', value: settings.playerName, maxLength: 16 }) as HTMLInputElement;
        name.addEventListener('change', () => { settings.playerName = name.value.replace(/[^\p{L}\p{N} _\-.]/gu, '').slice(0, 16) || settings.playerName; saveSettings(); });
        body.append(
          h('div', { class: 'field' }, h('label', null, 'Callsign'), name, h('span')),
          toggle('Damage numbers', 'damageNumbers'), toggle('Reduce motion', 'reduceMotion'),
          h('div', { class: 'row', style: 'margin-top:20px' }, h('button', { class: 'btn small', onclick: () => { resetSettings(); this.hud.applyCrosshair(); this.render(); } }, 'Reset all settings')),
        );
        break;
      }
    }
    return h('div', { class: 'screen scrim-full' }, h('div', { class: 'panel', style: 'height:100%;width:100%' },
      this.crumb('Settings'),
      h('div', { class: 'h1' }, 'Settings'),
      h('div', { class: 'tabs' }, ...tabs.map(([id, label]) => h('button', { class: this.settingsTab === id ? 'on' : '', onclick: () => { this.settingsTab = id; this.render(); } }, label))),
      body,
    ));
  }

  private pauseMenu(): HTMLElement {
    const s = this.session!;
    const navBtn = (label: string, fn: () => void, primary = false) => h('button', { class: `nav-btn${primary ? ' primary' : ''}`, onclick: () => { audio.play('ui_click', 1, 1, 'ui'); fn(); } }, label);
    const code = s.t.roomCode;
    return h('div', { class: 'screen scrim' }, h('div', { class: 'panel', style: 'height:100%' },
      h('div', { class: 'brand' }, h('div', { class: 'logo', style: 'font-size:40px' }, 'PAUSED'), h('div', { class: 'logo-sub' }, `${s.t.map.name.toUpperCase()} · ${MODE_INFO[s.t.cfg.mode].name.toUpperCase()}`)),
      code ? h('div', { class: 'row', style: 'margin:-30px 0 24px' }, h('span', { class: 'mono dim', style: 'font-size:12px' }, 'ROOM'), h('span', { class: 'mono', style: 'font-size:22px;letter-spacing:.2em;color:var(--accent)' }, code),
        h('button', { class: 'btn small', onclick: () => { navigator.clipboard?.writeText(`${location.origin}${location.pathname}?room=${code}`); this.toast('Invite link copied'); } }, 'Copy invite')) : null,
      h('div', { class: 'nav' },
        navBtn('Resume', () => this.togglePause(false), true),
        navBtn('Loadout', () => this.go(this.loadoutMenu)),
        navBtn('Settings', () => this.go(this.settingsMenu)),
        s.t.kind === 'local' && s.t.cfg.mode !== 'range' ? navBtn(s.t.cfg.mode === 'trial' ? 'Restart run' : 'Restart match', () => { if (s.t.cfg.mode === 'trial') { this.togglePause(false); s.restartTrial(); } else this.restartLocal(); }) : null,
        navBtn('Leave', () => this.leave()),
      ),
      h('div', { class: 'menu-foot' }, h('span', null, IS_TOUCH ? '' : 'ESC  RESUME')),
    ));
  }

  private endMenu(): HTMLElement {
    const r = this.lastResult!;
    const tdm = r.mode === 'tdm';
    const title = r.won ? 'VICTORY' : tdm && r.teamScores[0] === r.teamScores[1] ? 'DRAW' : 'DEFEAT';
    return h('div', { class: 'screen scrim-full' }, h('div', { class: 'end' },
      h('div', { class: `end-res${r.won ? ' win' : ''}` }, title),
      h('div', { class: 'end-sub' }, `${r.mapName} · ${MODE_INFO[r.mode].name} · ${tdm ? `${r.teamScores[r.myTeam]} – ${r.teamScores[1 - r.myTeam]}` : `#${r.placement} · Winner ${r.winnerName}`}`),
      h('div', { class: 'stats' },
        h('div', { class: 'stat-c' }, h('label', null, 'Kills'), h('b', null, String(r.kills))),
        h('div', { class: 'stat-c' }, h('label', null, 'Deaths'), h('b', null, String(r.deaths))),
        h('div', { class: 'stat-c' }, h('label', null, 'Accuracy'), h('b', null, `${Math.round(r.accuracy * 100)}%`)),
        h('div', { class: 'stat-c' }, h('label', null, 'Headshots'), h('b', null, String(r.headshots))),
      ),
      h('div', { class: 'list', style: 'margin-top:22px' },
        h('div', { class: 'list-row head' }, h('span', null, 'Player'), h('span', null, 'Kills'), h('span', null, 'Deaths'), h('span', null, 'Score')),
        ...r.roster.slice(0, 8).map((e) => h('div', { class: 'list-row', style: e.name === settings.playerName ? 'color:var(--accent)' : tdm ? `color:${e.team === r.myTeam ? 'var(--friend)' : 'var(--enemy)'}` : '' },
          h('span', null, e.name), h('span', { class: 'mono' }, String(e.kills)), h('span', { class: 'mono' }, String(e.deaths)), h('span', { class: 'mono' }, String(e.score))))),
      h('div', { class: 'row', style: 'margin-top:26px' },
        this.session?.t.kind === 'local' ? h('button', { class: 'btn accent', onclick: () => this.restartLocal() }, 'Play again') : h('span', { class: 'mono dim', style: 'font-size:12px' }, 'NEXT MATCH STARTS SHORTLY…'),
        this.session?.t.kind === 'online' ? h('button', { class: 'btn accent', onclick: () => { this.hideUi(); this.input.lock(); } }, 'Stay') : null,
        h('button', { class: 'btn', onclick: () => this.leave() }, 'Main menu')),
    ));
  }

  // ------------------------------------------------------------ match lifecycle
  private startLocal(cfg: MatchConfig) {
    const map = getMap(cfg.mapId);
    const t = new LocalTransport(map, cfg, settings.playerName, settings.loadout as [WeaponId, WeaponId]);
    this.lastMatch = { kind: 'local', cfg };
    this.beginSession(t);
  }

  private restartLocal() {
    if (!this.lastMatch) return;
    this.endSession();
    this.startLocal(this.lastMatch.cfg);
  }

  private async startOnline(req: JoinRequest) {
    const status = h('div', { class: 'mono', style: 'font-size:13px;color:var(--accent);letter-spacing:.1em' }, 'CONNECTING…');
    const overlay = h('div', { class: 'screen scrim-full', style: 'display:grid;place-items:center' }, h('div', { style: 'text-align:center' }, h('div', { class: 'h1' }, 'Online'), h('div', { style: 'height:12px' }), status,
      h('div', { class: 'dim', style: 'margin-top:10px;font-size:15px' }, serverUrl())));
    clear(this.ui); this.ui.appendChild(overlay);
    try {
      const t = await connectOnline(settings.playerName, settings.loadout as [WeaponId, WeaponId], req, (s) => (status.textContent = s.toUpperCase()));
      this.lastMatch = null;
      t.onDisconnect = (reason) => { if (this.session?.t === t) { this.endSession(); this.home(); this.toast(reason); } };
      this.beginSession(t);
      if (req.kind === 'create') this.toast(`Room ${t.roomCode} — share the code or the invite link`, 5000);
    } catch (e: any) {
      this.render();
      this.toast(e?.message ?? 'Connection failed', 4000);
    }
  }

  private beginSession(t: Transport) {
    this.backdrop.dispose();
    this.hideUi();
    const s = new GameSession(this.renderer, this.input, this.hud, t);
    this.session = s;
    s.onEnd = (r) => {
      this.lastResult = r;
      this.input.unlock();
      this.input.enabled = false;
      this.hud.showBoard(false);
      this.stack = [this.endMenu];
      this.render();
      if (t.kind === 'online') {
        // match restarts on the server after intermission
        const check = setInterval(() => { if (!this.session || this.session.t !== t) { clearInterval(check); return; } if (!this.session.ended) { clearInterval(check); this.hideUi(); this.input.enabled = true; } }, 500);
      }
    };
    this.hud.show(true);
    this.touch.show(IS_TOUCH);
    this.touch.setModeButtons(t.cfg.mode);
    document.body.classList.add('ingame');
    this.input.enabled = true;
    this.input.lock();
    if (t.cfg.mode === 'range' && !settings.tutorialSeen) { this.hud.banner('TARGETS LEFT · MOVEMENT COURSE RIGHT', 4000); settings.tutorialSeen = true; saveSettings(); }
    if (t.cfg.mode === 'trial') this.hud.banner('MOVE TO START · F TO RESET', 2500);
  }

  private endSession() {
    if (!this.session) return;
    this.session.dispose();
    this.session = null;
    this.hud.show(false);
    this.hud.showBoard(false);
    this.touch.show(false);
    this.input.unlock();
    this.input.enabled = false;
    this.input.resetToggles();
    document.body.classList.remove('ingame');
  }

  private leave() {
    this.endSession();
    this.backdrop.load(MAPS.urban ?? Object.values(MAPS)[0]);
    this.home();
  }

  private togglePause(force?: boolean) {
    const s = this.session;
    if (!s || s.ended) return;
    const pause = force ?? !s.paused;
    if (pause === s.paused && this.stack.length) return;
    // offline matches freeze; online keeps running underneath
    s.setPaused(pause);
    if (pause) {
      this.input.unlock();
      this.stack = [this.pauseMenu];
      this.render();
      this.touch.show(false);
    } else {
      this.hideUi();
      this.touch.show(IS_TOUCH);
      this.input.lock();
    }
  }
}

function medal(t: number, m: MapDef): string {
  if (!m.trial) return '';
  return t <= m.trial.gold ? 'GOLD' : t <= m.trial.silver ? 'SILVER' : t <= m.trial.bronze ? 'BRONZE' : '—';
}
