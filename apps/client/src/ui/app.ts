import * as THREE from 'three';
import {
  sanitizeName, type RaceFormat, ROYALE_MAP, ROYALE_SECONDS, ROYALE_MAX, MAPS, getMap, MatchConfig, ModeId, WEAPONS, PRIMARIES, SECONDARIES, WeaponId, BotSkill,
  FINISHES, SKINS, WEAPON_PRICES, WEAPON_IDS, EMOTES, FLUX_SKINS, BLADE_MODELS, bladeModel, bladeFinish, CrateId, ArtKind, PROFILE_ART,
} from '@vr/shared';
import { Renderer } from '../engine/renderer';
import { Input } from '../input/input';
import { keyLabel, settings, onSettings, saveSettings, resetSettings, IS_TOUCH, Quality, DEFAULT_KEYS, Keybinds, TEAM_PRESETS } from '../engine/settings';
import { RISKY_KEYS } from '../input/input';
import { WeaponPreview } from './preview';
import { MenuNavigator } from './gamepadNav';
import { Inventory } from './inventory';
import { raceLabel, raceRoom } from './races';
import { coursePicker, trialFinish } from './trials';
import { medal } from './trialHud';
import { Hud } from './hud';
import { matchOutcome, resultsScreen } from './results';
import { TouchControls } from './touch';
import { GameSession, MatchResult, type ChestPickup } from '../game/session';
import { LocalTransport } from '../net/local';
import { connectOnline, fetchRooms, serverUrl, JoinRequest } from '../net/online';
import { Transport } from '../net/transport';
import { audio } from '../audio/audio';
import { h, clear, fmtTime } from './dom';
import { ICONS } from './icons';
import { profile, level, trialPR, saveProfile, selectArt } from '../game/profile';
import { FrameProfiler } from '../engine/bench';
import { artUrl, lobbyRunner } from '../render/thumbs';
import { preloadWeapons } from '../render/models';
import { emoteIcon } from './emoteIcons';
import { wallet, ownedLoadout, equipBlade, equipEmote, onWallet, owns, buy, price, equipFinish, equipSkin, equippedFinish, weaponUnlocked, ItemKind, clearResetNotice } from '../game/shop';
import { finishSwatch } from '../render/finish';
import { wallpaper, WALLPAPER_DESCRIPTIONS } from './wallpaper';
import { storefront, shopScroll, openCrateOverlay, crateLabel, itemArt, StoreHooks } from './store';
import { account } from '../game/account';
import { accountPanel } from './accountPanel';

const VERSION = '2.0.0';
const RESULTS_DELAY_MS = 2000;
const LINUX_FIREFOX = /firefox/i.test(navigator.userAgent) && /linux/i.test(navigator.userAgent) && !/android/i.test(navigator.userAgent);
type Screen = () => HTMLElement;

const MODE_INFO: Record<string, { name: string; desc: string; icon: string }> = {
  royale: { name: 'Battle Royale', desc: 'One life. Stay inside the storm circle. Last runner wins.', icon: ICONS.target },
  ffa: { name: 'Free for All', desc: 'Everyone for themselves. First to the score limit wins.', icon: ICONS.target },
  tdm: { name: 'Team Deathmatch', desc: 'Two squads of runners. Pool kills with your team.', icon: ICONS.user },
  duel: { name: '1v1 Duel', desc: 'Rounds, one life each. First to the round limit wins.', icon: ICONS.duel },
  trial: { name: 'Time Trials', desc: 'Checkpoint runs. Chase your ghost and personal records.', icon: ICONS.timer },
  range: { name: 'Practice Range', desc: 'Targets at marked distances and a full movement course.', icon: ICONS.gun },
};

const MAP_KIND: Record<string, string> = { sunscar: 'DESERT EXPANSE', timberfall: 'FOREST VALLEY', caldera: 'ALPINE VALLEY', urban: 'URBAN DISTRICT', industrial: 'INDUSTRIAL COMPLEX', arena: 'FUTURISTIC ARENA', range: 'TRAINING', crucible: 'DUEL ARENA', afterglow: 'SKY STATION', sunfall: 'HILLTOP GARDENS', orbit: 'LOW GRAVITY', riptide: 'SHIPWRECK LAGOON' };
type BotMode = 'ffa' | 'tdm' | 'duel';
const RARITY_COLOR: Record<string, string> = { common: '#9aa0a8', rare: '#7a9cc0', epic: '#b48ad6', legendary: '#e0a84a' };


export class App {
  readonly renderer: Renderer;
  readonly input: Input;
  readonly hud: Hud;
  readonly touch: TouchControls;
  private ui: HTMLElement;
  private session: GameSession | null = null;
  private stack: Screen[] = [];
  private last = performance.now();
  private lastFrame = 0;
  private pendingOffline: MatchConfig = { mode: 'ffa', mapId: 'urban', scoreLimit: 25, timeLimit: 480, bots: 5, botSkill: 1 };
  private onlineCfg = this.savedSetup('room', { mode: 'ffa' as ModeId, mapId: 'urban', bots: 4, public: false, botSkill: 1 as BotSkill });
  private lastResult: MatchResult | null = null;
  private nav: MenuNavigator;
  private profiler: FrameProfiler | null = null;

  /**
   * Benchmark: runs an offline bot match on `mapId` with the camera flying the map's menu path,
   * and reports CPU (sim+render submit) and GPU frame times. Used for before/after comparisons.
   */
  async bench(mapId: string, seconds = 12, quality?: string) {
    if (quality) { (settings as any).quality = quality; saveSettings(); this.renderer.applyQuality(); }
    const prevDyn = settings.dynamicResolution; settings.dynamicResolution = false; this.renderer.applyQuality();
    this.startLocal({ mode: 'ffa', mapId, scoreLimit: 999, timeLimit: 999, bots: 7, botSkill: 1 });
    this.resumeNow();
    const s = this.session!;
    const path = s.t.map.menuCam ?? [[0, 10, 0, 1, 10, 1]];
    await new Promise((r) => setTimeout(r, 1500));
    this.profiler = new FrameProfiler(this.renderer);
    const sim = s.t.sim!;
    const me = sim.players.get(s.t.localId)!;
    const t0 = performance.now();
    let frames = 0;
    await new Promise<void>((res) => {
      const step = () => {
        const k = ((performance.now() - t0) / (seconds * 1000)) * path.length;
        const i = Math.floor(k) % path.length, f = k - Math.floor(k);
        const a = path[i], b = path[(i + 1) % path.length];
        me.mv.pos.x = a[0] + (b[0] - a[0]) * f; me.mv.pos.y = a[1] + (b[1] - a[1]) * f - 1.6; me.mv.pos.z = a[2] + (b[2] - a[2]) * f;
        me.mv.vel.x = me.mv.vel.y = me.mv.vel.z = 0; me.protectT = 99;
        s.viewYaw = Math.atan2(-(a[3] - a[0]), -(a[5] - a[2]));
        frames++;
        if (performance.now() - t0 < seconds * 1000) requestAnimationFrame(step); else res();
      };
      requestAnimationFrame(step);
    });
    const out = { map: mapId, quality: settings.quality, frames, fps: Math.round(frames / seconds), cpu: FrameProfiler.stats(this.profiler.cpu), gpu: FrameProfiler.stats(this.profiler.gpu), gpuTimer: this.profiler.supported, calls: this.renderer.info.calls, tris: this.renderer.info.tris, size: [innerWidth, innerHeight, this.renderer.gl.getPixelRatio()] };
    this.profiler = null;
    settings.dynamicResolution = prevDyn; saveSettings();
    this.leave();
    return out;
  }
  private lastMatch: { kind: 'local'; cfg: MatchConfig } | null = null;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.renderer = new Renderer(canvas);
    this.input = new Input(canvas);
    this.hud = new Hud(document.body);
    this.touch = new TouchControls(this.input, document.body);
    this.ui = uiRoot;
    const checkLoadout = () => {
      const owned=ownedLoadout(settings.loadout);
      if (owned.some((id,i)=>settings.loadout[i]!==id)) {
        settings.loadout=owned;
        saveSettings();
      }
    };
    checkLoadout();
    onSettings(checkLoadout);
    account.onNotice = (msg) => {
      this.toast(msg, 5000);
      account.onProgressLoaded();
    };
    account.onProgressLoaded = () => {
      const cur = this.stack.at(-1);
      if (cur === this.mainMenu || cur === this.profileMenu || cur === this.catalogMenu || cur === this.shopMenu || cur === this.loadoutMenu) this.render();
    };
    onWallet(() => {
      checkLoadout();
      const current = this.stack.at(-1);
      if (current === this.mainMenu || current === this.creditMenu) this.render();
      else this.ui.querySelectorAll('.chip .cr, .shop-cr b').forEach(el => { el.textContent = wallet.credits.toLocaleString(); });
    });
    window.addEventListener('storage', e => {
      if (e.key === 'vr.shop.v1' && this.stack.at(-1) === this.catalogMenu) { this.shopConfirm = null; this.render(); }
    });
    this.nav = new MenuNavigator(uiRoot);
    this.nav.onPadInput = () => { if (!IS_TOUCH) this.input.device = 'pad'; };
    uiRoot.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') this.input.device = 'kbm'; });
    this.applyUiScale();
    this.nav.onBack = () => {
      // B skips the opening or dismisses the prize without leaving the shop.
      const crate = document.querySelector('.crate-overlay');
      if (crate) { crate.querySelector<HTMLElement>('[data-id=crate-close], [data-id=crate-done], [data-id=crate-skip]')?.click(); return; }
      if (this.inventory) this.closeInventory();
      else if (this.connecting) this.connecting.abort();
      else this.back();
    };
    this.hud.onSlot = i => { if (this.input.enabled) this.session?.selectSlot(i); };
    this.input.onScroll = step => this.session?.scroll(step);
    this.input.onWheelMove = (dx, dy) => {
      if (!this.session?.wheelOpen) return false;
      this.session.wheelMove(dx, dy);
      return true;
    };
    this.input.onWheelClick = button => {
      if (!this.session?.wheelOpen) return false;
      this.session.closeWheel(button === 0);
      return true;
    };
    this.input.onAction = (a) => {
      if (a === 'locked' && settings.rawInput && this.input.mouseMode === 'os' && !this.mouseHintShown) {
        this.mouseHintShown = true;
        const match = this.session;
        setTimeout(() => this.session === match && this.hud.notice(LINUX_FIREFOX ? 'Tip: for precise slow mouse aim on Linux, play in Chrome (Settings › Controls)' : 'Raw mouse input unavailable in this browser (Settings › Controls)'), 400);
      }
      if (a === 'locked') this.showClickPrompt(false);
      if (a === 'locked' && this.awaitingLock) { this.awaitingLock = false; this.resumeNow(); return; }
      if (a === 'lock-failed' && this.awaitingLock) { this.showClickPrompt(true); return; }
      if (!this.session) return;
      if (a === 'inventory') { this.inventory ? this.closeInventory() : this.openInventory(); return; }
      if (this.inventory) return;
      if (a === 'pause' && !this.awaitingLock) this.togglePause(true);
      if (a === 'scoreboard-down') this.hud.showBoard(true);
      if (a === 'scoreboard-up') this.hud.showBoard(false);
      if (a === 'debug') this.session.debug = !this.session.debug;
      if (a === 'camera') this.session.toggleCamera();
      if (a === 'inspect') this.session.vm.inspect();
      if (a === 'emote-down') this.session.openWheel();
      if (a === 'emote-up') this.session.releaseWheel();
      if (a === 'chat') this.openChat();
    };
    // number keys pick an emote while the wheel is open (before the game sees them as weapon slots)
    window.addEventListener('keydown', (e) => {
      if (this.inventory && [settings.keys.inventory, settings.keys.use, 'Escape'].includes(e.code)) {
        e.preventDefault(); e.stopImmediatePropagation();
        if (!e.repeat) this.closeInventory();
        return;
      }
      if (!this.session?.wheelOpen) return;
      const m = /^Digit([1-9])$/.exec(e.code);
      if (m) { e.preventDefault(); e.stopImmediatePropagation(); this.session.wheelKey(+m[1] - 1); }
      else if (['Escape', 'Enter', 'ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.code)) {
        e.preventDefault(); e.stopImmediatePropagation();
        if (e.code.startsWith('Arrow')) this.session.scroll(['ArrowLeft', 'ArrowUp'].includes(e.code) ? -1 : 1);
        else this.session.closeWheel(e.code === 'Enter');
      }
    }, true);
    // Protected browser shortcuts (Ctrl+W, Ctrl+T...) can't be blocked by a page; instead ask before leaving a match.
    window.addEventListener('beforeunload', (e) => { if (this.session) { e.preventDefault(); e.returnValue = ''; } });
    document.addEventListener('fullscreenchange', () => this.applyKeyboardLock());
    // switching apps / tabs pauses offline matches (and shows the pause menu on touch)
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.session && !this.session.paused && !this.session.ended) this.togglePause(true); });
    this.touch.onInventory = () => this.openInventory();
    this.touch.onPause = () => this.togglePause(true);
    this.touch.onBoard = (v) => this.hud.showBoard(v);
    this.touch.onChat = () => this.openChat();
    this.touch.onCamera = () => this.session?.toggleCamera();
    this.touch.onInspect = () => this.session?.vm.inspect();
    this.touch.onEmote = () => { if (!this.session) return; this.touch.clearAim(); if (this.session.wheelOpen) this.session.closeWheel(false); else this.session.openWheel(); };
    window.addEventListener('keydown', (e) => {
      if (this.stack[0] === this.trialEndMenu) {
        if (e.code === settings.keys.use && !e.repeat) { e.preventDefault(); this.replayTrial(); }
        else if (e.code === 'Escape') this.browseTrials();
        return;
      }
      if (e.code !== 'Escape' || this.capturingKey) return;
      if (this.stack[0] === this.raceMenu) { this.browseTrials(); return; }
      if (this.connecting) { this.connecting.abort(); return; }
      if (this.awaitingLock) { this.togglePause(true); return; }
      if (this.stack.length > 1) { this.back(); return; }
      if (this.session && this.session.paused && this.stack.length === 1 && this.stack[0] === this.pauseMenu && performance.now() - this.pausedAt > 400) this.requestPlay();
    });
    // unlock audio on first gesture
    const unlock = () => { audio.unlock(); };
    window.addEventListener('pointerdown', unlock, { once: false });
    window.addEventListener('keydown', unlock, { once: false });
    document.body.appendChild(h('div', { class: 'rotate-hint' }, h('div', null, h('b', null, 'ROTATE DEVICE'), h('span', { class: 'dim' }, 'VECTOR RUSH plays in landscape.'))));
    // deep link: ?room=CODE joins a private match
    const room = new URLSearchParams(location.search).get('room');
    this.go(this.mainMenu);
    if (wallet.resetRefund !== undefined) {
      const refund = wallet.resetRefund;
      clearResetNotice();
      this.toast('Loadouts were reset to Kestrel, P9 and the Flux knife. Unlock the rest in the shop.' + (refund ? ` ${refund.toLocaleString()} CR refunded for your guns.` : ''), 9000);
    }
    try { localStorage.setItem('vr.check', '1'); localStorage.removeItem('vr.check'); }
    catch { this.toast('Browser storage unavailable. Changes will only last for this session.', 8000); }
    if (room) this.startOnline({ kind: 'join', code: room.toUpperCase() });
    requestAnimationFrame((t) => this.loop(t));
    setTimeout(preloadWeapons, 800);
  }

  // ------------------------------------------------------------ loop
  private loop(now: number) {
    requestAnimationFrame((t) => this.loop(t));
    if (settings.fpsCap > 0 && now - this.lastFrame < 1000 / settings.fpsCap - 0.5) return;
    this.lastFrame = now;
    const dt = Math.max(0, Math.min(0.1, (now - this.last) / 1000));
    this.last = now;
    if (this.ui.firstChild) this.nav.poll(dt);
    if (!this.session) return;
    this.profiler?.begin();
    this.session.frame(dt);
    if (this.session.t.cfg.race) this.syncRaceRoom(this.session);
    else if (this.session.trialResult && !this.session.paused) this.showTrialFinish();
    if (this.session.wantsInventory) {
      const request = this.session.wantsInventory;
      this.session.wantsInventory = false;
      this.openInventory(request === true ? undefined : request);
    }
    if (this.inventory && !this.session.alive) this.closeInventory();
    this.inventory?.update();
    if (this.session.t.kind === 'online' && this.session.t.cfg.mode === 'royale') this.syncRoyaleLobby(this.session);
    // Resizing clears the WebGL drawing buffer. Draw the new frame before presentation.
    this.renderer.updateDynamicResolution(dt, now / 1000);
    this.renderer.render();
    this.profiler?.end();
  }

  // ------------------------------------------------------------ navigation
  private go(s: Screen) { this.stack.push(s); this.render(); }
  private back() {
    if (this.stack.length > 1) { this.stack.pop(); this.render(); audio.play('ui_click', 1, 0.8, 'ui'); }
    else if (this.session && this.stack[0] === this.pauseMenu) this.requestPlay();
    else if (this.stack[0] === this.trialEndMenu || this.stack[0] === this.raceMenu) this.browseTrials();
  }
  private replace(s: Screen) { this.stack[this.stack.length - 1] = s; this.render(); }
  private home() { this.stack = [this.mainMenu]; this.render(); }
  private render() {
    const shelf = this.ui.querySelector<HTMLElement>('.store-rail');
    if (!this.stack.includes(this.shopMenu)) this.shopOffset = 0;
    else if (shelf) this.shopOffset = shelf.scrollLeft;
    this.preview?.dispose(); this.preview = null;
    clear(this.ui);
    const s = this.stack[this.stack.length - 1];
    if (s) {
      const el = s.call(this);
      this.uiSounds(el);
      this.ui.appendChild(el);
      // keep controller focus usable: focus the first primary control when using a pad
      if (this.input.device === 'pad') { const f = el.querySelector<HTMLElement>('.nav-btn, .tile, .wcard, .back-btn, button'); if (f) this.nav.focus(f); }
    }
  }
  private hideUi() { this.preview?.dispose(); this.preview = null; clear(this.ui); this.stack = []; }

  private inventory?: Inventory;

  private openInventory(chest?: ChestPickup) {
    const s = this.session;
    if (this.inventory || !s?.alive || s.paused || s.ended || s.latest?.phase !== 'live'
      || !s.latest.loot || this.hud.chatting || this.awaitingLock) return;
    s.closeWheel(false);
    s.inventoryOpen = true;
    this.input.enabled = false;
    this.input.unlock();
    this.input.releaseAll();
    this.touch.show(false);
    this.hud.showBoard(false);
    this.inventory = new Inventory(s, slot=>this.closeInventory(slot), chest);
    this.ui.appendChild(this.inventory.root);
    if (this.input.device==='pad') this.nav.focus(this.inventory.root.querySelector<HTMLElement>('.inv-close')!);
  }

  private closeInventory(slot?:number) {
    const s = this.session;
    if (!this.inventory || !s) return;
    this.inventory.root.remove();
    this.inventory = undefined;
    s.inventoryOpen = false;
    if (slot !== undefined) s.selectSlot(slot);
    if (!s.ended && !s.paused) {
      // The match never paused. Restore keys immediately, even while the browser captures the mouse.
      this.resumeNow();
      if (!IS_TOUCH && this.input.device === 'kbm') void this.input.lock().then(locked => {
        if (!locked && this.session === s && !this.inventory && !s.paused && !s.ended) this.showClickPrompt(true);
      });
    }
  }

  /** Open the chat box (game input pauses while typing). */
  private openChat() {
    const s = this.session;
    if (!s || this.hud.chatting || s.paused) return;
    s.closeWheel(false);
    const wasLocked = !!document.pointerLockElement;
    this.input.enabled = false;
    this.input.releaseAll();
    this.hud.openChat((text) => this.session?.t.chat(text), () => {
      if (this.session && !this.session.ended && !this.session.paused && this.stack.length === 0) {
        this.input.enabled = true;
        // Esc in the chat box also releases the mouse in the browser: take it back
        if (!IS_TOUCH && wasLocked && !document.pointerLockElement) this.requestPlay();
      }
      this.input.releaseAll();
    });
  }

  private toast(msg: string, ms = 2600) {
    const t = h('div', { class: 'toast' }, msg);
    document.body.appendChild(t);
    setTimeout(() => t.remove(), ms);
  }

  /** Standard submenu shell: top bar with a prominent Back button (Esc / B), title and player chip. */
  private sub(title: string, crumbs: string, ...content: (Node | null | false)[]): HTMLElement {
    const lv = level(profile.xp);
    return h('div', { class: 'screen scrim-full' },
      h('div', { class: 'topbar' },
        h('button', { class: 'back-btn', onclick: () => this.back(), 'aria-label': 'Back', innerHTML: `${ICONS.back}<span>Back</span><kbd>ESC</kbd>` }),
        h('div', null, h('div', { class: 'crumbs' }, crumbs), h('div', { class: 'title' }, title)),
        h('div', { class: 'spacer' }),
        h('div', { class: 'chip' }, h('img', { class: 'chip-portrait', src: artUrl('portrait', profile.portrait), alt: '' }), h('span', null, 'RUNNER'), h('b', null, settings.playerName.toUpperCase()), h('span', null, 'LV'), h('b', null, String(lv.level)), h('button', { class: 'cr-link', title: 'How to earn credits', onclick: () => this.openCredits() }, 'CR ', h('b', { class: 'cr' }, wallet.credits.toLocaleString()), ' ?'))),
      h('div', { class: 'body' }, ...content.filter(Boolean) as Node[]),
    );
  }

  // ------------------------------------------------------------ screens
  private previousVolume = 0.8;
  private mainMenu(): HTMLElement {
    const lv = level(profile.xp);
    const icon = (svg: string) => h('i', { 'aria-hidden': 'true', innerHTML: svg });
    const navBtn = (svg: string, label: string, screen: Screen, primary = false) =>
      h('button', { class: 'nav-btn' + (primary ? ' primary' : ''), onclick: () => {
        audio.play('ui_click', 1, 1, 'ui'); this.go(screen);
      } }, icon(svg), h('span', null, label), icon(ICONS.arrow));
    const sound = h('button', { class: 'utility', onclick: () => {
      if (settings.masterVolume) { this.previousVolume = settings.masterVolume; settings.masterVolume = 0; }
      else settings.masterVolume = this.previousVolume;
      saveSettings();
      updateSound();
    } });
    const updateSound = () => {
      sound.innerHTML = settings.masterVolume ? ICONS.volume : ICONS.mute;
      sound.setAttribute('aria-label', sound.title = settings.masterVolume ? 'Mute audio' : 'Unmute audio');
    };
    updateSound();
    const gun = ownedLoadout(settings.loadout)[profile.lobbySlot];
    const hero = h('div', { class: 'lobby-runner', 'aria-hidden': 'true' });
    lobbyRunner(wallet.skin, gun, equippedFinish(gun)).then(canvas => {
      if (hero.isConnected) hero.append(canvas);
    }).catch(error => console.warn('Lobby preview unavailable', error));
    return h('div', { class: 'screen lobby' }, wallpaper(profile.background), hero,
      h('div', { class: 'lobby-stack' },
        h('img', { class: 'wordmark', src: import.meta.env.BASE_URL + 'wordmark.svg', alt: 'Vector Rush' }),
        h('nav', { class: 'lobby-nav', 'aria-label': 'Main menu' },
          navBtn(ICONS.play, 'Play', this.playMenu, true),
          navBtn(ICONS.layers, 'Loadout', this.loadoutMenu),
          navBtn(ICONS.bag, 'Shop', this.shopMenu),
          navBtn(ICONS.user, 'Profile', this.profileMenu),
          navBtn(ICONS.sliders, 'Settings', this.settingsMenu))),
      h('div', { class: 'account' },
        h('button', { class: 'balance', title: 'How to earn credits', onclick: () => this.openCredits() },
          icon(ICONS.credit), wallet.credits.toLocaleString(), h('small', null, 'CR')),
        h('button', { class: 'identity', onclick: () => this.go(this.profileMenu) },
          h('img', { class: 'portrait', src: artUrl('portrait', profile.portrait), alt: '' }),
          h('span', null, h('b', null, settings.playerName,
            account.signedIn && h('i', { class: 'acct-mark', title: `Signed in as ${account.name}`, 'aria-label': 'Signed in', innerHTML: ICONS.cloud })),
            h('small', null, 'LVL ' + lv.level,
            h('i', { class: 'level-line', style: `--xp:${lv.progress * 100}%` }))))),
      h('div', { class: 'lobby-footer' },
        h('div', { class: 'menu-keys' }, IS_TOUCH ? 'TOUCH CONTROLS' : [
          h('kbd', null, '↑'), h('kbd', null, '↓'), 'Navigate', h('kbd', null, 'Enter'), 'Select']),
        h('span', { class: 'build' }, 'v' + VERSION),
        sound,
        document.fullscreenEnabled && h('button', { class: 'utility', onclick: () => this.toggleFullscreen(), 'aria-label': 'Toggle fullscreen', title: 'Toggle fullscreen', innerHTML: ICONS.expand })));
  }

  private playMenu(): HTMLElement {
    const pick = (fn: () => void) => () => { audio.play('ui_click', 1, 1, 'ui'); fn(); };
    const feature = (name: string, desc: string, meta: string, cover: string, icon: string, fn: () => void, hot = false) =>
      h('button', { class: 'tile play-card' + (hot ? ' hot' : ''), style: this.mapCover(cover), onclick: pick(fn) },
        h('span', { class: 't-meta' }, meta), h('span', { class: 't-ico', innerHTML: icon }),
        h('span', { class: 't-name' }, name), h('span', { class: 't-desc' }, desc));
    const option = (name: string, desc: string, icon: string, fn: () => void) =>
      h('button', { class: 'tile play-option', onclick: pick(fn) },
        h('span', { class: 't-ico', innerHTML: icon }),
        h('span', { class: 'play-text' }, h('span', { class: 't-name' }, name), h('span', { class: 't-desc' }, desc)),
        h('i', { 'aria-hidden': 'true', innerHTML: ICONS.arrow }));
    return this.sub('Play', 'Main / Play',
      h('div', { class: 'play-cards' },
        feature('Quick Match', 'Jump into the busiest online match.', 'ONLINE', 'urban', ICONS.play, () => this.startOnline({ kind: 'quick' }), true),
        feature('Battle Royale', 'Loot chests, outrun the storm, last one standing.', 'UP TO 25 · ONE LIFE', 'sunscar', ICONS.target, () => this.go(this.royaleMenu)),
        feature('Quick 1v1', 'Face a real opponent. First to five rounds.', 'ONLINE', 'crucible', ICONS.duel, () => this.startOnline({ kind: 'quick', mode: 'duel' }))),
      h('div', { class: 'play-options' },
        option('Vs Bots', 'Free for All, Team Deathmatch or 1v1 offline', ICONS.bot, () => this.selectMode(this.botMode)),
        option('With Friends', 'Room codes, private matches and public rooms', ICONS.user, () => this.go(this.privateMenu)),
        option('Time Trials', 'Solo records, 1v1 and multiplayer races', ICONS.timer, () => this.go(this.trialsMenu)),
        option('Practice', 'Targets and movement training', ICONS.gun, () => this.go(this.practiceMenu))),
    );
  }

  private mapTiles(mode: ModeId, sel: string, pick: (id: string) => void) {
    const maps = Object.values(MAPS).filter((m) => m.modes.includes(mode));
    return h('div', { class: 'tiles' }, ...maps.map((m, i) => {
      const meta = m.court ? m.court.map(n => 2 * n).join(' × ') + ' M' : m.royale ? 2 * m.royale.half + ' M' : MAP_KIND[m.id] ?? '';
      return h('button', { class: `tile map-card${m.id === sel ? ' sel' : ''}`, onclick: () => { audio.play('ui_click', 1, 1, 'ui'); pick(m.id); } },
        h('img', { alt: '', src: import.meta.env.BASE_URL + 'maps/' + m.id + '.webp' }),
        h('span', { class: 't-ix' }, String(i + 1).padStart(2, '0')), h('span', { class: 't-name' }, m.name), h('span', { class: 't-desc' }, m.tagline), h('span', { class: 't-meta' }, meta));
    }));
  }

  private seg<T extends string | number>(opts: [T, string][], cur: T, set: (v: T) => void) {
    const el = h('div', { class: 'seg' });
    for (const [v, label] of opts) el.appendChild(h('button', { class: v === cur ? 'on' : '', onclick: () => { set(v); audio.play('ui_click', 1, 1, 'ui'); this.render(); } }, label));
    return el;
  }

  private savedSetup<T extends { mode: ModeId; mapId: string }>(key: string, defaults: T): T {
    try {
      const saved = JSON.parse(localStorage.getItem('vr.setup.' + key) ?? 'null');
      if (saved && ['ffa', 'tdm', 'duel', 'royale'].includes(saved.mode) && MAPS[saved.mapId]?.modes.includes(saved.mode)) {
        for (const k of Object.keys(defaults) as (keyof T)[]) {
          if (typeof saved[k] === typeof defaults[k]) defaults[k] = saved[k];
        }
      }
    } catch { /* use defaults */ }
    return defaults;
  }

  private saveSetup(key: string, setup: object) {
    try { localStorage.setItem('vr.setup.' + key, JSON.stringify(setup)); } catch { /* storage disabled */ }
  }

  /** The bot-match mode picked last, so Vs Bots opens where the player left it. */
  private botMode: BotMode = (() => {
    try { const m = localStorage.getItem('vr.setup.botMode'); if (m === 'ffa' || m === 'tdm' || m === 'duel') return m; } catch { /* storage disabled */ }
    return 'ffa';
  })();

  /** Load the saved setup for a bot-match mode (each mode keeps its own map and options). */
  private botSetup(mode: BotMode) {
    this.botMode = mode;
    try { localStorage.setItem('vr.setup.botMode', mode); } catch { /* storage disabled */ }
    this.pendingOffline = this.savedSetup(mode, { ...this.pendingOffline, mode, mapId: mode === 'duel' ? 'crucible' : 'urban' });
  }

  private selectMode(mode: BotMode) {
    this.botSetup(mode);
    this.go(this.offlineSetup);
  }

  private offlineSetup(): HTMLElement {
    const c = this.pendingOffline;
    if (!getMap(c.mapId).modes.includes(c.mode)) c.mapId = Object.values(MAPS).find((m) => m.modes.includes(c.mode))!.id;
    const duel = c.mode === 'duel';
    if (duel) { c.bots = 1; if (c.scoreLimit > 9) c.scoreLimit = 5; if (!c.timeLimit) c.timeLimit = 480; }
    else { if (c.bots < 3) c.bots = 5; if (!c.timeLimit) c.timeLimit = 480; }
    if (c.mode === 'tdm' && c.bots % 2 === 0) c.bots += 1;
    if (c.mode === 'tdm' && c.scoreLimit < 30) c.scoreLimit = 50;
    if (c.mode === 'ffa' && (c.scoreLimit > 40 || c.scoreLimit < 15)) c.scoreLimit = 25;
    this.saveSetup(c.mode, c);
    const start = () => this.startLocal({ ...c });
    return this.sub('Vs Bots', 'Play / Vs Bots',
      h('div', { class: 'setup-bar' },
        this.seg<BotMode>([['ffa', 'Free for All'], ['tdm', 'Team Deathmatch'], ['duel', '1v1 Duel']], c.mode as BotMode, (v) => this.botSetup(v)),
        h('button', { class: 'btn primary', onclick: start, innerHTML: ICONS.play + '<span>Start match</span>' })),
      h('div', { class: 'lede' }, MODE_INFO[c.mode].desc),
      h('div', { class: 'h2' }, 'Map'),
      this.mapTiles(c.mode, c.mapId, (id) => { c.mapId = id; this.render(); }),
      h('div', { class: 'h2' }, 'Match'),
      h('div', { style: 'max-width:860px' },
        duel ? h('div', { class: 'field' }, h('label', null, 'Rounds to win'), this.seg([[3, '3'], [5, '5'], [7, '7']], c.scoreLimit, (v) => (c.scoreLimit = v)), h('span'))
          : h('div', { class: 'field' }, h('label', null, 'Bots'), this.seg([[3, '3'], [5, '5'], [7, '7'], [9, '9'], [11, '11']], c.bots, (v) => (c.bots = v)), h('span')),
        h('div', { class: 'field' }, h('label', null, 'Bot difficulty'), this.seg([[0, 'Recruit'], [1, 'Veteran'], [2, 'Elite']], c.botSkill, (v) => (c.botSkill = v as BotSkill)), h('span')),
        duel ? null : h('div', { class: 'field' }, h('label', null, 'Score limit'), this.seg(c.mode === 'tdm' ? [[30, '30'], [50, '50'], [75, '75']] : [[15, '15'], [25, '25'], [40, '40']], c.scoreLimit, (v) => (c.scoreLimit = v)), h('span')),
        h('div', { class: 'field' }, h('label', null, 'Time limit'), this.seg([[300, '5 MIN'], [480, '8 MIN'], [720, '12 MIN']], c.timeLimit, (v) => (c.timeLimit = v)), h('span')),
      ),
      h('div', { class: 'row', style: 'margin-top:26px' },
        h('button', { class: 'btn primary', onclick: start, innerHTML: ICONS.play + '<span>Start match</span>' }),
        h('button', { class: 'btn', onclick: () => this.go(this.loadoutMenu) }, 'Loadout')),
    );
  }

  /** Practice: the guided range, then the time-trial routes. */
  private practiceMenu(): HTMLElement {
    return this.sub('Practice', 'Play / Practice',
      h('div', { class: 'h2' }, 'Practice range'),
      h('div', { class: 'tiles' },
        h('button', { class: 'tile', onclick: () => { audio.play('ui_click', 1, 1, 'ui'); this.startLocal({ mode: 'range', mapId: 'range', scoreLimit: 0, timeLimit: 0, bots: 0, botSkill: 1, infiniteAmmo: true }); } },
          h('span', { class: 't-ico', innerHTML: ICONS.gun }), h('span', { class: 't-name' }, 'Practice Range'), h('span', { class: 't-desc' }, 'Targets at marked distances and a guided movement course.'), h('span', { class: 't-meta' }, 'TRAINING · INFINITE AMMO'))),
      coursePicker(id => this.startTrial(id)),
    );
  }

  private raceFormat?: RaceFormat;
  private privateRace = false;

  private trialsMenu() {
    const format = this.raceFormat;
    const choice = (label: string, active: boolean, select: () => void) =>
      h('button', { 'aria-pressed': String(active), onclick: () => {
        if (active) return;
        select();
        this.render();
        const focus = [...this.ui.querySelectorAll<HTMLButtonElement>('.race-options button')].find(b => b.textContent === label);
        if (focus && this.input.device === 'pad') this.nav.focus(focus);
      } }, label);
    return this.sub('Time Trials', 'Play / Time Trials',
      h('div', { class: 'race-options' },
        h('div', { class: 'race-switch' },
          choice('Solo', !format, () => this.raceFormat = undefined),
          choice('1v1', format === '1v1', () => this.raceFormat = '1v1'),
          choice('Multiplayer', format === 'group', () => this.raceFormat = 'group')),
        format && h('div', { class: 'race-switch privacy' },
          choice('Find race', !this.privateRace, () => this.privateRace = false),
          choice('Private room', this.privateRace, () => this.privateRace = true)),
        this.joinCode()),
      !!format && h('p', { class: 'race-help' }, 'Pick a course to ' + (this.privateRace ? 'host a private race' : 'find a public race') +
        (format === '1v1' ? ' against one opponent.' : ' for 2–8 runners.')),
      coursePicker(mapId => {
        if (!format) this.startTrial(mapId);
        else this.startOnline(this.privateRace
          ? { kind: 'create', cfg: { mode: 'trial', race: format, mapId }, public: false }
          : { kind: 'quick', mode: 'trial', race: format, mapId });
      }, !!format));
  }

  private syncRaceRoom(s: GameSession) {
    const snap = s.latest;
    const waiting = !snap || (snap.phase === 'warmup' && snap.roundT === 0);
    const open = this.stack[0] === this.raceMenu;
    if (!waiting && snap.phase !== 'ended' && !s.trialResult) {
      if (open) {
        this.hud.show(true);
        this.input.enabled = true;
        this.requestPlay();
      }
      return;
    }
    const key = [snap?.phase, Math.ceil(snap?.timeLeft ?? 0),
      ...[...s.roster.values()].map(p => p.id + '/' + p.ready),
      ...snap?.race?.rows.map(p => [p.id, p.splits.length, p.left].join('/')) ?? []].join(',');
    if (open && key === this.lobbyKey) return;
    this.lobbyKey = key;
    if (!open) {
      this.awaitingLock = false;
      this.showClickPrompt(false);
      s.setPaused(true);
      this.input.enabled = false;
      this.input.releaseAll();
      this.input.unlock();
      this.touch.show(false);
      this.hud.showBoard(false);
      this.hud.show(false);
      this.stack = [this.raceMenu];
      this.nav.ignoreHeld();
    }
    const focus = open && document.activeElement?.classList.contains('race-exit') ? '.race-exit' : '.race-ready';
    this.render();
    const button = this.ui.querySelector<HTMLButtonElement>(focus);
    if (button && this.input.device === 'pad') this.nav.focus(button);
  }

  private raceMenu() {
    const s = this.session!;
    this.raceFormat = s.t.cfg.race;
    this.privateRace = !s.t.isPublic;
    return raceRoom(s, this.mapCover(s.t.map.id), invite => this.copyRoom(s.t.roomCode!, invite), () => this.browseTrials());
  }

  private startTrial(mapId: string) {
    this.endSession();
    this.startLocal({ mode: 'trial', mapId, scoreLimit: 0, timeLimit: 0, bots: 0, botSkill: 1 });
  }

  private browseTrials() {
    this.endSession();
    this.stack = [this.mainMenu, this.playMenu, this.trialsMenu];
    this.render();
  }

  private showTrialFinish() {
    const s = this.session!;
    s.setPaused(true);
    this.input.enabled = false;
    this.input.releaseAll();
    this.input.unlock();
    this.hud.showBoard(false);
    this.hud.show(false);
    this.touch.show(false);
    this.stack = [this.trialEndMenu];
    this.nav.ignoreHeld();
    this.render();
    this.ui.querySelector<HTMLButtonElement>('.tr-actions .primary')?.focus({ preventScroll: true });
  }

  private trialEndMenu() {
    const s = this.session!;
    return trialFinish(s.t.map, s.trialResult!, this.input.device, () => this.replayTrial(), id => this.startTrial(id), () => this.browseTrials());
  }

  private replayTrial() {
    const s = this.session;
    if (!s || s.t.cfg.mode !== 'trial') return;
    s.restartTrial();
    this.hud.show(true);
    this.requestPlay();
  }

  private browserMenu(): HTMLElement {
    const list = h('div', { class: 'list' }, h('div', { class: 'empty' }, `Contacting ${serverUrl()} … (free servers can take ~30 s to wake)`));
    const refresh = async () => {
      clear(list);
      list.appendChild(h('div', { class: 'empty' }, 'Refreshing…'));
      try {
        const rooms = await fetchRooms();
        clear(list);
        if (!rooms.length) list.appendChild(h('div', { class: 'empty' }, 'No public rooms yet. Start one with Find public lobby in Battle Royale or create a public match.'));
        for (const r of rooms.sort((a,b) => Number(b.joinable) - Number(a.joinable) || b.humans - a.humans)) {
          const map = getMap(r.mapId);
          const locked = !r.joinable;
          list.appendChild(h('button', { class: 'room-row', disabled: locked, onclick: () => this.startOnline({ kind: 'join', code: r.code }) },
            h('i', { style: this.mapCover(map.id) }),
            h('div', null, h('b', null, map.name), h('small', null, r.race ? raceLabel(r.race) : MODE_INFO[r.mode]?.name ?? r.mode, '  ·  ', r.code)),
            h('div', null, r.humans + ' / ' + r.max, h('small', null, r.race ? 'runners' : (r.players-r.humans) + ' bots')),
            h('strong', null, locked ? r.humans >= r.max ? 'Full' : 'In game' : 'Join →')));
        }
      } catch {
        clear(list);
        list.appendChild(h('div', { class: 'empty' }, 'Server unreachable. It may be asleep or offline — try Refresh, or play offline.'));
      }
    };
    setTimeout(refresh, 0);
    return this.sub('Server Browser', 'Play / Online',
      h('div', { class: 'row', style: 'margin-bottom:16px' }, h('div', { class: 'lede grow' }, 'Public rooms on the game server. Select one to join.'), h('button', { class: 'btn small', onclick: refresh }, 'Refresh')),
      list,
    );
  }

  private lobbyKey = '';

  private joinCode() {
    const code = h('input', { type: 'text', placeholder: 'ROOM CODE', 'aria-label': 'Room code', maxLength: 5, style: 'width:170px;text-transform:uppercase' });
    const join = () => {
      const value = code.value.trim().toUpperCase();
      if (value.length < 4) { this.toast('Enter the room code from your host'); return; }
      this.startOnline({ kind: 'join', code: value });
    };
    code.addEventListener('keydown', e => { if (e.key === 'Enter') join(); });
    return h('div', { class: 'row' }, code, h('button', { class: 'btn primary', onclick: join }, 'Join'));
  }

  private brSetup = this.savedSetup('royale', { mode: 'royale', mapId: ROYALE_MAP as string, bots: 11, botSkill: 1 as BotSkill });

  private mapCover(id: string) {
    return '--cover:url("' + import.meta.env.BASE_URL + 'maps/' + id + '.webp")';
  }

  /** Bot count for Battle Royale: a stepper plus quick picks, 0 (rooms only) to 24. */
  private botPicker() {
    const b = this.brSetup, max = ROYALE_MAX - 1;
    const set = (n: number) => {
      b.bots = Math.max(0, Math.min(max, n));
      this.saveSetup('royale', b);
      audio.play('ui_click', 1, 1, 'ui');
      this.render();
    };
    return h('div', { class: 'br-bots' },
      h('div', { class: 'br-stepper', role: 'group', 'aria-label': 'Number of bots' },
        h('button', { class: 'btn small', 'aria-label': 'Fewer bots', disabled: b.bots <= 0, onclick: () => set(b.bots - 1) }, '−'),
        h('b', { class: 'mono', 'aria-live': 'polite' }, String(b.bots)),
        h('button', { class: 'btn small', 'aria-label': 'More bots', disabled: b.bots >= max, onclick: () => set(b.bots + 1) }, '+')),
      h('div', { class: 'seg' }, ...[0, 4, 8, 12, 16, 24].map(n =>
        h('button', { class: n === b.bots ? 'on' : '', onclick: () => set(n) }, n ? String(n) : 'Off'))));
  }

  private royaleMenu(): HTMLElement {
    const map = getMap(this.brSetup.mapId), b = this.brSetup;
    if (!map.royale) b.mapId = ROYALE_MAP;
    const zone = getMap(b.mapId).royale!, size = zone.half * 2;
    const solo: MatchConfig = { mode: 'royale', mapId: b.mapId, bots: b.bots, botSkill: b.botSkill, timeLimit: zone.seconds ?? ROYALE_SECONDS, scoreLimit: 0 };
    // A private room fills to the bot count plus the host; friends take bot slots as they join.
    const room: MatchConfig = { ...solo, bots: b.bots + 1 };
    return this.sub('Battle Royale', 'Play / Battle Royale',
      h('div', { class: 'br-setup' },
        h('div', { class: 'br-cover', style: this.mapCover(b.mapId) },
          h('span', { class: 'mono' }, `UP TO ${ROYALE_MAX} RUNNERS   /   1 LIFE   /   ${size} × ${size} M`),
          h('b', null, getMap(b.mapId).name),
          h('p', null, 'Brown chests hold a gun, a medkit and 50 shield. Rare gold chests hold two guns that are Rare or better, two medkits and a full shield. Choose guns from chests and fallen runners in your inventory. Found gear lasts one match.'),
          h('div',{class:'br-maps'},Object.values(MAPS).filter(m => m.royale).map(m =>
            h('button',{style:this.mapCover(m.id),'aria-pressed':String(m.id===b.mapId),onclick:()=>{
              b.mapId=m.id;
              this.saveSetup('royale',b);
              this.render();
            }},m.name, h('small', {class:'mono'}, m.royale!.half * 2 + ' M'))))),
        h('div', { class: 'br-options' },
          h('button', { class: 'btn primary', onclick: () => this.startOnline({ kind: 'quick', mode:'royale', mapId:b.mapId }) }, 'Find public lobby'),
          h('div', { class: 'h2' }, 'Bots'),
          this.botPicker(),
          h('div', { class: 'h2' }, 'Bot difficulty'),
          this.seg([[0, 'Recruit'], [1, 'Veteran'], [2, 'Elite']], b.botSkill, (v) => { b.botSkill = v as BotSkill; this.saveSetup('royale', b); }),
          h('div', { class: 'row', style: 'margin-top:22px' },
            h('button', { class: 'btn', disabled: !b.bots, onclick: () => this.startLocal(solo) }, b.bots ? `Play solo · ${b.bots} bot${b.bots === 1 ? '' : 's'}` : 'Play solo · add a bot')),
          h('div', { class: 'h2' }, 'Host a lobby'),
          h('div', { class: 'row' },
            h('button', { class: 'btn', title: 'Only people with the code can join', onclick: () => this.startOnline({ kind: 'create', cfg: room, public: false }) }, 'Create private room'),
            h('button', { class: 'btn', title: 'Anyone can join from Find public lobby or the server browser', onclick: () => this.startOnline({ kind: 'create', cfg: room, public: true }) }, 'Create public room')),
          h('div', { class: 'h2' }, 'Join with a code'), this.joinCode())));
  }

  private syncRoyaleLobby(s: GameSession) {
    const snap = s.latest;
    const open = this.stack[0] === this.royaleLobby;
    if (!snap || (snap.phase === 'warmup' && snap.roundT === 0)) {
      const key = [...s.roster.values()].map(p => p.id + '/' + p.ready).join(',');
      if (open && key === this.lobbyKey) return;
      this.lobbyKey = key;
      if (!open) {
        this.awaitingLock = false;
        this.showClickPrompt(false);
        s.setPaused(true);
        this.input.enabled = false;
        this.input.unlock();
        this.touch.show(false);
        this.hud.show(false);
        this.stack = [this.royaleLobby];
      }
      this.render();
    } else if (open) {
      this.hud.show(true);
      this.input.enabled = true;
      this.requestPlay();
    }
  }

  private async copyRoom(code: string, invite: boolean) {
    const link = new URL(location.href);
    link.searchParams.set('room', code);
    try {
      await navigator.clipboard.writeText(invite ? link.href : code);
      this.toast(invite ? 'Invite link copied' : 'Room code copied');
    } catch { this.toast('Share this room code · ' + code); }
  }

  private royaleLobby(): HTMLElement {
    const s = this.session!, code = s.t.roomCode!;
    const players = [...s.roster.values()];
    const humans = players.filter(p => !p.bot).sort((a,b) => a.id-b.id);
    const host = humans[0]?.id;
    const ready = s.roster.get(s.t.localId)?.ready;
    const bots = players.filter(p => p.bot);
    const copy = (invite: boolean) => this.copyRoom(code, invite);
    return h('div', { class: 'screen br-lobby', style: this.mapCover(s.t.map.id) },
      h('div', {class:'br-panel'},
        h('div', { class: 'br-host' },
          h('div', { class: 'mono' }, (s.t.isPublic ? 'PUBLIC' : 'PRIVATE') + '   /   ' + s.t.map.name.toUpperCase()),
          h('h2', null, 'Room code'), h('strong', {class:'br-code'}, code),
          h('div', {class:'row'},h('button', {class:'btn small', onclick:()=>copy(false)},'Copy code'),
            h('button', {class:'btn small', onclick:()=>copy(true)},'Copy invite')),
          h('p', null, s.t.isPublic
            ? 'Anyone can join from Find public lobby or the server browser, or with the code. Players take bot slots as they join. The host starts the countdown.'
            : 'Share the code to invite friends. They take bot slots as they join. The host starts the countdown.'),
          h('div', {class:'row'}, host === s.t.localId
            ? h('button', { class:'btn primary', disabled:players.length < 2, onclick:()=>s.t.startRoyale?.() }, players.length < 2 ? 'Waiting for players' : 'Start match')
            : h('button', {class:'btn primary',onclick:()=>s.t.setReady?.(!ready)}, ready ? 'Ready ✓' : 'Ready up'),
            h('button',{class:'btn', onclick:()=>this.leave()},'Leave'))),
        h('div', {class:'br-roster'},
          h('div',{class:'mono'}, humans.length + ' / ' + ROYALE_MAX + ' PLAYERS   ·   ' + bots.length + ' BOTS'),
          ...[...humans,...bots].map(p=>h('div', {class: 'br-member' + (p.id === s.t.localId ? ' me' : '')},
            h('i',null,p.bot ? 'AI' : p.name[0]?.toUpperCase()),
            h('b',null,p.name, p.id === s.t.localId ? ' (you)' : ''),
            h('span',{class:'mono' + (p.ready || p.id === host ? ' checked' : '')},
              p.bot ? 'BOT' : p.id===host ? 'HOST' : p.ready ? 'READY' : 'WAITING'))))));
  }

  private privateMenu(): HTMLElement {
    const o = this.onlineCfg;
    if (!getMap(o.mapId).modes.includes(o.mode)) o.mapId = Object.values(MAPS).find((m) => m.modes.includes(o.mode))!.id;
    this.saveSetup('room', o);
    return this.sub('With Friends', 'Play / With Friends',
      h('div', { class: 'h2' }, 'Join a room'),
      h('div', { class: 'row' }, this.joinCode(), h('button', { class: 'btn', onclick: () => this.go(this.browserMenu), innerHTML: ICONS.globe + '<span>Browse public rooms</span>' })),
      h('div', { class: 'h2' }, 'Create a room'),
      h('div', { style: 'max-width:860px' },
        h('div', { class: 'field' }, h('label', null, 'Mode'), this.seg([['ffa', 'Free for All'], ['tdm', 'Team DM'], ['duel', '1v1 Duel'], ['royale','Battle Royale']], o.mode, (v) => (o.mode = v as ModeId)), h('span')),
        o.mode === 'duel' ? h('div', { class: 'field' }, h('label', null, 'Bots'), h('span', { class: 'dim', style: 'font-size:14px' }, 'A bot spars with you until your friend joins.'), h('span'))
          : h('div', { class: 'field' }, h('label', null, 'Fill with bots up to'), this.seg([[0, 'None'], [4, '4'], [6, '6'], [8, '8']], o.bots, (v) => (o.bots = v)), h('span')),
        h('div', { class: 'field' }, h('label', null, 'Visibility'), this.seg([[0, 'Private'], [1, 'Public']], o.public ? 1 : 0, (v) => (o.public = v === 1)), h('span')),
      ),
      h('div', { class: 'h2' }, 'Map'),
      this.mapTiles(o.mode, o.mapId, (id) => { o.mapId = id; this.render(); }),
      h('div', { class: 'row', style: 'margin-top:24px' }, h('button', { class: 'btn primary', onclick: () => this.startOnline({ kind: 'create', cfg: { mode: o.mode, mapId: o.mapId, bots: o.bots, botSkill: o.botSkill }, public: o.public }), innerHTML: ICONS.play + '<span>Create room</span>' })),
    );
  }

  // ---- loadout: real model thumbnails + live 3D preview + stats
  private loadoutSlot: 0 | 1 = 0;
  private loadoutView: WeaponId | null = null;
  private preview: WeaponPreview | null = null;
  private loadoutMenu(): HTMLElement {
    // Built once; clicks update the list / details in place so the 3D preview and scroll position survive.
    const tabsEl = h('div', { class: 'slot-tabs' });
    const listEl = h('div', { class: 'wlist' });
    const detail = h('div');
    const dps = (w: (typeof WEAPONS)[WeaponId]) => (w.damage * w.pellets) / w.interval * (w.burstCount ? w.burstCount / (1 + (w.burstCount - 1) * (w.burstInterval ?? 0) / w.interval) : 1);
    const bar = (label: string, v: number, txt: string) => h('div', { class: 'bar' }, h('span', null, label), h('i', null, h('b', { style: `width:${Math.round(Math.max(0.04, Math.min(1, v)) * 100)}%` })), h('em', null, txt));
    const updateDetail = (id: WeaponId) => {
      const w = WEAPONS[id];
      clear(detail);
      detail.append(
        h('div', { class: 'wd-head' }, h('div', { class: 'wd-name' }, w.name), h('div', { class: 'wd-cls' }, `${w.cls} · ${w.mode.toUpperCase()}`)),
        h('div', { class: 'wd-blurb' }, w.blurb),
        h('div', { class: 'wstats' },
          bar('DAMAGE', (w.damage * w.pellets) / 160, String(Math.round(w.damage * w.pellets))),
          bar('FIRE RATE', 0.06 / w.interval, `${Math.round(60 / w.interval)}`),
          bar('DPS', dps(w) / 420, String(Math.round(dps(w)))),
          bar('RANGE', w.falloffEnd / 120, `${w.falloffEnd}m`),
          bar('MOBILITY', w.adsMoveSpeed, `${Math.round(w.adsMoveSpeed * 100)}%`),
          bar('HANDLING', 0.12 / w.adsTime, `${Math.round(w.adsTime * 1000)}ms`)),
        h('div', { class: 'specs' }, h('span', null, 'MAG', h('b', null, String(w.mag))), h('span', null, 'RELOAD', h('b', null, `${w.reload}s`)), h('span', null, 'HEADSHOT', h('b', null, `×${w.headMul}`)), h('span', null, 'ADS ZOOM', h('b', null, `${(1 / w.adsFov).toFixed(1)}×`))),
      );
      if (weaponUnlocked(id)) detail.append(this.finishPicker(id, () => { this.preview?.show(id); updateDetail(id); this.session?.setLoadout(settings.loadout as [WeaponId, WeaponId]); }));
      this.uiSounds(detail);
    };
    const showView = (id: WeaponId) => { if (this.loadoutView === id && detail.firstChild) return; this.loadoutView = id; this.preview?.show(id); updateDetail(id); };
    const update = (resetScroll = false) => {
      const slot = this.loadoutSlot;
      const list = slot === 0 ? PRIMARIES : SECONDARIES;
      const view = this.loadoutView && list.includes(this.loadoutView) ? this.loadoutView : (settings.loadout[slot] as WeaponId);
      const st = resetScroll ? 0 : listEl.scrollTop, stx = resetScroll ? 0 : listEl.scrollLeft;
      const focusId = (document.activeElement as HTMLElement | null)?.dataset?.id;
      clear(tabsEl);
      tabsEl.append(...([['Primary', 0], ['Sidearm', 1]] as [string, 0 | 1][]).map(([label, sv]) => h('button', { class: `btn small${slot === sv ? ' primary' : ''}`, onclick: () => { if (this.loadoutSlot === sv) return; this.loadoutSlot = sv; this.loadoutView = null; update(true); } }, label)));
      tabsEl.append(h('button', { class: 'btn small', onclick: () => this.openCatalog('blade', wallet.blade) }, 'Knife'));
      clear(listEl);
      for (const id of list) {
        const w = WEAPONS[id];
        const equipped = settings.loadout[slot] === id;
        const locked = !weaponUnlocked(id);
        const el = h('button', { class: `wcard${equipped ? ' sel' : ''}${locked ? ' locked' : ''}`, 'data-id': id, onclick: () => {
          if (locked) { this.openCatalog('weapon', id); return; }
          settings.loadout[slot] = id; saveSettings(); this.session?.setLoadout(settings.loadout as [WeaponId, WeaponId]); audio.play('switch', 1);
          this.loadoutView = null; showView(id); update();
        } },
          h('img', { src: `${import.meta.env.BASE_URL}models/thumbs/${id}.webp`, alt: w.name, draggable: false }),
          h('div', null, h('div', { class: 'wc-cls' }, w.cls), h('div', { class: 'wc-name' }, w.name),
            equipped ? h('div', { class: 'wc-eq' }, 'EQUIPPED') : locked ? h('div', { class: 'wc-lock', innerHTML: `${ICONS.lock}<span>${price('weapon', id).toLocaleString()} CR · SHOP</span>` }) : null));
        el.addEventListener('pointerenter', () => showView(id));
        el.addEventListener('focus', () => showView(id));
        listEl.appendChild(el);
      }
      listEl.scrollTop = st; listEl.scrollLeft = stx;
      this.uiSounds(tabsEl); this.uiSounds(listEl);
      this.refocus(listEl, focusId);
      if (resetScroll || !detail.firstChild) { this.loadoutView = null; showView(view); }
    };
    update(true);
    const pv = h('div', { class: 'wpreview' }, h('div', { class: 'hint' }, 'DRAG TO ROTATE'));
    const slotChip = (label: string, name: string) => h('div', { class: 'ls-chip' }, h('small', { class: 'mono' }, label), h('b', null, name));
    const summary = h('div', { class: 'loadout-sum', 'aria-label': 'Equipped loadout' },
      slotChip('PRIMARY', WEAPONS[settings.loadout[0] as WeaponId].name), slotChip('SIDEARM', WEAPONS[settings.loadout[1] as WeaponId].name), slotChip('KNIFE', bladeModel(wallet.blade).name),
      h('span', { class: 'mono dim' }, 'ONE OF EACH. EVERYTHING ELSE IS UNLOCKED IN THE SHOP.'));
    const el = this.sub('Loadout', this.session ? 'Pause / Loadout — applies on next respawn' : 'Main / Loadout',
      summary,
      h('div', { class: 'loadout' },
        h('div', { style: 'display:flex;flex-direction:column;min-height:0' }, tabsEl, listEl),
        h('div', { class: 'wdetail' }, pv, detail)));
    // the 3D preview needs the canvas in the document to size itself
    requestAnimationFrame(() => {
      if (!pv.isConnected) return;
      this.preview = new WeaponPreview();
      pv.prepend(this.preview.canvas);
      this.preview.show(this.loadoutView ?? (settings.loadout[this.loadoutSlot] as WeaponId));
    });
    return el;
  }

  /** Hover/click sounds for buttons created after the screen was rendered. */
  private readonly hoverSound = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || (e.currentTarget as HTMLElement).closest('.gliding, .dragging')) return;
    audio.play('ui_hover', 1, 1, 'ui');
  };
  private uiSounds(root: HTMLElement) {
    // A stable listener also covers buttons built before the parent screen mounts.
    root.querySelectorAll('button').forEach(b => b.addEventListener('pointerenter', this.hoverSound));
  }

  /** After an in-place rebuild, give controller focus back to the item that had it. */
  private refocus(root: HTMLElement, id: string | undefined) {
    if (!id || this.input.device !== 'pad') return;
    const el = root.querySelector<HTMLElement>(`[data-id="${id}"]`);
    if (el) this.nav.focus(el);
  }

  /** Row of owned finishes for a weapon (loadout + shop). */
  private finishPicker(id: WeaponId, onPick: () => void): HTMLElement {
    const cur = equippedFinish(id);
    const ownedF = FINISHES.filter((f) => owns('finish', f.id));
    return h('div', { class: 'fin-pick' }, h('label', null, 'FINISH'),
      h('div', { class: 'fin-row' }, ...ownedF.map((f) => h('button', {
        class: `fin-sw${f.id === cur ? ' on' : ''}`, title: f.name, 'aria-label': `Finish ${f.name}`,
        style: `background:${f.id === 'factory' ? 'linear-gradient(135deg,#42464d,#2e3136)' : finishSwatch(f)}`,
        onclick: (e: Event) => { e.stopPropagation(); equipFinish(id, f.id); audio.play('ui_click', 1, 1, 'ui'); onPick(); },
      })),
      h('button', { class: 'fin-more', onclick: () => { this.shopWeapon = id; this.openCatalog('finish'); } }, '+ SHOP')));
  }

  private openCredits() {
    this.shopConfirm = null;
    if (this.stack.at(-1) !== this.creditMenu) this.go(this.creditMenu);
  }

  private creditMenu(): HTMLElement {
    const card = (name: string, lines: [string, number][]) => h('section', null,
      h('h3', null, name), ...lines.map(([label, amount]) => h('div', null, label, h('b', null, '+' + amount + ' CR'))));
    return this.sub('Earn credits', 'Wallet',
      h('div', { class: 'credit-guide' },
        h('div', { class: 'credit-total' }, h('i', { innerHTML: ICONS.credit }), wallet.credits.toLocaleString() + ' CR'),
        h('p', null, 'Play online or against bots. Stay until the results screen to collect your match rewards. Bonuses add up.'),
        h('div', { class: 'earn-grid' },
          card('Free for All & Team DM', [['Finish match', 40], ['Each kill', 12], ['Headshot bonus', 4], ['Win bonus', 120]]),
          card('1v1 Duel', [['Finish match', 40], ['Each kill', 5], ['Each round won', 25], ['Win bonus', 150]]),
          card('Time Trials', [['Finish a run', 30], ['Personal best bonus', 60]])),
        h('p', null, 'Your first run sets a personal best. Credits, unlocks and settings stay in this browser on this device. Clearing site data removes them.'),
        h('button', { class: 'btn primary', onclick: () => this.stack.at(-2) === this.shopMenu || this.stack.at(-2) === this.catalogMenu ? this.back() : this.replace(this.shopMenu) }, 'Open shop')));
  }

  // ---- shop: a storefront with today's gift, offers and crates, and the full catalog behind it
  private readonly storeHooks: StoreHooks = {
    catalog: (kind, id) => this.openCatalog(kind, id),
    useArt: (kind, id) => {
      if (selectArt(kind, id)) {
        this.render();
        this.toast(kind === 'portrait' ? 'Profile picture updated' : 'Lobby wallpaper updated');
      }
    },
    toast: (msg) => this.toast(msg),
    changed: () => this.session?.setLoadout(settings.loadout as [WeaponId, WeaponId]),
    sounds: (root) => this.uiSounds(root),
    mount: () => this.ui,
    focus: (el) => { el.focus(); if (this.input.device === 'pad') this.nav.focus(el); },
  };
  private shopOffset = 0;
  private shopMenu(): HTMLElement {
    const screen = this.sub('Shop', 'Main / Shop', storefront(this.storeHooks, this.shopOffset));
    shopScroll(screen, screen.querySelector<HTMLElement>('.store-rail')!);
    return screen;
  }

  /** Jump straight to an item in the catalog (from crates, offers, the loadout screen). */
  private openCatalog(kind: ItemKind, id?: string) {
    this.shopConfirm = null;
    if (kind === 'blade') { this.shopTab = 'knife'; this.shopBlade = id ?? null; this.shopSel = equippedFinish('knife'); }
    else { this.shopTab = kind; this.shopBlade = null; this.shopSel = id ?? null; }
    if (this.stack.at(-1) === this.catalogMenu) this.render(); else this.go(this.catalogMenu);
  }

  private shopTab: ItemKind = 'weapon';
  private shopSel: string | null = null;
  private shopBlade: string | null = null;
  private shopWeapon: WeaponId = 'kestrel';
  private shopConfirm: string | null = null;
  private catalogMenu(): HTMLElement {
    // Built once: tabs, list and details update in place, the 3D preview only swaps its model.
    type Item = { id: string; name: string; sub: string; rarity: string; blurb: string; swatch?: string; thumb?: string; crate?: CrateId; dropTier?: CrateId };
    const tabsEl = h('div', { class: 'slot-tabs' });
    const listEl = h('div', { class: 'wlist' });
    const detailEl = h('div');
    const pv = h('div', { class: 'wpreview' });
    let shown = '';
    const showPreview = () => {
      const tab = this.shopTab, id = this.shopSel ?? '';
      const key = `${tab}|${id}|${tab === 'finish' ? this.shopWeapon : tab === 'knife' ? this.shopBlade ?? wallet.blade : ''}`;
      if (!pv.isConnected || key === shown) return;
      shown = key;
      if (tab === 'background') {
        this.preview?.dispose();
        this.preview = null;
        pv.replaceChildren(wallpaper(id));
        return;
      }
      if (!this.preview) {
        this.preview = new WeaponPreview();
        pv.replaceChildren(this.preview.canvas, h('div', { class: 'hint' }, 'DRAG TO ROTATE'));
      }
      if (tab === 'knife') this.preview.show('knife', id, this.shopBlade ?? wallet.blade);
      else if (tab === 'emote') this.preview.showEmote(id);
      else if (tab === 'skin') this.preview.showCharacter(id);
      else if (tab === 'finish') this.preview.show(this.shopWeapon, id);
      else this.preview.show(id as WeaponId);
    };
    const itemsFor = (tab: ItemKind): Item[] => tab === 'background'
      ? PROFILE_ART.background.map(item => ({ ...item, sub: 'WALLPAPER', blurb: WALLPAPER_DESCRIPTIONS[item.id], thumb: artUrl('background', item.id) }))
      : tab === 'weapon'
      ? (Object.keys(WEAPON_PRICES) as WeaponId[]).map((id) => ({ id, name: WEAPONS[id].name, sub: `${WEAPONS[id].cls} · ${WEAPONS[id].slot === 'primary' ? 'PRIMARY' : 'SIDEARM'}`, rarity: 'epic', blurb: WEAPONS[id].blurb, thumb: `${import.meta.env.BASE_URL}models/thumbs/${id}.webp` }))
      : tab === 'finish'
        ? FINISHES.filter((f) => f.id !== 'factory').map((f) => ({ id: f.id, name: f.name, sub: f.full ? 'FULL FINISH' : 'WEAPON FINISH', rarity: f.rarity, crate: f.crate, blurb: f.full ? 'Covers the whole weapon, metal parts included. Buy once, apply to any weapon.' : 'Paints the furniture and receiver. Buy once, apply to any weapon.', swatch: finishSwatch(f) }))
        : tab === 'knife'
          ? FLUX_SKINS.map(s => bladeFinish(this.shopBlade ?? wallet.blade,s.id)).map(s => ({ ...s, sub: bladeModel(this.shopBlade ?? wallet.blade).name.toUpperCase() + ' KNIFE', swatch: s.id === 'prism'
            ? 'linear-gradient(90deg,#ffdf40,#ff337a,#8431ff,#45eaff)' : 'linear-gradient(90deg,' + s.colors.join(',') + ')' }))
        : tab === 'emote'
          ? [...EMOTES.filter(e => e.price), ...EMOTES.filter(e => !e.price)].map(e => ({
              id: e.id, name: e.name, sub: e.price ? 'DANCE' : 'EMOTE', rarity: e.price ? 'epic' : 'common',
              blurb: e.blurb ?? 'Included with your runner. Pick a slot to place it on your wheel.',
            }))
        : SKINS.map((s) => ({ id: s.id, name: s.name, sub: 'CHARACTER', rarity: s.rarity, crate: s.crate, blurb: s.blurb, swatch: s.pattern ? finishSwatch({ pattern: s.pattern, colors: s.patternColors ?? [s.armor] }) : `linear-gradient(135deg, ${s.armor} 0 55%, ${s.armorDark} 55% 78%, ${s.suit} 78%)` }));
    const update = (resetScroll = false) => {
      const tab = this.shopTab;
      listEl.classList.toggle('wallpaper-list', tab === 'background');
      const items = itemsFor(tab);
      const current = tab === 'background' ? profile.background : tab === 'knife' ? equippedFinish('knife') : '';
      const sel = items.find(i => i.id === (this.shopSel ?? current)) ?? items[0];
      this.shopSel = sel.id;
      const ownedSel = owns(tab, sel.id);
      const bladeView = this.shopBlade ?? wallet.blade;
      const st = resetScroll ? 0 : listEl.scrollTop, stx = resetScroll ? 0 : listEl.scrollLeft;
      const focusId = (document.activeElement as HTMLElement | null)?.dataset?.id;
      const state = (it: Item) => {
        if (tab === 'knife' && equippedFinish('knife') === it.id) return 'EQUIPPED';
        if (tab === 'emote' && wallet.wheel.includes(it.id)) return 'SLOT ' + (wallet.wheel.indexOf(it.id) + 1);
        if (tab === 'background' && profile.background === it.id) return 'EQUIPPED';
        if (tab === 'skin' && wallet.skin === it.id) return 'EQUIPPED';
        if (tab === 'finish' && equippedFinish(this.shopWeapon) === it.id) return `ON ${WEAPONS[this.shopWeapon].name}`;
        if (tab === 'weapon' && owns(tab, it.id) && settings.loadout.includes(it.id)) return 'EQUIPPED';
        if (owns(tab, it.id)) return 'OWNED';
        return it.crate ? `CRATE · ${it.crate.toUpperCase()}` : `${price(tab, it.id).toLocaleString()} CR`;
      };
      // tabs + credits
      clear(tabsEl);
      tabsEl.append(
        ...([['weapon', 'Weapons'], ['finish', 'Finishes'], ['knife', 'Knives'], ['skin', 'Characters'], ['emote', 'Emotes'], ['background', 'Wallpapers']] as [ItemKind, string][]).map(([k, label]) => h('button', { class: `btn small${tab === k ? ' primary' : ''}`, onclick: () => { if (this.shopTab === k) return; this.shopTab = k; this.shopSel = null; this.shopBlade = null; this.shopConfirm = null; update(true); } }, label)),
        h('div', { class: 'spacer' }),
        h('button', { class: 'shop-cr', 'aria-label': 'How to earn credits', onclick: () => this.openCredits() }, h('span', null, 'CREDITS'), h('b', { class: 'mono' }, wallet.credits.toLocaleString())));
      // list
      clear(listEl);
      if (tab === 'knife') {
        for (const model of BLADE_MODELS) {
          const equipped = model.id === wallet.blade, have = owns('blade', model.id), viewing = model.id === bladeView;
          listEl.appendChild(h('button', {
            class:'wcard blade-card' + (viewing ? ' sel' : '') + (have ? ' owned' : ''), style:`--rar:${RARITY_COLOR[model.rarity]}`,
            'data-id':'blade-' + model.id, 'aria-pressed':String(viewing),
            onclick:()=>{
              this.shopBlade = model.id;
              this.shopConfirm = null;
              audio.play('ui_click',1,1,'ui');
              if (have) { equipBlade(model.id); this.session?.setLoadout(settings.loadout as [WeaponId, WeaponId]); }
              update();
            },
          },itemArt('blade',model.id,'shop-sw shop-thumb',{shape:'wide'}),
            h('div',null,h('div',{class:'wc-cls',style:'color:var(--rar)'},`${model.rarity.toUpperCase()} · ${model.style}`),
              h('div',{class:'wc-name'},model.name),
              h('div',{class:`wc-eq${have ? '' : ' price'}`},equipped ? 'EQUIPPED' : have ? 'OWNED · CLICK TO EQUIP' : model.crate ? `CRATE · ${model.crate.toUpperCase()}` : `${model.price.toLocaleString()} CR`))));
        }
      } else {
        for (const it of items) listEl.appendChild(h('button', { class: `wcard shop-card${it.id === sel.id ? ' sel' : ''}${owns(tab, it.id) ? ' owned' : ''}`, 'data-id': it.id, style: `--rar:${RARITY_COLOR[it.rarity]}`, onclick: () => { if (this.shopSel === it.id) return; this.shopSel = it.id; this.shopConfirm = null; audio.play('ui_click', 1, 1, 'ui'); update(); } },
          tab === 'emote' ? h('i', { class: 'shop-sw shop-gesture', innerHTML: emoteIcon(it.id) }) : it.thumb ? h('img', { src: it.thumb, alt: it.name, draggable: false })
            : itemArt(tab, it.id, 'shop-sw shop-thumb', { shape: 'wide', weapon: this.shopWeapon, blade: bladeView }),
          h('div', null, h('div', { class: 'wc-cls', style: 'color:var(--rar)' }, `${it.rarity.toUpperCase()} · ${it.sub}`), h('div', { class: 'wc-name' }, it.name), h('div', { class: `wc-eq${owns(tab, it.id) ? '' : ' price'}` }, state(it)))));
      }
      listEl.scrollTop = st; listEl.scrollLeft = stx;
      if ((tab === 'background' || tab === 'skin') && resetScroll) requestAnimationFrame(() => {
        if (listEl.isConnected) listEl.querySelector('.sel')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      });
      // actions
      const p = price(tab, sel.id);
      const actions: HTMLElement[] = [];
      const equipLoadout = () => this.session?.setLoadout(settings.loadout as [WeaponId, WeaponId]);
      if (!ownedSel && sel.crate) {
        const crate = sel.crate;
        actions.push(h('button', { class: 'btn primary', 'data-id': 'goto-crate', onclick: () => openCrateOverlay(crate, this.storeHooks, () => update()) }, `Win it in ${crateLabel(crate).toLowerCase().replace(/^./, c => c.toUpperCase())}s`));
      } else if (!ownedSel) {
        const can = wallet.credits >= p;
        const confirming = this.shopConfirm === sel.id;
        actions.push(h('button', { class: `btn primary${can ? '' : ' disabled'}`, 'data-id': 'buy', disabled: !can, onclick: () => {
          if (!confirming) { this.shopConfirm = sel.id; update(); return; }
          if (buy(tab, sel.id)) {
            audio.play('kill', 0.7, 1.2, 'ui');
            this.toast(`${sel.name} unlocked`);
            if (tab === 'knife') equipFinish('knife', sel.id);
            if (tab === 'skin') equipSkin(sel.id);
            if (tab === 'finish') equipFinish(this.shopWeapon, sel.id);
            if (tab === 'background') selectArt('background', sel.id);
            else if (tab !== 'emote') equipLoadout();
          }
          this.shopConfirm = null; update();
        }, innerHTML: `${ICONS.cart}<span>${can ? (confirming ? `Confirm · ${p.toLocaleString()} CR` : `Buy · ${p.toLocaleString()} CR`) : `Need ${(p - wallet.credits).toLocaleString()} more CR`}</span>` }));
      } else if (tab === 'background') {
        actions.push(profile.background === sel.id ? h('span', { class: 'mono dim' }, 'EQUIPPED') :
          h('button', { class: 'btn primary', 'data-id': 'equip', onclick: () => { selectArt('background', sel.id); update(); } }, 'Equip wallpaper'));
      } else if (tab === 'knife') {
        actions.push(equippedFinish('knife') === sel.id ? h('span', { class: 'mono dim' }, 'EQUIPPED') :
          h('button', { class: 'btn primary', 'data-id': 'equip', onclick: () => {
            equipFinish('knife', sel.id); equipLoadout(); update();
          } }, 'Equip'));
      } else if (tab === 'emote') {
        actions.push(h('div', { class: 'wheel-slots' }, h('span', { class: 'mono' }, 'CHOOSE WHEEL SLOT'),
          h('div', null, ...wallet.wheel.map((id, i) => {
            const name = EMOTES.find(e => e.id === id)!.name;
            return h('button', { class: id === sel.id ? 'chosen' : '', title: name, 'aria-label': 'Slot ' + (i + 1) + ' · ' + name,
              'data-id': 'slot-' + i, 'aria-pressed': String(id === sel.id),
              onclick: () => { equipEmote(sel.id, i); update(); } },
              h('i', { innerHTML: emoteIcon(id) }), String(i + 1));
          }))));
      } else if (tab === 'skin') {
        actions.push(wallet.skin === sel.id ? h('span', { class: 'mono dim' }, 'EQUIPPED') : h('button', { class: 'btn primary', 'data-id': 'equip', onclick: () => { equipSkin(sel.id); equipLoadout(); update(); } }, 'Equip'));
      } else if (tab === 'finish') {
        actions.push(equippedFinish(this.shopWeapon) === sel.id ? h('span', { class: 'mono dim' }, `ON ${WEAPONS[this.shopWeapon].name}`) : h('button', { class: 'btn primary', 'data-id': 'equip', onclick: () => { equipFinish(this.shopWeapon, sel.id); equipLoadout(); update(); } }, `Apply to ${WEAPONS[this.shopWeapon].name}`));
      } else {
        const w = sel.id as WeaponId;
        const slotIx = WEAPONS[w].slot === 'primary' ? 0 : 1;
        actions.push(settings.loadout[slotIx] === w ? h('span', { class: 'mono dim' }, 'EQUIPPED') : h('button', { class: 'btn primary', 'data-id': 'equip', onclick: () => { settings.loadout[slotIx] = w; saveSettings(); equipLoadout(); update(); } }, `Equip as ${slotIx === 0 ? 'primary' : 'sidearm'}`));
      }
      if (!ownedSel && sel.dropTier) {
        const tier = sel.dropTier;
        actions.push(h('button', { class: 'btn', 'data-id': 'goto-crate',
          onclick: () => openCrateOverlay(tier, this.storeHooks, () => update()),
        }, `Try a ${crateLabel(tier)}`));
      }
      const view = bladeModel(bladeView);
      const modelRow = tab === 'knife' && !owns('blade', view.id) ? h('div', { class: 'shop-wrow blade-buy' },
        h('label', null, 'KNIFE  /  ' + view.name.toUpperCase()),
        view.crate
          ? h('button', { class: 'btn', 'data-id': 'blade-crate', onclick: () => openCrateOverlay(view.crate!, this.storeHooks, () => update()) }, `Crate exclusive · ${crateLabel(view.crate)}`)
          : (() => {
            const can = wallet.credits >= view.price, confirming = this.shopConfirm === 'blade:' + view.id;
            return h('button', { class: `btn primary${can ? '' : ' disabled'}`, disabled: !can, 'data-id': 'buy-blade', onclick: () => {
              if (!confirming) { this.shopConfirm = 'blade:' + view.id; update(); return; }
              if (buy('blade', view.id)) { equipBlade(view.id); audio.play('kill', 0.7, 1.2, 'ui'); this.toast(`${view.name} unlocked`); equipLoadout(); }
              this.shopConfirm = null; update();
            }, innerHTML: `${ICONS.cart}<span>${can ? (confirming ? `Confirm · ${view.price.toLocaleString()} CR` : `Buy knife · ${view.price.toLocaleString()} CR`) : `Need ${(view.price - wallet.credits).toLocaleString()} more CR`}</span>` });
          })()) : null;
      const bladeRow = tab === 'knife' ? h('div', { class: 'shop-wrow' },
        h('label', null, 'FINISH  /  '+view.name.toUpperCase()),
        h('div',{class:'blade-finishes'},...items.map(it=>h('button',{
          class:'flux-swatch', 'data-id':it.id,'aria-label':it.name+' · '+state(it),
          'aria-pressed':String(it.id===sel.id),title:it.name+' · '+state(it),
          style:'--flux:'+it.swatch, onclick:()=>{
            this.shopSel=it.id; this.shopConfirm=null;
            audio.play('ui_click',1,1,'ui'); update();
          }
        },itemArt('knife',it.id,'flux-art',{shape:'wide',blade:bladeView}),h('i'), h('small',null,owns(tab,it.id) ? (equippedFinish('knife')===it.id ? 'EQUIPPED' : it.name.split(' ')[0]) : it.crate ? 'CRATE' : price(tab,it.id)+' CR'))))) : null;
      const weaponRow = tab === 'finish' ? h('div', { class: 'shop-wrow' }, h('label', null, 'PREVIEW ON'),
        h('div', { class: 'seg' }, ...WEAPON_IDS.filter(w => w !== 'knife' && weaponUnlocked(w)).map((w) => h('button', { class: w === this.shopWeapon ? 'on' : '', 'data-id': 'w-' + w, onclick: () => { if (this.shopWeapon === w) return; this.shopWeapon = w; update(); } }, WEAPONS[w].name.replace(' SIDEARM', ''))))) : null;
      clear(detailEl);
      detailEl.append(
        h('div', { class: 'wd-head' }, h('div', { class: 'wd-name' }, sel.name), h('div', { class: 'wd-cls', style: `color:${RARITY_COLOR[sel.rarity]}` }, `${sel.rarity.toUpperCase()} · ${sel.sub}`)),
        h('div', { class: 'wd-blurb' }, sel.blurb),
        ...(tab === 'skin' ? [h('div', { class: 'skin-portrait' },
          h('img', { src: artUrl('portrait', sel.id), alt: '' }),
          h('span', null, `Includes the ${sel.name} profile picture`))] : []),
        ...(sel.crate && !ownedSel ? [h('div', { class: 'wd-note mono' }, `CRATE EXCLUSIVE  ·  FOUND IN ${crateLabel(sel.crate)}S${sel.crate === 'apex' ? '' : ' AND ABOVE'}`)] : []),
        ...(modelRow ? [modelRow] : []),
        ...(bladeRow ? [bladeRow] : []),
        ...(weaponRow ? [weaponRow] : []),
        h('div', { class: 'row', style: 'margin-top:14px' }, ...actions),
        h('button', { class: 'cr-link', onclick: () => this.openCredits() }, 'How do I earn CR?'));
      this.uiSounds(tabsEl); this.uiSounds(listEl); this.uiSounds(detailEl);
      this.refocus(listEl, focusId) ; this.refocus(detailEl, focusId);
      showPreview();
    };
    update(true);
    const el = this.sub('Catalog', this.session ? 'Pause / Shop / Catalog' : 'Main / Shop / Catalog',
      h('div', { class: 'loadout shop' },
        h('div', { style: 'display:flex;flex-direction:column;min-height:0' }, tabsEl, listEl),
        h('div', { class: 'wdetail' }, pv, detailEl)));
    shopScroll(el, listEl);
    requestAnimationFrame(showPreview);
    return el;
  }

  private nameEditor() {
    const input = h('input',{type:'text',value:settings.playerName,maxLength:16,'aria-label':'Player name',autocomplete:'off'});
    const save = () => {
      if (!input.value.replace(/[^\p{L}\p{N} _.-]/gu,'').trim()) {
        this.toast('Enter a player name');
        input.focus();
        return;
      }
      settings.playerName = sanitizeName(input.value);
      saveSettings();
      this.render();
      this.toast('Player name saved');
    };
    input.addEventListener('keydown',e=>{ if (e.key==='Enter') {e.preventDefault();save();} });
    return h('div',{class:'name-editor'},
      h('label',null,'Player name',input),
      h('button',{class:'btn primary small',onclick:save},'Save name'),
      h('small',null,'Up to 16 characters. Shown in your next match.'));
  }

  private artPicker(kind: ArtKind): HTMLElement {
    const title = kind === 'portrait' ? 'Profile picture' : 'Lobby background';
    const items = PROFILE_ART[kind];
    const choices = items.map(({ id, name, crate, price }) => {
      const locked = !owns(kind, id);
      const skin = kind === 'portrait' && !crate;
      const source = skin ? 'Skin' : crate ?? `${price.toLocaleString()} CR`;
      const hint = skin ? `Included with the ${name} skin` :
        crate ? `Chance to win in a ${crateLabel(crate)}` : `Preview in Catalog · ${source}`;
      return h('button', {
        class: 'portrait-option' + (locked ? ' locked' : ''), 'aria-pressed': String(id === profile[kind]),
        title: locked ? `${name} · ${hint}` : name, 'data-art': id,
        onclick: () => {
          if (locked) {
            if (kind === 'background') { this.openCatalog('background', id); return; }
            if (!crate) { this.openCatalog('skin', id); return; }
            const opened = wallet.opened;
            openCrateOverlay(crate, this.storeHooks, () => { if (wallet.opened !== opened) this.render(); });
            return;
          }
          if (profile[kind] === id || !selectArt(kind, id)) return;
          choices.forEach((button, i) => button.setAttribute('aria-pressed', String(items[i].id === id)));
          const chip = this.ui.querySelector<HTMLImageElement>('.chip-portrait');
          if (kind === 'portrait' && chip) chip.src = artUrl(kind, id);
        },
      }, h('img', { src: artUrl(kind, id), alt: '' }), h('span', null, name),
      locked ? h('small', null, h('i', { innerHTML: ICONS.lock }), source) : null);
    });
    if (kind === 'portrait') {
      return h('section', { class: 'portrait-picker portrait-grid', 'aria-label': title },
        h('div', null, h('h2', null, title, h('span', null, 'Each skin unlocks its portrait')),
          h('div', { class: 'portrait-options skin-grid' }, choices.filter((_, i) => !items[i].crate))),
        h('div', null, h('h2', null, 'Crate exclusives'),
          h('div', { class: 'portrait-options emblem-grid' }, choices.filter((_, i) => items[i].crate))));
    }
    return h('section', { class: 'portrait-picker', 'aria-label': title },
      h('h2', null, title), h('div', { class: 'portrait-options background-grid' }, choices));
  }

  private lobbyWeapon(): HTMLElement {
    const choices = ownedLoadout(settings.loadout).map((id, i) => h('button', {
      class: profile.lobbySlot === i ? 'on' : '', 'aria-pressed': String(profile.lobbySlot === i),
      onclick: () => {
        profile.lobbySlot = i === 1 ? 1 : 0;
        saveProfile();
        choices.forEach((button, j) => {
          button.classList.toggle('on', i === j);
          button.setAttribute('aria-pressed', String(i === j));
        });
      },
    }, `${i === 0 ? 'Primary' : 'Sidearm'} · ${WEAPONS[id].name}`));
    return h('section', { class: 'portrait-picker', 'aria-label': 'Lobby weapon' },
      h('h2', null, 'Lobby weapon'), h('div', { class: 'seg' }, choices));
  }

  private profileMenu(): HTMLElement {
    const p = profile;
    const lv = level(p.xp);
    const stat = (label: string, v: string) => h('div', { class: 'stat-c' }, h('label', null, label), h('b', null, v));
    const fav = Object.entries(p.weaponKills).sort((a, b) => b[1] - a[1])[0];
    return this.sub('Profile', 'Main / Profile',
      accountPanel({ toast: (msg) => this.toast(msg, 4000), onSwapped: () => this.render() }),
      this.nameEditor(),
      this.artPicker('portrait'),
      this.artPicker('background'),
      this.lobbyWeapon(),
      h('div', { class: 'lvl' }, h('span', { class: 'lvl-n' }, `LEVEL ${lv.level}`), h('div', { class: 'lvl-bar' }, h('i', { style: `width:${Math.round(lv.progress * 100)}%` })), h('span', { class: 'mono dim', style: 'font-size:11px' }, `${p.xp} XP`)),
      h('div', { class: 'h2' }, 'Career'),
      h('div', { class: 'stats' },
        stat('Matches', String(p.matches)), stat('Wins', String(p.wins)), stat('Kills', String(p.kills)), stat('K / D', (p.kills / Math.max(1, p.deaths)).toFixed(2)),
        stat('Accuracy', p.shots ? `${Math.round((p.hits / p.shots) * 100)}%` : '—'), stat('Headshots', String(p.headshots)),
        stat('Win rate', p.matches ? `${Math.round((p.wins / p.matches) * 100)}%` : '—'), stat('Favourite', fav ? WEAPONS[fav[0] as WeaponId]?.name ?? '—' : '—')),
      h('div', { class: 'h2' }, 'Time trial records'),
      h('div', { class: 'list' },
        h('div', { class: 'list-row head' }, h('span', null, 'Route'), h('span', null, 'Best'), h('span', null, 'Medal'), h('span', null, 'Date')),
        ...Object.values(MAPS).filter((m) => m.trial).map((m) => {
          const pr = trialPR(m.id);
          return h('div', { class: 'list-row' }, h('span', null, m.name), h('span', { class: 'mono' }, pr ? fmtTime(pr.time) : '—'), h('span', { class: 'mono' }, pr ? medal(pr.time, m) : '—'), h('span', { class: 'mono dim' }, pr ? new Date(pr.date).toLocaleDateString() : '—'));
        })),
    );
  }

  // ---- settings
  private settingsTab = 'controls';
  private settingsMenu(): HTMLElement {
    const tabs: [string, string][] = [['controls', 'Controls'], ['keys', 'Keybinds'], ['video', 'Video'], ['audio', 'Audio'], ['crosshair', 'Crosshair'], ['touch', 'Touch & Pad'], ['game', 'Gameplay']];
    const body = h('div', { class: 'sbody' });
    const S = settings as any;
    const apply = () => { saveSettings(); this.hud.applyCrosshair(); this.touch.applyStyle(); this.hud.applyTeamColors(); };
    const label = (t: string, hint?: string) => h('label', null, t, hint ? h('small', null, hint) : null);
    const slider = (t: string, key: string, min: number, max: number, step: number, fmt = (v: number) => v.toFixed(2), obj: any = S, after?: () => void, hint?: string) => {
      const val = h('span', { class: 'val' }, fmt(obj[key]));
      const inp = h('input', { type: 'range', min, max, step, value: obj[key] }) as HTMLInputElement;
      inp.addEventListener('input', () => { obj[key] = parseFloat(inp.value); val.textContent = fmt(obj[key]); apply(); after?.(); });
      return h('div', { class: 'field' }, label(t, hint), inp, val);
    };
    const toggle = (t: string, key: string, obj: any = S, after?: () => void, hint?: string) => {
      const tg = h('button', { class: `toggle${obj[key] ? ' on' : ''}`, 'aria-label': t });
      tg.addEventListener('click', () => { obj[key] = !obj[key]; tg.classList.toggle('on', obj[key]); apply(); after?.(); audio.play('ui_click', 1, 1, 'ui'); });
      return h('div', { class: 'field' }, label(t, hint), h('span'), tg);
    };
    const choice = (t: string, key: string, opts: [any, string][], obj: any = S, after?: () => void, hint?: string) =>
      h('div', { class: 'field' }, label(t, hint), this.seg(opts, obj[key], (v) => { obj[key] = v; apply(); after?.(); }), h('span'));
    const reQuality = () => {
      this.renderer.applyQuality();
      this.renderer.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true; });
    };
    switch (this.settingsTab) {
      case 'controls': {
        const mm = this.input.mouseMode;
        body.append(h('div', { class: 'warn-note mouse-only', style: mm === 'raw' ? 'border-left-color:var(--blue);background:rgba(122,156,192,.08)' : '' },
          mm === 'raw' ? 'Mouse: RAW input active — the browser sends unaccelerated sensor counts, independent of your OS pointer speed.'
            : mm === 'os' ? (LINUX_FIREFOX
              ? 'Mouse: Firefox on Linux discards sub-pixel mouse motion, so with a reduced system pointer speed very slow movements may not turn your aim. Chrome handles this correctly — play in Chrome for full mouse precision (no system settings needed).'
              : 'Mouse: raw input is not available in this browser, so your system pointer speed applies. If very slow movements don\'t register, try Chrome, or raise the system pointer speed and lower the in-game sensitivity.')
            : 'Mouse: input mode is detected when you enter a match.'));
        body.append(
          slider('Mouse sensitivity', 'sensitivity', 0.1, 4, 0.01),
          slider('ADS sensitivity', 'adsSensitivity', 0.3, 1.5, 0.01, undefined, S, undefined, 'Relative to hip-fire, zoom-normalised'),
          slider('Scope sensitivity', 'scopeSensitivity', 0.3, 1.5, 0.01, undefined, S, undefined, 'Magnified sniper optic'),
          toggle('Invert Y', 'invertY'), toggle('Raw mouse input', 'rawInput', S, undefined, 'Bypasses OS acceleration where supported'),
          toggle('Auto sprint', 'autoSprint'), toggle('Toggle sprint', 'toggleSprint'), toggle('Toggle crouch', 'toggleCrouch'), toggle('Toggle aim', 'toggleAds'),
          toggle('Fullscreen in matches', 'fullscreen', S, () => this.toggleFullscreen(settings.fullscreen), 'Also lets Chromium browsers capture Ctrl+W & co.'),
        );
        break;
      }
      case 'keys': {
        const names: [keyof Keybinds, string][] = [['forward', 'Forward'], ['back', 'Back'], ['left', 'Left'], ['right', 'Right'], ['jump', 'Jump / double jump'], ['crouch', 'Crouch / slide'], ['sprint', 'Sprint'], ['reload', 'Reload'], ['swap', 'Swap weapon'], ['slot1', 'Primary'], ['slot2', 'Sidearm'], ['slot3', 'Knife'], ['inspect', 'Inspect weapon'], ['camera', 'Switch camera'], ['emote', 'Emote wheel'], ['chat', 'Chat'], ['inventory','Battle Royale inventory'], ['use', 'View loot / restart trial'], ['heal', 'Medkit / last trial gate'], ['scoreboard', 'Scoreboard']];
        const counts = new Map<string, number>();
        for (const [k] of names) counts.set(settings.keys[k], (counts.get(settings.keys[k]) ?? 0) + 1);
        const risky = names.filter(([k]) => RISKY_KEYS.has(settings.keys[k]));
        const dupes = names.filter(([k]) => (counts.get(settings.keys[k]) ?? 0) > 1);
        if (risky.length) body.append(h('div', { class: 'warn-note' }, `${risky.map(([, l]) => l).join(', ')} ${risky.length > 1 ? 'are' : 'is'} bound to a modifier key. Combined with movement keys this triggers browser shortcuts — Ctrl+W closes the tab and cannot be blocked by a web page. Use C (default) or another key, or play in fullscreen mode.`));
        if (dupes.length) body.append(h('div', { class: 'warn-note' }, `Duplicate bindings: ${dupes.map(([, l]) => l).join(', ')}.`));
        for (const [k, lbl] of names) {
          const code = settings.keys[k];
          const b = h('button', { class: `keybind${RISKY_KEYS.has(code) || (counts.get(code) ?? 0) > 1 ? ' conflict' : ''}` }, keyLabel(code));
          b.addEventListener('click', () => {
            b.classList.add('listening'); b.textContent = 'PRESS A KEY'; this.capturingKey = true;
            const on = (e: KeyboardEvent) => {
              e.preventDefault(); e.stopPropagation();
              window.removeEventListener('keydown', on, true);
              setTimeout(() => (this.capturingKey = false), 50);
              if (e.code !== 'Escape') { settings.keys[k] = e.code; saveSettings(); }
              this.render();
            };
            window.addEventListener('keydown', on, true);
          });
          body.append(h('div', { class: 'field' }, label(lbl), h('span'), b));
        }
        body.append(h('div', { class: 'row', style: 'margin-top:16px' }, h('button', { class: 'btn small', onclick: () => { settings.keys = { ...DEFAULT_KEYS }; saveSettings(); this.render(); } }, 'Reset keybinds')));
        body.append(h('div', { class: 'dim', style: 'margin-top:14px;font-size:15px' }, 'Mouse: left fire, right aim. Esc pauses. F3 shows the movement debug overlay.'));
        break;
      }
      case 'video':
        body.append(
          choice('Quality preset', 'quality', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']] as [Quality, string][], S, () => { reQuality(); this.toast('Materials update on next map load'); }),
          slider('Field of view', 'fov', 80, 120, 1, (v) => `${v}°`),
          slider('Render scale', 'renderScale', 0.5, 1.5, 0.05, (v) => `${Math.round(v * 100)}%`, S, reQuality),
          toggle('Dynamic resolution', 'dynamicResolution', S, undefined, 'Holds the target frame rate on heavy scenes'),
          choice('Bullet tracers', 'tracers', [['off', 'Off'], ['enemy', 'Enemies'], ['all', 'All']]),
          choice('Target FPS', 'targetFps', [[60, '60'], [90, '90'], [120, '120'], [144, '144'], [240, '240']]),
          choice('FPS cap', 'fpsCap', [[0, 'Off'], [60, '60'], [144, '144'], [240, '240']]),
          toggle('Shadows', 'shadows', S, reQuality),
          toggle('Ambient occlusion', 'ambientOcclusion', S, reQuality, 'Screen-space AO, Ultra preset'),
          toggle('Bloom', 'bloom', S, reQuality, 'Subtle glow on lights. High & Ultra'),
          toggle('View bob', 'viewBob'), toggle('Speed FOV kick', 'speedFov'),
          toggle('Show FPS', 'showFps'), toggle('Show ping', 'showPing'), toggle('Show speed', 'showSpeed'),
        );
        break;
      case 'audio':
        body.append(slider('Master', 'masterVolume', 0, 1, 0.01, (v) => `${Math.round(v * 100)}`), slider('Music', 'musicVolume', 0, 1, 0.01, (v) => String(Math.round(v * 100))), slider('Effects', 'sfxVolume', 0, 1, 0.01, (v) => `${Math.round(v * 100)}`), slider('Hit & kill sounds', 'hitSoundVolume', 0, 1, 0.01, (v) => `${Math.round(v * 100)}`));
        break;
      case 'crosshair': {
        const C = settings.crosshair as any;
        const preview = h('div', { class: 'xh-preview' });
        const updPrev = () => {
          clear(preview);
          const x = h('div', { class: 'xhair' }, h('i', { class: 'xl t' }), h('i', { class: 'xl b' }), h('i', { class: 'xl l' }), h('i', { class: 'xl r' }), h('i', { class: 'xdot' }), h('i', { class: 'xcircle' }));
          x.style.cssText = `left:70px;top:70px;--xc:${C.color};--xlen:${C.size}px;--xth:${C.thickness}px;--xo:${C.outline ? 1 : 0};--xgap:${C.gap}px;opacity:${C.opacity}`;
          x.dataset.style = C.style; x.classList.toggle('with-dot', C.dot || C.style === 'dot');
          preview.appendChild(x);
        };
        updPrev();
        const colors = ['#f2f0eb', '#7fd4ff', '#ffe066', '#ff6b5a', '#9df0a8', '#ff7ae0'];
        body.append(
          h('div', { class: 'row', style: 'margin:4px 0 10px' }, preview),
          choice('Style', 'style', [['cross', 'Cross'], ['dot', 'Dot'], ['circle', 'Circle'], ['chevron', 'T']], C, updPrev),
          h('div', { class: 'field' }, label('Color', 'High-contrast presets for any background'), h('div', { class: 'swatches' }, ...colors.map((c) => h('button', { class: `swatch${C.color === c ? ' on' : ''}`, style: `background:${c}`, 'aria-label': c, onclick: () => { C.color = c; apply(); this.render(); } }))), h('span')),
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
          toggle('Aim assist', 'aimAssist', S, undefined, 'Touch & controller only — never applies to mouse'),
          slider('Controller sensitivity', 'padSensitivity', 0.2, 3, 0.05), slider('Stick deadzone', 'padDeadzone', 0.02, 0.4, 0.01),
          h('div', { class: 'row', style: 'margin-top:16px' }, h('button', { class: 'btn small', onclick: () => { const previousStack = this.stack; this.hideUi(); this.touch.startEditing(() => { this.stack = previousStack; this.render(); }); } }, 'Edit touch layout')),
        );
        break;
      case 'game': {
        const presetKey = Object.entries(TEAM_PRESETS).find(([, v]) => v.friend === settings.teamColors.friend && v.enemy === settings.teamColors.enemy)?.[0] ?? 'default';
        body.append(
          this.nameEditor(),
          this.artPicker('portrait'),
          h('div', { class: 'field' }, label('Team colors', 'Colorblind-safe presets for friendlies / enemies'), this.seg([['default', 'Default'], ['deutan', 'Deutan'], ['protan', 'Protan'], ['tritan', 'Tritan']], presetKey, (v) => { settings.teamColors = { ...TEAM_PRESETS[v] }; apply(); }), h('span')),
          slider('Interface scale', 'uiScale', 0.8, 1.4, 0.05, (v) => `${Math.round(v * 100)}%`, S, () => this.applyUiScale(), 'Menus and HUD text size'),
          toggle('High-contrast HUD', 'highContrastHud', S, () => this.hud.applyAccessibility(), 'Solid backing behind HUD text'),
          toggle('Visualize sounds', 'soundCues', S, undefined, 'On-screen direction markers for nearby gunfire & footsteps'),
          toggle('Haptic feedback', 'haptics', S, undefined, 'Vibration on hits and damage (supported phones)'),
          toggle('Show chat', 'chat', S, undefined, 'Messages from other players during matches'),
          toggle('Chat filter', 'chatFilter', S, undefined, 'Masks common swear words and slurs'),
          toggle('Damage numbers', 'damageNumbers'), toggle('Reduce motion', 'reduceMotion', S, undefined, 'Still wallpapers and less camera bob, roll and FOV kick'),
          h('div', { class: 'row', style: 'margin-top:20px' }, h('button', { class: 'btn small', onclick: () => { resetSettings(); apply(); this.applyUiScale(); reQuality(); this.render(); } }, 'Reset all settings')),
        );
        break;
      }
    }
    return this.sub('Settings', this.session ? 'Pause / Settings' : 'Main / Settings',
      h('div', { class: 'settings' },
        h('div', { class: 'stabs' }, ...tabs.map(([id, lbl]) => h('button', { class: this.settingsTab === id ? 'on' : '', onclick: () => { this.settingsTab = id; this.render(); } }, lbl))),
        body));
  }

  private pauseMenu(): HTMLElement {
    const s = this.session!;
    const navBtn = (lbl: string, fn: () => void, primary = false) => h('button', { class: `nav-btn${primary ? ' primary' : ''}`, onclick: () => { audio.play('ui_click', 1, 1, 'ui'); fn(); } }, lbl);
    const code = s.t.roomCode;
    return h('div', { class: 'screen scrim' }, h('div', { class: 'pause' },
      h('div', { class: 'brand', style: 'margin-bottom:36px' }, h('div', { class: 'logo', style: 'font-size:44px' }, 'PAUSED'), h('div', { class: 'logo-sub' }, `${s.t.map.name.toUpperCase()} · ${MODE_INFO[s.t.cfg.mode].name.toUpperCase()}${s.t.kind === 'online' ? ' · ONLINE (MATCH CONTINUES)' : ''}`)),
      code ? h('div', { class: 'row', style: 'margin:-14px 0 28px' }, h('span', { class: 'mono dim', style: 'font-size:12px' }, 'ROOM'), h('span', { class: 'mono', style: 'font-size:22px;letter-spacing:.2em' }, code),
        h('button', { class: 'btn small', onclick: () => { navigator.clipboard?.writeText(`${location.origin}${location.pathname}?room=${code}`); this.toast('Invite link copied'); } }, 'Copy invite')) : null,
      h('div', { class: 'nav' },
        navBtn('Resume', () => this.requestPlay(), true),
        s.t.cfg.mode === 'trial' ? navBtn('Courses', () => this.browseTrials()) : navBtn('Loadout', () => this.go(this.loadoutMenu)),
        navBtn('Settings', () => this.go(this.settingsMenu)),
        s.t.kind === 'local' && s.t.cfg.mode !== 'range' ? navBtn(s.t.cfg.mode === 'trial' ? 'Restart run' : 'Restart match', () => { if (s.t.cfg.mode === 'trial') this.replayTrial(); else this.restartLocal(); }) : null,
        document.fullscreenEnabled ? navBtn(document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen', () => { this.toggleFullscreen(); this.render(); }) : null,
        navBtn('Leave match', () => this.leave()),
      ),
      h('div', { class: 'menu-foot' }, h('span', null, IS_TOUCH ? '' : 'ESC  RESUME')),
    ));
  }

  private endMenu(): HTMLElement {
    const r = this.lastResult!;
    const t = this.session!.t;
    return resultsScreen(r, MODE_INFO[r.mode], t.localId, {
      replay: t.kind === 'local' ? () => this.restartLocal() : undefined,
      stay: t.kind === 'online' && r.mode !== 'royale' ? () => this.requestPlay() : undefined,
      leave: () => this.leave(),
    });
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

  private connecting?: AbortController;
  private async startOnline(req: JoinRequest) {
    if (this.connecting || this.session) return;
    const ctl = this.connecting = new AbortController();
    const status = h('div', { class: 'mono', style: 'font-size:13px;color:var(--accent);letter-spacing:.1em' }, 'CONNECTING…');
    const overlay = h('div', { class: 'screen scrim-full', style: 'display:grid;place-items:center' }, h('div', { style: 'text-align:center' }, h('div', { class: 'h1' }, 'Online'), h('div', { style: 'height:12px' }), status,
      h('div', { class: 'dim', style: 'margin-top:10px;font-size:15px' }, serverUrl()),
      h('button', { class: 'btn', style: 'margin-top:22px', onclick: () => ctl.abort() }, 'Cancel')));
    clear(this.ui); this.ui.appendChild(overlay);
    try {
      const t = await connectOnline(settings.playerName, settings.loadout as [WeaponId, WeaponId], req, (s) => (status.textContent = s.toUpperCase()), ctl.signal);
      this.lastMatch = null;
      t.onDisconnect = (reason) => { if (this.session?.t === t) { this.endSession(); this.home(); this.toast(reason); } };
      this.beginSession(t);
      if (req.kind === 'create' && !t.cfg.race && t.cfg.mode !== 'royale') this.toast(`Room ${t.roomCode} — share the code or the invite link`, 5000);
    } catch (e: any) {
      this.render();
      if (!ctl.signal.aborted) this.toast(e?.message ?? 'Connection failed', 4000);
    } finally { this.connecting = undefined; }
  }

  private beginSession(t: Transport) {
    this.hideUi();
    const s = new GameSession(this.renderer, this.input, this.hud, t);
    this.session = s;
    audio.inMatch(true);
    s.onEnd = (r) => {
      this.inventory = undefined; s.inventoryOpen = false;
      this.awaitingLock = false;
      this.showClickPrompt(false);
      this.lastResult = r;
      this.hideUi();
      this.input.enabled = false;
      this.input.releaseAll();
      this.hud.showBoard(false);
      this.touch.show(false);
      // Keep the final play in view while effects and the kill feed finish.
      this.hud.showEnd(matchOutcome(r));
      window.setTimeout(() => {
        if (this.session !== s || !s.ended || this.lastResult !== r) return;
        this.hud.hideEnd();
        this.input.unlock();
        this.go(this.endMenu);
      }, RESULTS_DELAY_MS);
      if (t.kind === 'online' && t.cfg.mode !== 'royale') {
        // match restarts on the server after intermission
        const check = setInterval(() => { if (!this.session || this.session.t !== t) { clearInterval(check); return; } if (!this.session.ended) { clearInterval(check); this.input.enabled = true; this.requestPlay(); } }, 500);
      }
    };
    this.hud.show(true);
    this.touch.show(IS_TOUCH);
    this.touch.setModeButtons(t.cfg.mode, t.cfg.mode === 'trial' && (!!t.map.trial?.difficulty || !!t.cfg.race), !!t.cfg.race);
    document.body.classList.add('ingame');
    this.input.enabled = true;
    if (settings.fullscreen && !document.fullscreenElement) this.toggleFullscreen(true);
    if (t.cfg.race) this.syncRaceRoom(s);
    else if (t.kind === 'online' && t.cfg.mode === 'royale') this.syncRoyaleLobby(s);
    else if (!IS_TOUCH) { s.setPaused(true); this.requestPlay(); }

  }

  private endSession() {
    if (!this.session) return;
    this.inventory = undefined;
    this.session.dispose();
    this.session = null;
    audio.inMatch(false);
    this.hud.show(false);
    this.hud.showBoard(false);
    this.touch.show(false);
    this.input.unlock();
    this.input.enabled = false;
    this.input.releaseAll();
    this.awaitingLock = false;
    this.showClickPrompt(false);
    document.body.classList.remove('ingame');
  }

  private leave() {
    this.endSession();
    this.home();
  }

  private awaitingLock = false;
  private mouseHintShown = false;
  private pausedAt = 0;
  capturingKey = false;
  private clickPrompt: HTMLElement | null = null;

  private togglePause(force?: boolean) {
    const s = this.session;
    if (!s || s.ended) return;
    const pause = force ?? !s.paused;
    if (!pause) { this.requestPlay(); return; }
    if (s.paused && this.stack.length) return;
    this.inventory = undefined; s.inventoryOpen = false;
    // offline matches freeze; online keeps running underneath
    s.setPaused(true);
    this.input.enabled = false;
    s.closeWheel(false);
    this.hud.showBoard(false);
    this.pausedAt = performance.now();
    this.awaitingLock = false;
    this.showClickPrompt(false);
    this.input.unlock();
    this.input.releaseAll();
    this.stack = [this.pauseMenu];
    this.render();
    this.touch.show(false);
  }

  /**
   * Return to gameplay. On desktop the game only resumes once the browser has actually granted
   * pointer lock; if it refuses (e.g. Chrome's cooldown right after Esc), a click prompt appears.
   */
  private requestPlay() {
    if (!this.session) return;
    const padTrial = this.session.t.cfg.mode === 'trial' && this.input.device === 'pad';
    if (IS_TOUCH || this.input.device === 'touch' || this.input.locked || padTrial) { this.resumeNow(); return; }
    this.awaitingLock = true;
    this.hideUi();
    this.input.lock();
  }

  private resumeNow() {
    const s = this.session;
    if (!s) return;
    this.awaitingLock = false;
    this.showClickPrompt(false);
    this.hideUi();
    this.input.releaseAll();
    if (s.t.cfg.mode === 'trial' && this.input.device === 'pad') this.input.releaseMenuButtons();
    this.input.enabled = true;
    s.setPaused(false);
    this.touch.show(IS_TOUCH);
  }

  private showClickPrompt(v: boolean) {
    if (!v) { this.clickPrompt?.remove(); this.clickPrompt = null; return; }
    if (this.clickPrompt) return;
    const el = h('button', { class: 'click-prompt', onclick: () => { this.input.lock(); } }, h('span', null, 'CLICK TO RESUME'), h('em', null, 'The browser needs a click to capture the mouse.'));
    this.clickPrompt = el;
    document.body.appendChild(el);
  }

  private applyUiScale() { (this.ui.style as any).zoom = String(settings.uiScale); this.hud.applyAccessibility(); }

  private async toggleFullscreen(force?: boolean) {
    const on = force ?? !document.fullscreenElement;
    try {
      if (on && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' } as any);
        if (IS_TOUCH) (screen.orientation as any)?.lock?.('landscape').catch(() => {});
      }
      if (!on && document.fullscreenElement) await document.exitFullscreen();
    } catch { this.toast('Fullscreen is not available here'); }
    settings.fullscreen = !!document.fullscreenElement; saveSettings();
  }

  /** In fullscreen, Chromium browsers let us capture keys that otherwise trigger browser shortcuts (Ctrl+W, Ctrl+T, ...). */
  private applyKeyboardLock() {
    const kb = (navigator as any).keyboard;
    if (!kb?.lock) return;
    if (document.fullscreenElement) kb.lock(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyT', 'KeyF', 'KeyC', 'Tab', 'Space', 'ControlLeft', 'AltLeft', 'Digit1', 'Digit2']).catch(() => {});
    else kb.unlock?.();
  }
}
