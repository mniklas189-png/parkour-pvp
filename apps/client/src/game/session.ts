import { chestField, dropField } from '../render/chests';
import { stormWall } from '../render/worlds';
import { runnerSilhouette } from '../render/runner';
import { scenery, checkpointMarker } from '../render/scenery';
import * as THREE from 'three';
import {
  World, PlayerMove, WeaponState, InputCmd, Snapshot, NetPlayer, RosterEntry, EvType, SimEvent, Shot,
  newPlayerMove, newWeaponState, copyPlayerMove, copyWeaponState, simulateCmd, eyeHeight, WEAPONS, WEAPON_IDS,
  MoveState, MEV, BTN, DEG, clamp, lenXZ, MOVE, MAX_HEALTH, newTrace, MASK_SHOT, currentSpread, activeDef, HitZone, WeaponId,
  nearbyLoot, LOOT_TIERS, knifeOnly, nextSlot, stormAt, bladeModel, inputFrozen, EMOTES, EMOTE_COOLDOWN, emoteCancelled,
  BREACH_COUNTDOWN, BREACH_ROUNDS, BREACH_DEFUSE_RANGE, siteAt,
} from '@vr/shared';
import { BreachView } from './breach';
import { Renderer } from '../engine/renderer';
import { Input } from '../input/input';
import { settings, keyLabel, IS_TOUCH } from '../engine/settings';
import { buildMapMeshes } from '../render/mapMesh';
import { createMaterialLib, MaterialLib } from '../render/materials';
import { createSky } from '../render/sky';
import { Effects } from '../render/fx';
import { PlayerView, PlayerViews } from '../render/players';
import { emotePose, newPose } from '../render/emotes';
import { ViewModel } from '../render/viewmodels';
import { audio } from '../audio/audio';
import { Transport } from '../net/transport';
import type { Hud } from '../ui/hud';
import { profile, recordMatch, recordTrial, trialPR, saveGhost, loadGhost } from './profile';
import { wallet, award, matchReward, equippedEmotes, owns, WHEEL_SIZE } from './shop';
import { QUALITY_PRESETS } from '../engine/settings';

const RANGE_HIT = 1 << 20;
const DT = 1 / MOVE.tickRate;
const CAM_POSE = newPose();
const tr = newTrace();
const ZERO = { x: 0, y: 0, z: 0 };
const CAM_MIN = { x: -.15, y: -.15, z: -.15 };
const CAM_MAX = { x: .15, y: .15, z: .15 };
const CAM_ZERO = { x: 0, y: 0, z: 0 };
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3_ = new THREE.Vector3();

export interface MatchResult {
  mode: string; mapName: string; won: boolean; placement: number; kills: number; deaths: number; score: number;
  accuracy: number; headshots: number; roster: RosterEntry[]; winnerName: string; teamScores: [number, number]; myTeam: number; credits?: number;
}

interface InterpSample { tick: number; p: NetPlayer }

export class GameSession {
  readonly world: World;
  private mats: MaterialLib;
  private mapGroup: THREE.Group;
  private decor: THREE.Group;
  private checkpoint?: ReturnType<typeof checkpointMarker>;
  private sky: THREE.Mesh;
  readonly fx = new Effects();
  private players: PlayerViews;
  readonly vm: ViewModel;
  // prediction
  mv: PlayerMove = newPlayerMove();
  ws: WeaponState;
  private pending: InputCmd[] = [];
  private seq = 0;
  private acc = 0;
  private prevPos = new THREE.Vector3();
  private curPos = new THREE.Vector3();
  private smooth = new THREE.Vector3();
  viewYaw = 0;
  viewPitch = 0;
  private recoilP = 0; private recoilY = 0; private recoverTarget = -1;
  private seed = 0;
  // server state
  private clockTick = 0;
  private latestTick = 0;
  private interp = new Map<number, InterpSample[]>();
  /** Where each remote player was last drawn (interpolated), for aim assist. */
  private shownAt = new Map<number, { x: number; y: number; z: number; crouch: boolean }>();
  private assistSnap = 0;
  private assistPrevAds = 0;
  private assistId = -1;
  private assistYaw = 0;
  latest: Snapshot | null = null;
  roster = new Map<number, RosterEntry>();
  hp = MAX_HEALTH;
  alive = false;
  respawnT = 0;
  private killerId = -1;
  private storm?: ReturnType<typeof stormWall>;
  private breach?: BreachView;
  private updateDrops?: ReturnType<typeof dropField>;
  private updateChests?: ReturnType<typeof chestField>;
  private nextRadar = 0;
  private spectator?: NetPlayer;
  // camera feel
  private eyeH: number = MOVE.standEye;
  private dip = 0; private dipV = 0;
  private roll = 0;
  /** Landing roll progress 0..1 (1 = idle): drives a forward camera flip. */
  private rollT = 1;
  private moveEvents = 0;
  private fovK = 0;
  private stepDist = 0;
  private remoteStep = new Map<number, { d: number; x: number; z: number; state: number; vy: number }>();
  // trial
  trialStart = -1; trialSplits: number[] = []; trialDone = -1; private ghostRec: number[] = []; private ghost: number[] | null = null;
  private ghostMesh: THREE.Mesh | null = null;
  // range
  private guide = true;
  private drills = 0;
  private guideDoneAt = Infinity;
  private dmgWindow: { t: number; d: number }[] = [];
  inventoryOpen = false;
  wantsInventory = false;
  paused = false;
  ended = false;
  private time = 0;
  private hits = 0; private shotsFired = 0; private heads = 0;
  private streak = 0;
  onEnd: (r: MatchResult) => void = () => {};
  debug = false;

  constructor(private r: Renderer, private input: Input, private hud: Hud, readonly t: Transport) {
    const map = t.map;
    this.world = t.sim?.world ?? new World(map.brushes, map.gravityScale);
    this.players = new PlayerViews(this.world);
    this.mats = createMaterialLib(settings.quality, map.theme.palette, QUALITY_PRESETS[settings.quality].anisotropy);
    const shadows = r.gl.shadowMap.enabled;
    this.mapGroup = buildMapMeshes(map, this.world, this.mats, shadows);
    this.decor = scenery(map);
    if (t.cfg.mode === 'royale') {
      this.updateDrops = dropField(this.decor,map.royale?.chests.length ?? 0);
      if (map.royale) this.updateChests = chestField(this.decor, map.royale.chests);
      this.storm = stormWall();
      this.decor.add(this.storm);
    }
    if (t.cfg.mode === 'breach') {
      this.breach = new BreachView(map);
      this.decor.add(this.breach.group);
    }
    r.scene.add(this.decor);
    this.sky = createSky(map.theme);
    r.scene.add(this.mapGroup, this.sky, this.fx.group, this.players.group);
    r.applyTheme(map.theme);
    this.vm = new ViewModel(r.camera);
    this.vm.attachTo(r.vmScene);
    this.vm.compact = IS_TOUCH;
    this.fx.density = settings.quality === 'low' ? 0.5 : 1;
    this.ws = t.cfg.mode === 'royale' ? knifeOnly() : newWeaponState(settings.loadout[0] as WeaponId, settings.loadout[1] as WeaponId);
    this.vm.preload(WEAPON_IDS);
    t.onSnapshot = (s) => this.onSnapshot(s);
    t.onRoster = (list) => {
      this.roster.clear();
      for (const entry of list) this.roster.set(entry.id, entry);
      hud.setRoster(list, t.localId, t.cfg.mode);
    };
    t.onChat = (m) => {
      if (m.id === -1) { hud.chatLine('', m.text, 'sys'); return; }
      if (!settings.chat && m.id !== t.localId) return;
      const teams = this.teamGame;
      const kind = m.id === t.localId ? 'me' : teams && m.team === this.teamOf(t.localId) ? 'friend' : teams ? 'enemy' : 'other';
      hud.chatLine(m.name, m.text, kind);
      if (m.id !== t.localId) audio.play('ui_hover', 0.6, 1.4, 'ui');
    };
    hud.clearChat();
    if (t.cfg.mode === 'trial') {
      this.checkpoint = checkpointMarker();
      this.decor.add(this.checkpoint.box);
      this.ghost = loadGhost(map.id);
      this.ghostMesh = new THREE.Mesh(runnerSilhouette(), new THREE.MeshBasicMaterial({ color: '#50eaff', transparent: true, opacity: 0.38, depthWrite: false }));
      this.ghostMesh.visible = false;
      r.scene.add(this.ghostMesh);
    }
    this.seed = (t.localId * 2654435761) >>> 0;
    hud.setMode(t.cfg.mode, map);
    // Seed prediction with the authored spawn before the first local input can overwrite its yaw.
    if (t.sim) {
      t.onRoster(t.sim.roster());
      this.onSnapshot(t.sim.snapshotFor(t.localId, []));
    }
    input.enabled = true;
  }

  private nameOf(id: number) { return this.roster.get(id)?.name ?? (id === this.t.localId ? settings.playerName : `#${id}`); }
  private teamOf(id: number) { return this.roster.get(id)?.team ?? this.latest?.players.find((p) => p.id === id)?.team ?? 0; }
  private isFriendly(id: number) { return (this.t.cfg.mode === 'tdm' || this.t.cfg.mode === 'breach') && this.teamOf(id) === this.teamOf(this.t.localId); }
  private get teamGame() { const m = this.t.cfg.mode; return m === 'tdm' || m === 'duel' || m === 'breach'; }

  // ---------------------------------------------------------------- snapshots
  private onSnapshot(s: Snapshot) {
    const previous = this.latest?.loot;
    this.latest = s;
    if (s.loot && previous && s.you && s.phase === 'live') {
      const loot = s.loot, ws = s.you.ws;
      const opened = loot.opened.some((id,i)=>id === this.t.localId && !previous.opened[i]);
      const gained: string[] = [];
      for (const slot of [0,1] as const) {
        const id = ws.slots[slot];
        if (id !== 'knife' && (id !== this.ws.slots[slot] || loot.tiers[slot] > previous.tiers[slot])) {
          gained.push(LOOT_TIERS[loot.tiers[slot]].name.toUpperCase()+' '+WEAPONS[id].name);
        }
      }
      if (opened) this.wantsInventory = true;
      const kits = loot.kits-previous.kits;
      if (kits > 0) gained.push('+'+kits+(kits===1 ? ' MEDKIT' : ' MEDKITS'));
      if (loot.shield > previous.shield) gained.push('+'+(loot.shield-previous.shield)+' SHIELD');
      if (gained.length) {
        this.hud.notice(gained.join('  ·  '));
        audio.play('cp', .8, 1.2, 'ui');
      } else if (previous.shield && !loot.shield && s.you.alive) {
        this.hud.notice('SHIELD BROKEN');
      } else if (loot.kits < previous.kits) {
        this.hud.notice('MEDKIT USED');
        audio.play('cp', .65, .9, 'ui');
      }
    }
    if (s.tick > this.latestTick) this.latestTick = s.tick;
    if (Math.abs(this.clockTick - s.tick) > 12) this.clockTick = s.tick;
    else this.clockTick += (s.tick - this.clockTick) * 0.08;
    for (const p of s.players) {
      let buf = this.interp.get(p.id);
      if (!buf) this.interp.set(p.id, (buf = []));
      if (buf.length && buf[buf.length - 1].tick >= s.tick) continue;
      buf.push({ tick: s.tick, p });
      if (buf.length > 40) buf.shift();
    }
    for (const id of [...this.interp.keys()]) if (!s.players.find((p) => p.id === id)) { this.interp.delete(id); this.shownAt.delete(id); }
    if (s.you) this.reconcile(s.you);
    for (const e of s.events) this.onEvent(e);
  }

  private reconcile(you: NonNullable<Snapshot['you']>) {
    const wasAlive = this.alive;
    this.hp = you.hp; this.alive = you.alive; this.respawnT = you.respawnT;
    if (!you.alive) { this.closeWheel(false); this.stopLocalEmote(); this.pending.length = 0; copyPlayerMove(this.mv, you.mv); copyWeaponState(this.ws, you.ws); return; }
    if (!wasAlive) {
      // fresh spawn: hard reset
      copyPlayerMove(this.mv, you.mv); copyWeaponState(this.ws, you.ws);
      this.viewYaw = you.mv.yaw; this.viewPitch = 0; this.pending.length = 0;
      this.curPos.set(this.mv.pos.x, this.mv.pos.y, this.mv.pos.z); this.prevPos.copy(this.curPos); this.smooth.set(0, 0, 0);
      this.recoilP = this.recoilY = 0;
      this.hud.hideDeath();
      return;
    }
    while (this.pending.length && this.pending[0].seq <= you.ack) this.pending.shift();
    const ox = this.mv.pos.x, oy = this.mv.pos.y, oz = this.mv.pos.z;
    copyPlayerMove(this.mv, you.mv);
    copyWeaponState(this.ws, you.ws);
    const shots: Shot[] = [];
    for (const cmd of this.pending) simulateCmd(this.world, this.mv, this.ws, cmd, this.seed, !!this.t.cfg.infiniteAmmo || this.t.cfg.mode === 'range', this.frozenNow(), shots);
    const ex = ox - this.mv.pos.x, ey = oy - this.mv.pos.y, ez = oz - this.mv.pos.z;
    const err = Math.hypot(ex, ey, ez);
    if (err > 0.0001) {
      if (err < 2.5) { this.smooth.x += ex; this.smooth.y += ey; this.smooth.z += ez; }
      this.curPos.set(this.mv.pos.x, this.mv.pos.y, this.mv.pos.z);
    }
  }

  private onEvent(e: SimEvent) {
    const me = this.t.localId;
    switch (e.t) {
      case EvType.Shot: {
        if (e.id === me) break;
        if (e.weapon === 'knife') {
          this.players.slash(e.id, e.seed);
          audio.play3d('slash', e.ox, e.oy, e.oz, .7, 1, 3);
          break;
        }
        // remote tracer + flash + spatial sound
        const from = v1;
        if (!this.players.muzzlePos(e.id, from)) from.set(e.ox, e.oy - 0.2, e.oz);
        for (let i = 0; i < e.ends.length; i += 3) {
          v2.set(e.ends[i], e.ends[i + 1], e.ends[i + 2]);
          if (settings.tracers !== 'off' && (i === 0 || i % 9 === 0)) this.fx.tracer(from, v2, false);
          this.impactAt(from, v2, false);
        }
        this.fx.flash(from, this.r.camera, 0.9);
        audio.gun(e.weapon, false, e.ox, e.oy, e.oz);
        if (Math.hypot(e.ox - this.mv.pos.x, e.oz - this.mv.pos.z) < 45) this.hud.soundCue(Math.atan2(-(e.ox - this.mv.pos.x), -(e.oz - this.mv.pos.z)) - this.viewYaw, 'shot');
        break;
      }
      case EvType.Hit: {
        if (e.attacker === me && e.victim !== me) {
          this.hits++;
          if (e.zone === HitZone.Head) this.heads++;
          this.hud.hitmarker(e.zone === HitZone.Head, e.killed);
          haptic(e.killed ? 35 : 8);
          audio.play(e.zone === HitZone.Head ? 'hit_head' : 'hit', 1, 1, 'ui');
          if (settings.damageNumbers) this.hud.damageNumber(e.dmg, e.x, e.y, e.z, e.zone === HitZone.Head, this.r.camera);
          this.players.flashHit(e.victim);
          if (this.t.cfg.mode === 'range') { this.drills |= RANGE_HIT; this.dmgWindow.push({ t: this.time, d: e.dmg }); this.hud.rangeHit(e.dmg, Math.hypot(e.x - this.mv.pos.x, e.z - this.mv.pos.z), e.zone === HitZone.Head); }
          v2.set(e.x, e.y, e.z);
          v3_.set(this.mv.pos.x - e.x, 0, this.mv.pos.z - e.z).normalize();
          this.fx.impact(v2, v3_, e.zone === HitZone.Head ? 'head' : 'player', false);
        }
        if (e.victim === me) {
          const att = this.latest?.players.find((p) => p.id === e.attacker);
          if (att && e.attacker !== me) this.hud.damageFrom(Math.atan2(-(att.x - this.mv.pos.x), -(att.z - this.mv.pos.z)) - this.viewYaw);
          audio.play('hurt', 0.8);
          haptic(20);
          this.dipV -= 0.6;
        }
        break;
      }
      case EvType.Kill: {
        const killer = this.nameOf(e.killer), victim = this.nameOf(e.victim);
        const dummy = this.latest?.players.find((p) => p.id === e.victim && (p.flags & 32));
        if (!dummy) this.hud.killfeed(killer, victim, e.weapon, e.head, e.killer === me, e.victim === me, this.isFriendly(e.killer), this.isFriendly(e.victim), e.killer === e.victim);
        if (e.killer === me && e.victim !== me) {
          this.streak++;
          audio.play('kill', 1, 1, 'ui');
          if (!dummy) { this.hud.killConfirm(victim, e.head, this.streak); this.hud.announce(`Eliminated ${victim}`); }
          profile.weaponKills[e.weapon] = (profile.weaponKills[e.weapon] ?? 0) + (dummy ? 0 : 1);
        }
        if (e.victim === me) {
          this.streak = 0;
          this.killerId = e.killer;
          if (this.t.cfg.mode !== 'royale') this.hud.showDeath(e.killer === me ? 'You eliminated yourself' : killer, WEAPONS[e.weapon].name, e.head, e.killer === me);
          audio.stopLoops();
        }
        break;
      }
      case EvType.Spawn:
        if (e.id === me) audio.play('spawn', 0.6);
        break;
      case EvType.Trial:
        if (e.id !== me) break;
        if (e.kind === 'start') { this.trialStart = this.time; this.trialSplits = []; this.trialDone = -1; this.ghostRec = []; this.hud.trialEvent('start', 0, 0); }
        else if (e.kind === 'cp') { this.trialSplits.push(e.time); audio.play('cp', 0.8, 1, 'ui'); this.hud.trialEvent('cp', e.index, e.time, trialPR(this.t.map.id)?.splits[e.index]); }
        else if (e.kind === 'finish') {
          this.trialSplits.push(e.time);
          this.trialDone = e.time;
          const prev = trialPR(this.t.map.id);
          const isPR = !prev || e.time < prev.time;
          if (isPR) { recordTrial(this.t.map.id, e.time, this.trialSplits); saveGhost(this.t.map.id, this.ghostRec); this.ghost = this.ghostRec.slice(); }
          const got = award(isPR ? 90 : 30);
          this.hud.notice(`+${got} CREDITS${isPR ? ' · NEW RECORD' : ''}`);
          audio.play('kill', 1, 1.2, 'ui');
          this.hud.trialEvent('finish', e.index, e.time, prev?.time, isPR);
        } else if (e.kind === 'reset') {
          this.viewYaw = this.mv.yaw; this.viewPitch = 0;
          this.prevPos.copy(this.curPos);
          this.smooth.set(0, 0, 0);
          this.roll = this.dip = this.dipV = this.fovK = 0; this.rollT = 1;
          this.eyeH = MOVE.standEye;
          this.trialStart = -1; this.trialDone = -1; this.trialSplits = []; this.hud.trialEvent('reset', 0, 0);
        }
        break;
      case EvType.Phase:
        if (e.phase === 'ended') this.finish(e.winner, e.winnerTeam);
        else {
          if (this.ended) { this.hits = this.shotsFired = this.heads = this.streak = 0; }
          this.ended = false;
          this.hud.hideEnd();
          // duel round decided
          if (e.phase === 'warmup' && e.winnerTeam >= 0) {
            const mine = e.winnerTeam === (this.roster.get(me)?.team ?? 0);
            // breach: say why (the Core event arrives in the same snapshot)
            const reason = this.breach && this.time - this.coreEnd.at < 0.25 ? this.coreEnd.text : '';
            this.hud.banner((mine ? 'ROUND WON' : 'ROUND LOST') + reason, 2600);
            audio.play(mine ? 'kill' : 'ui_click', 0.8, 1, 'ui');
          }
        }
        break;
      case EvType.Core: {
        if (e.kind !== 'plant') this.coreEnd = { at: this.time, text: e.kind === 'boom' ? ' · CORE DETONATED' : ' · CORE NEUTRALISED' };
        const mine = this.teamOf(me) === this.latest?.breach?.atk;
        const site = this.t.map.breach?.sites[e.site]?.name ?? '';
        if (e.kind === 'plant') {
          this.hud.banner(`CORE ARMED${site ? ' · SITE ' + site : ''}`, 2200);
          audio.play3d('core_armed', e.x, e.y + 0.6, e.z, 1, 1, 14);
          if (e.id !== me) audio.play('core_armed', 0.35, 1, 'ui');
        } else if (e.kind === 'defuse') {
          this.hud.banner(mine ? 'CORE NEUTRALISED' : 'CORE NEUTRALISED · ROUND SAVED', 2200);
          audio.play3d('core_defused', e.x, e.y + 0.6, e.z, 1, 1, 14);
          audio.play('core_defused', 0.4, 1, 'ui');
        } else {
          this.hud.banner('CORE DETONATED', 2200);
          audio.play3d('core_boom', e.x, e.y + 1, e.z, 1.4, 1, 30);
          audio.play('core_boom', 0.5);
          const d = Math.hypot(e.x - this.mv.pos.x, e.z - this.mv.pos.z);
          if (d < 40) { this.dipV -= 3 * (1 - d / 40); haptic(80); }
        }
        break;
      }
      case EvType.Join:
        if (e.id !== me) this.hud.notice(`${e.name} joined`);
        break;
      case EvType.Leave:
        this.hud.notice(`${e.name} left`);
        break;
    }
  }

  // ---------------------------------------------------------------- emotes
  wheelOpen = false;
  private wheelSel = -1;
  private slots: number[] = [];
  private wheelVec = { x: 0, y: 0 };
  /** Our own emote, predicted (the server's copy reaches everyone else through the snapshots). */
  private localEmote: { e: number; t: number; key: number } | null = null;
  private emoteKey = -1;
  private emoteYaw = 0;
  private emoteReady = 0;
  private pendingSlot = -1;
  selectSlot(slot: number) {
    if (this.paused || this.ended || !this.alive || this.wheelOpen || this.frozenNow()) return;
    if (slot >= 0 && slot < this.ws.slots.length && (slot === 2 || this.ws.slots[slot] !== 'knife')) this.pendingSlot = slot;
  }
  scroll(step: number) {
    if (this.wheelOpen) {
      this.wheelVec.x = this.wheelVec.y = 0;
      const start = this.wheelSel < 0 ? (step > 0 ? -1 : 0) : this.wheelSel;
      this.highlight((start + step + WHEEL_SIZE) % WHEEL_SIZE);
    } else {
      const current = this.pendingSlot < 0 ? this.ws.active : this.pendingSlot;
      this.selectSlot(nextSlot(this.ws, current, Math.sign(step)));
    }
  }
  openWheel() {
    if (!this.alive || this.paused || this.ended) return;
    if (this.wheelOpen) { this.closeWheel(false); return; }
    this.input.resetToggles();
    this.input.consumeLook();
    this.wheelOpen = true; this.wheelSel = -1; this.wheelVec.x = this.wheelVec.y = 0;
    this.slots = equippedEmotes();
    this.hud.showWheel(this.slots, i => i < 0 ? this.closeWheel(false) : this.wheelKey(i), this.input.device);
  }
  private highlight(i: number) {
    if (this.wheelSel === i) return;
    this.wheelSel = i;
    this.hud.highlightEmote(i);
    audio.play('ui_hover', .5, 1, 'ui');
  }
  wheelMove(dx: number, dy: number) {
    const v = this.wheelVec;
    v.x += dx; v.y += dy;
    const m = Math.hypot(v.x, v.y);
    if (m > 74) { v.x *= 74 / m; v.y *= 74 / m; }
    if (m < 10) return;
    const n = WHEEL_SIZE;
    this.highlight((Math.round(Math.atan2(v.x, -v.y) * n / (2 * Math.PI)) + n) % n);
  }
  releaseWheel() {
    // Tapping the binding pins the menu until a click, number or second tap.
    if (this.wheelSel >= 0 || this.input.device === 'pad') this.closeWheel(true);
  }
  closeWheel(play: boolean) {
    if (!this.wheelOpen) return;
    this.wheelOpen = false;
    this.hud.hideWheel();
    this.input.consumeLook();
    if (play && this.wheelSel >= 0) this.emote(this.slots[this.wheelSel]);
  }
  /** Key 1..8 while the wheel is open. */
  wheelKey(i: number) { if (this.wheelOpen && i >= 0 && i < WHEEL_SIZE) { this.wheelSel = i; this.closeWheel(true); } }
  emote(e: number) {
    if (!this.alive || this.paused || this.ended || !EMOTES[e] || !owns('emote', EMOTES[e].id)) return;
    if (this.time < this.emoteReady) { this.hud.notice('Emote ready in ' + (this.emoteReady - this.time).toFixed(1) + 's'); return; }
    if (this.mv.state !== MoveState.Ground || this.input.move().some(v => v !== 0)) { this.hud.notice('Stand still on the ground to emote'); return; }
    this.emoteReady = this.time + EMOTE_COOLDOWN;
    if (!this.localEmote) this.emoteYaw = this.viewYaw;
    this.localEmote = { e, t: 0, key: this.emoteKey-- };
    // it starts with our next input command, so movement already in flight can't cancel it on the server
    this.t.emote(e, this.seq + 1);
  }
  private stopLocalEmote() {
    if (!this.localEmote) return;
    this.localEmote = null;
    this.viewYaw = this.emoteYaw;
  }
  /** Third-person orbit camera while emoting (mouse orbits; walls pull the camera in). */
  private emoteCamera(dt: number, pos: THREE.Vector3) {
    const em = this.localEmote!;
    em.t += dt;
    const def = EMOTES[em.e];
    if (em.t >= def.dur) { this.stopLocalEmote(); return; }
    // the server turned it down (or ended it): stop, so we never show something nobody else sees
    const rtt = this.t.ping / 1000;
    const me = this.interp.get(this.t.localId)?.at(-1)?.p;
    // (allow a round trip plus the server's input buffer and snapshot interval before deciding)
    if (me && em.t > 0.5 + rtt * 2 && em.t < def.dur - 0.3 - rtt && me.emote !== em.e) { this.stopLocalEmote(); return; }
    const cam = this.r.camera;
    const ang = this.viewYaw;
    // follow the body up through flips, jumps and floats
    const lift = emotePose(def.id, em.t, CAM_POSE).lift;
    const target = v3_.set(pos.x, pos.y + 1.02 + lift * 0.6, pos.z);
    const dir = { x: -Math.sin(ang), y: 0.18, z: -Math.cos(ang) };
    let dist = 3.0;
    const from = { x: target.x, y: target.y, z: target.z }, to = { x: target.x + dir.x * dist, y: target.y + dir.y * dist, z: target.z + dir.z * dist };
    this.world.trace(this.camTrace, from, to, CAM_ZERO, CAM_ZERO, MASK_SHOT);
    dist = Math.max(0.6, dist * this.camTrace.fraction - 0.25);
    cam.position.set(target.x + dir.x * dist, target.y + dir.y * dist, target.z + dir.z * dist);
    cam.lookAt(target);
    cam.updateMatrixWorld();
  }
  private thirdPerson = false;
  private showingRunner = false;
  /** Third-person: the runner was on screen last frame, and the eased distance the view converges at. */
  private runnerShown = false;
  private aimDist = 45;
  private tpAim = new THREE.Vector3();
  private wallTrace = newTrace();
  private boom = 1;
  private runnerMuzzle = new THREE.Vector3();

  toggleCamera() {
    this.thirdPerson = !this.thirdPerson;
    this.hud.notice(this.thirdPerson ? 'Third person' : 'First person');
  }

  private camTrace = newTrace();
  private renderPos = new THREE.Vector3();

  private frozenNow() { const l = this.latest; return l ? inputFrozen(this.t.cfg.mode, l.phase, l.roundT) : false; }

  /** 1v1: round countdown / fight / waiting banners driven by the snapshot. */
  private duelCount = 0;
  private waitT = 0;
  private goT = 0;
  private updateRoyale(dt: number) {
    const s = this.latest, wall = this.storm!;
    if (!s) return;
    if (s.loot) {
      this.updateChests?.(s.loot.opened,dt,this.time,settings.reduceMotion);
      this.updateDrops?.(s.loot.drops,this.time,settings.reduceMotion);
    }
    wall.visible = s.phase === 'live';
    this.hud.root.classList.toggle('spectating', !this.alive && wall.visible);
    if (!wall.visible) this.hud.royale.root.classList.add('hidden');
    if (s.phase === 'warmup' && s.roundT > 0) {
      const n = Math.ceil(s.roundT);
      if (n !== this.duelCount) audio.play('ready', 1, 1 + (5-n)*.12, 'ui');
      this.duelCount = n;
      this.hud.duelClock(s.roundT, 0, this.t.map.name, s.players.length + ' RUNNERS', 'FIND A CHEST', true);
    } else if (s.phase !== 'live') {
      this.duelCount = this.goT = 0;
      this.hud.duelClock(-1);
    } else {
      if (this.duelCount) {
        this.duelCount = 0;
        this.hud.duelClock(0);
        this.goT = .68;
        audio.play('launch', 1, 1, 'ui');
      } else if (this.goT > 0 && (this.goT -= dt) <= 0) this.hud.duelClock(-1);
      const zone = stormAt(s.timeLeft, this.t.map.royale);
      wall.scale.set(zone.radius, 1, zone.radius);
      wall.material.uniforms.time.value = settings.reduceMotion ? 0 : this.time;
      if (this.time < this.nextRadar) return;
      this.nextRadar = this.time + .06;
      const me = this.roster.get(this.t.localId);
      const target = this.alive ? undefined : this.spectator;
      if (s.loot && this.t.map.royale) {
        const near = nearbyLoot(this.world, this.mv.pos, this.t.map.royale.chests, s.loot.opened, s.loot.drops, this.ws, s.loot);
        this.hud.royale.loot(s.loot, near, this.ws,
          this.alive && !this.wheelOpen, this.input.device, this.hp);
      }
      const watching = target ? (me?.placement ? '#' + me.placement + '  ·  ' : '') + 'SPECTATING ' + this.nameOf(target.id) : '';
      this.hud.royale.update(zone, s.players.filter(p => p.flags & 1).length, me?.kills ?? 0,
        target?.x ?? this.mv.pos.x, target?.z ?? this.mv.pos.z, target?.yaw ?? this.viewYaw, watching);
    }
  }

  private updateDuel(dt: number) {
    const s = this.latest;
    if (this.t.cfg.mode !== 'duel' || !s) return;
    const round = s.teamScores[0] + s.teamScores[1] + 1;
    if (s.phase === 'warmup' && s.roundT > 0 && s.roundT <= 3) {
      const n = Math.ceil(s.roundT);
      this.waitT = 0;
      const rival = s.players.find(p => p.id !== this.t.localId);
      const limit = this.t.cfg.scoreLimit;
      const goal = limit && Math.max(...s.teamScores) === limit - 1 ? 'MATCH POINT' : limit ? 'FIRST TO ' + limit : 'DUEL';
      this.hud.duelClock(s.roundT, round, this.nameOf(this.t.localId), rival ? this.nameOf(rival.id) : 'RIVAL', goal);
      if (n !== this.duelCount) {
        this.duelCount = n;
        audio.play('ready', 1, [1, 1.5, 1.25, 1][n], 'ui');
      }
    } else if (s.phase === 'live' && this.duelCount > 0) {
      this.duelCount = 0;
      this.goT = .68;
      this.hud.duelClock(0);
      audio.play('launch', 1, 1, 'ui');
    } else if (this.goT > 0) {
      this.goT -= dt;
      if (this.goT <= 0) this.hud.duelClock(-1);
    } else if (s.phase === 'warmup' && s.roundT === 0) {
      if (this.duelCount) this.hud.duelClock(-1);
      this.duelCount = 0;
      this.waitT -= dt;
      if (this.waitT <= 0) { this.waitT = 5; this.hud.banner('SEARCHING FOR A PLAYER…', 5100); }
    }
  }

  /** Breach: round clock, side, site / Core markers and the arm / neutralise prompt. */
  private coreEnd = { at: -9, text: '' };
  private deadT = 0;
  private breachMarks: { pos: THREE.Vector3; label: string; cls: string }[] = [];
  private updateBreach(dt: number) {
    const s = this.latest, view = this.breach!;
    const b = s?.breach;
    if (!s || !b) return;
    const myTeam = this.teamOf(this.t.localId);
    const attacking = myTeam === b.atk;
    if (this.hud.breachSide !== (attacking ? 'ATTACK' : 'DEFEND')) {
      this.hud.breachSide = attacking ? 'ATTACK' : 'DEFEND';
      this.hud.setRoster([...this.roster.values()], this.t.localId, this.t.cfg.mode);
    }
    this.hud.corePlanted = b.planted && s.phase === 'live';
    view.update(dt, this.time, b, s.phase, s.timeLeft, settings.reduceMotion);
    // pre-round countdown
    const limit = this.t.cfg.scoreLimit || BREACH_ROUNDS;
    const played = s.teamScores[0] + s.teamScores[1];
    if (s.phase === 'warmup' && s.roundT > 0 && s.roundT <= BREACH_COUNTDOWN) {
      const n = Math.ceil(s.roundT);
      this.waitT = 0;
      const goal = Math.max(...s.teamScores) === limit - 1 ? 'MATCH POINT' : played === limit - 1 ? 'SIDES SWAPPED' : 'FIRST TO ' + limit;
      this.hud.duelClock(s.roundT, played + 1, attacking ? 'ATTACKING' : 'DEFENDING', attacking ? 'ARM THE CORE' : 'HOLD BOTH SITES', goal, false, BREACH_COUNTDOWN);
      if (n !== this.duelCount) {
        this.duelCount = n;
        if (n <= 3) audio.play('ready', 1, [1, 1.5, 1.25, 1][n], 'ui');
      }
    } else if (s.phase === 'live' && this.duelCount > 0) {
      this.duelCount = 0;
      this.goT = .68;
      this.hud.duelClock(0, played + 1, '', '', '', false, BREACH_COUNTDOWN);
      audio.play('launch', 1, 1, 'ui');
    } else if (this.goT > 0) {
      this.goT -= dt;
      if (this.goT <= 0) this.hud.duelClock(-1);
    } else if (s.phase === 'warmup' && s.roundT === 0) {
      if (this.duelCount) this.hud.duelClock(-1);
      this.duelCount = 0;
      this.waitT -= dt;
      if (this.waitT <= 0) { this.waitT = 5; this.hud.banner('WAITING FOR BOTH SIDES…', 5100); }
    }
    // down for the round: after a moment, swap the death card for a compact spectator line
    const watching = !this.alive && s.phase !== 'ended' ? this.spectator : undefined;
    this.deadT = this.alive ? 0 : this.deadT + dt;
    const spectating = !!watching && this.deadT > 2.5;
    this.hud.root.classList.toggle('spectating', spectating);
    if (spectating) this.hud.hideDeath();
    this.hud.watch(spectating ? `SPECTATING ${this.nameOf(watching!.id).toUpperCase()} · BACK NEXT ROUND` : '');
    // markers: the sites, or the armed Core
    const marks = this.breachMarks;
    marks.length = 0;
    if (s.phase !== 'ended') {
      if (b.planted) marks.push({ pos: new THREE.Vector3(b.x, b.y + 1.2, b.z), label: 'CORE', cls: 'core' });
      else for (const site of this.t.map.breach?.sites ?? []) marks.push({ pos: new THREE.Vector3(site.p[0], site.p[1] + 2.2, site.p[2]), label: site.name, cls: attacking ? 'atk' : 'def' });
    }
    this.hud.marks(marks, this.r.camera);
    // hold-to-arm / hold-to-neutralise prompt
    const touch = this.input.device === 'touch' || (IS_TOUCH && this.input.device !== 'pad');
    const key = touch ? 'ARM' : this.input.device === 'pad' ? 'R3' : keyLabel(settings.keys.use);
    const p = this.mv.pos;
    let text = '', k = -1;
    if (this.alive && s.phase === 'live') {
      if (attacking && !b.planted && siteAt(this.t.map, p.x, p.y, p.z) >= 0) { text = b.prog > 0 ? 'ARMING CORE' : `HOLD ${key} TO ARM THE CORE`; k = b.prog; }
      else if (!attacking && b.planted && Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z) <= BREACH_DEFUSE_RANGE) { text = b.prog > 0 ? 'NEUTRALISING CORE' : `HOLD ${key} TO NEUTRALISE`; k = b.prog; }
    }
    this.hud.objective(text, k);
  }

  private finish(winner: number, winnerTeam: number) {
    if (this.ended) return;
    this.closeWheel(false);
    this.stopLocalEmote();
    this.ended = true;
    const list = [...this.roster.values()];
    const meE = this.roster.get(this.t.localId);
    const myTeam = meE?.team ?? 0;
    const teams = this.teamGame;
    const won = teams ? winnerTeam === myTeam : winner === this.t.localId;
    const res: MatchResult = {
      mode: this.t.cfg.mode, mapName: this.t.map.name, won, placement: meE?.placement ?? (list.findIndex((e) => e.id === this.t.localId) + 1),
      kills: meE?.kills ?? 0, deaths: meE?.deaths ?? 0, score: meE?.score ?? 0,
      accuracy: this.shotsFired ? this.hits / this.shotsFired : 0, headshots: this.heads, roster: list,
      winnerName: this.nameOf(winner), teamScores: this.latest?.teamScores ?? [0, 0], myTeam,
    };
    recordMatch(res, this.shotsFired, this.hits);
    if (res.mode === 'royale' || res.mode === 'ffa' || res.mode === 'tdm' || res.mode === 'duel' || res.mode === 'breach') res.credits = award(matchReward({ mode: res.mode, kills: res.kills, headshots: res.headshots, won, rounds: res.teamScores[myTeam] }));
    audio.stopLoops();
    this.onEnd(res);
  }

  private impactAt(from: THREE.Vector3, to: THREE.Vector3, decal: boolean) {
    // find surface normal at the impact point with a short ray
    v3_.copy(to).sub(from).normalize();
    const a = { x: to.x - v3_.x * 0.2, y: to.y - v3_.y * 0.2, z: to.z - v3_.z * 0.2 };
    const b = { x: to.x + v3_.x * 0.2, y: to.y + v3_.y * 0.2, z: to.z + v3_.z * 0.2 };
    this.world.trace(tr, a, b, ZERO, ZERO, MASK_SHOT);
    if (tr.fraction < 1) {
      v2.set(tr.normal.x, tr.normal.y, tr.normal.z);
      this.fx.impact(to, v2, 'world', decal);
      if (Math.random() < 0.3) audio.play3d('impact', to.x, to.y, to.z, 0.35, 0.9 + Math.random() * 0.3, 3);
    }
  }

  // ---------------------------------------------------------------- per-frame
  frame(dt: number) {
    if (this.paused && this.t.kind === 'local') {
      // Draw the spawn even when the browser is waiting for a click to grant pointer lock.
      if (this.latest?.tick === 0) {
        this.showingRunner = false;
        this.updateCamera(0, this.curPos);
        // third person: the runner has to be posed and placed too, or the view shows an empty spot
        if (this.showingRunner) { this.renderPos.copy(this.curPos); this.updateRemote(1 / 60); }
        this.r.drawViewmodel = false;
        this.r.updateShadowCenter(this.curPos.x, this.curPos.y, this.curPos.z);
      }
      return;
    }
    this.time += dt;
    const adsDef = activeDef(this.ws);
    const adsSens = adsDef.cls === 'SNIPER' ? settings.scopeSensitivity : settings.adsSensitivity;
    // zoom-normalised: aim speed on screen stays consistent when the FOV narrows
    const adsMul = 1 + (adsSens * adsDef.adsFov - 1) * this.ws.ads;
    this.input.frame(dt);
    let [lx, ly] = this.input.consumeLook();
    if (this.wheelOpen) {
      if (this.input.device === 'pad') {
        const { lookX, lookY } = this.input.pad;
        if (Math.hypot(lookX, lookY) > .2) {
          this.wheelVec.x = this.wheelVec.y = 0;
          this.wheelMove(lookX * 100, lookY * 100);
        }
      }
      lx = 0; ly = 0;
    }
    if (this.alive && !this.paused && !this.inventoryOpen) {
      const assist = this.aimAssist(dt, lx !== 0 || ly !== 0);
      lx *= assist; ly *= assist;
      this.viewYaw += lx * adsMul;
      this.viewPitch = clamp(this.viewPitch + ly * adsMul, -1.54, 1.54);
    }
    this.recoverRecoil(dt);

    // fixed-step simulation
    this.acc += dt;
    if (this.acc > 0.25) this.acc = 0.25;
    while (this.acc >= DT) { this.acc -= DT; this.tick(); }
    const alpha = this.acc / DT;
    this.clockTick += dt * MOVE.tickRate;
    this.t.update(dt);

    // smoothing decay
    const k = Math.exp(-dt * 12);
    this.smooth.multiplyScalar(k);

    const pos = v1.copy(this.prevPos).lerp(this.curPos, alpha).add(this.smooth);
    this.renderPos.copy(pos);
    this.showingRunner = false;
    this.updateCamera(dt, pos);
    if (this.localEmote) this.emoteCamera(dt, pos);
    this.decor.userData.animate?.(settings.reduceMotion ? 0 : this.time);
    this.updateRemote(dt);
    this.vm.update(dt, this.mv, this.ws, this.viewYaw, this.viewPitch, this.wallSide());
    this.r.drawViewmodel = this.alive && !this.localEmote && !this.showingRunner;
    this.fx.update(dt);
    if (this.storm) this.updateRoyale(dt);
    else if (this.breach) this.updateBreach(dt);
    else this.updateDuel(dt);
    if (this.vm.needsWarm) { this.vm.needsWarm = false; this.r.warm(); }
    this.r.updateShadowCenter(pos.x, pos.y, pos.z);
    if (!this.paused && !this.ended) this.updateAudio(dt);
    this.updateHud(dt);
    if (this.ghostMesh && this.ghost && this.trialStart >= 0 && this.trialDone < 0) {
      const t = (this.time - this.trialStart) * 20;
      const i = Math.floor(t) * 3;
      if (i + 5 < this.ghost.length) {
        const f = t - Math.floor(t);
        this.ghostMesh.visible = true;
        const dx = this.ghost[i+3] - this.ghost[i], dz = this.ghost[i+5] - this.ghost[i+2];
        if (Math.hypot(dx, dz) > .01) this.ghostMesh.rotation.y = Math.atan2(-dx, -dz);
        this.ghostMesh.position.set(this.ghost[i] + (this.ghost[i + 3] - this.ghost[i]) * f, this.ghost[i + 1] + (this.ghost[i + 4] - this.ghost[i + 1]) * f, this.ghost[i + 2] + (this.ghost[i + 5] - this.ghost[i + 2]) * f);
      } else this.ghostMesh.visible = false;
    } else if (this.ghostMesh) this.ghostMesh.visible = false;
  }

  /**
   * Aim assist for touch & controller only (never mouse). Three parts, all tied to a visible enemy
   * near the crosshair (measured to the nearest point of their body, where they are drawn):
   *  - friction: the crosshair slows down over the target,
   *  - magnetism: while the player is moving, looking or firing the view follows the target,
   *  - aim snap: pressing aim pulls the view onto a target that is close to the crosshair,
   *  - follow (touch): while aiming, the view turns with a strafing target.
   * Touch gets the strongest settings: a thumb can't make the small corrections a stick or mouse can.
   * Only touch snaps; a controller keeps the gentle slow-down and follow.
   * Returns the look-sensitivity multiplier.
   */
  private aimAssist(dt: number, looking: boolean): number {
    if (!settings.aimAssist || this.input.device === 'kbm') return 1;
    const touch = this.input.device === 'touch';
    const ads = this.ws.ads;
    const def = activeDef(this.ws);
    // no snap for scoped rifles: a free one-shot quickscope would be too strong against mouse players
    if (touch && ads > 0 && this.assistPrevAds === 0 && def.cls !== 'SNIPER' && def.cls !== 'DMR') this.assistSnap = 0.24;
    this.assistPrevAds = ads;
    this.assistSnap = Math.max(0, this.assistSnap - dt);
    const snapping = this.assistSnap > 0;
    if (def.cls === 'MELEE') return 1;
    const maxDist = def.cls === 'SNIPER' || def.cls === 'DMR' ? 110 : def.cls === 'SHOTGUN' ? 30 : 70;
    const cam = this.r.camera;
    const ex = cam.position.x, ey = cam.position.y, ez = cam.position.z;
    // widest angle (radians) a target may be off the crosshair
    const reach = snapping ? 0.21 : touch ? 0.11 + 0.07 * ads : 0.09;
    let best = -1, bestErr = Infinity, bestScore = Infinity, bestYaw = 0, bestPitch = 0, bestCone = 1;
    for (const [id, buf] of this.interp) {
      if (id === this.t.localId || !buf.length || this.isFriendly(id)) continue;
      const last = buf[buf.length - 1].p;
      if (!(last.flags & 1)) continue;
      const p = this.shownAt.get(id) ?? { x: last.x, y: last.y, z: last.z, crouch: (last.flags & 2) !== 0 };
      const dx = p.x - ex, dz = p.z - ez, flat = Math.hypot(dx, dz);
      if (flat > maxDist || flat < 0.5) continue;
      const headY = p.y + (p.crouch ? MOVE.crouchEye : MOVE.standEye);
      const lowY = p.y + 0.55 * (p.crouch ? MOVE.crouchHeight / MOVE.standHeight : 1);
      const yawErr = wrap(Math.atan2(-dx, -dz) - this.viewYaw);
      // nearest point of the body's vertical line: no vertical pull while already on the body
      const top = Math.atan2(headY - ey, flat), bottom = Math.atan2(lowY - ey, flat);
      const pitchErr = this.viewPitch > top ? top - this.viewPitch : this.viewPitch < bottom ? bottom - this.viewPitch : 0;
      const err = Math.hypot(yawErr, pitchErr);
      // a near target covers more of the screen, so it may be further off the crosshair
      const cone = touch ? Math.min(reach, Math.max(0.05, Math.atan2(1.3, flat) * (snapping ? 3 : 2))) : Math.min(reach, Math.max(0.035, Math.atan2(0.9, flat)) * 2.2);
      // stay on the current target: someone running past the crosshair doesn't steal the lock
      const score = id === this.assistId ? err * 0.4 : err;
      if (err > cone || score >= bestScore) continue;
      this.world.trace(tr, { x: ex, y: ey, z: ez }, { x: p.x, y: (headY + lowY) / 2, z: p.z }, ZERO, ZERO, MASK_SHOT);
      if (tr.fraction < 0.98) continue;
      best = id; bestErr = err; bestScore = score; bestYaw = yawErr; bestPitch = pitchErr; bestCone = cone;
    }
    if (best < 0) { this.assistId = -1; return 1; }
    const [mx, my] = this.input.move();
    const firing = this.ws.sinceShot < 0.2;
    // on touch, holding AIM on a target counts as engaging it
    const engaged = snapping || looking || firing || Math.abs(mx) + Math.abs(my) > 0.2 || (touch && ads > 0.5);
    // follow (touch): turn with the target as it strafes (or as we move)
    const dirYaw = this.viewYaw + bestYaw;
    if (touch && best === this.assistId && engaged) this.viewYaw += wrap(dirYaw - this.assistYaw) * 0.8;
    this.assistId = best; this.assistYaw = dirYaw;
    if (engaged) {
      // controller keeps its gentler pull (yaw 0.35, pitch 0.25)
      const rate = snapping ? 16 : touch ? 3.5 + 3 * ads : 3.2;
      const k = touch ? 1 - Math.exp(-dt * rate) : Math.min(1, dt * rate);
      const pull = snapping ? 1 : touch ? 0.75 : 0.35;
      this.viewYaw += bestYaw * k * pull;
      this.viewPitch = clamp(this.viewPitch + bestPitch * k * (touch ? pull * 0.8 : 0.25), -1.54, 1.54);
    }
    // friction: strongest right on the target, fading out to the edge of the cone
    const near = 1 - Math.min(1, bestErr / bestCone);
    return touch ? 1 - near * (0.35 + 0.15 * ads) : 0.6;
  }

  private tick() {
    const blocked = this.paused || !this.alive || this.inventoryOpen;
    const [mx, my] = blocked ? [0, 0] : this.input.move();
    let buttons = blocked ? 0 : this.input.buttons();
    const loot = this.latest?.loot;
    if ((buttons & BTN.USE) && !(this.mv.prevButtons & BTN.USE) && loot && this.t.map.royale && !this.wheelOpen) {
      const near = nearbyLoot(this.world,this.mv.pos,this.t.map.royale.chests,loot.opened,loot.drops,this.ws,loot);
      if (near.drop) this.wantsInventory = true;
    }
    if (this.t.cfg.mode === 'range' && !this.wheelOpen && (buttons & BTN.USE) && !(this.mv.prevButtons & BTN.USE)) {
      if (this.guideDoneAt < Infinity) {
        this.guideDoneAt = Infinity;
        this.drills = 0;
        this.guide = true;
      } else this.guide = !this.guide;
    }
    if (this.wheelOpen) buttons &= BTN.SPRINT;
    else if (this.pendingSlot >= 0 && this.alive && !this.paused) {
      buttons &= ~(BTN.SLOT1 | BTN.SLOT2 | BTN.MELEE | BTN.SWAP);
      buttons |= [BTN.SLOT1, BTN.SLOT2, BTN.MELEE][this.pendingSlot];
    }
    this.pendingSlot = -1;
    const renderTick = this.clockTick - this.interpDelay();
    // moving, jumping, crouching or shooting cancels an emote
    if (this.localEmote && (emoteCancelled({ fwd: my, right: mx, buttons }) || !this.alive)) this.stopLocalEmote();
    const yaw = this.localEmote ? this.emoteYaw : this.viewYaw, pitch = this.localEmote ? 0 : this.viewPitch;
    const cmd: InputCmd = { fwd: my, right: mx, buttons, yaw, pitch, seq: ++this.seq, viewTick: renderTick };
    this.prevPos.copy(this.curPos);
    if (this.alive && !this.ended) {
      const shots: Shot[] = [];
      const prevState = this.mv.state, prevSlot = this.ws.active, prevReload = this.ws.reload, prevMag = this.ws.mags[prevSlot];
      simulateCmd(this.world, this.mv, this.ws, cmd, this.seed, !!this.t.cfg.infiniteAmmo || this.t.cfg.mode === 'range', this.frozenNow(), shots);
      if (prevSlot !== this.ws.active) audio.play('switch', .7);
      else {
        const shellFed = activeDef(this.ws).perShell !== undefined;
        if (prevReload === 0 && this.ws.reload > 0 && !shellFed) audio.play('mag_out', .6);
        if (this.ws.mags[prevSlot] > prevMag && prevReload > 0) audio.play(shellFed ? 'shell' : 'mag_in', .7);
      }
      this.onLocalMoveEvents(prevState);
      for (const s of shots) this.onLocalShot(s);
      this.pending.push(cmd);
      if (this.pending.length > 120) this.pending.shift();
      if (this.trialStart >= 0 && this.trialDone < 0 && this.seq % 3 === 0) this.ghostRec.push(+this.mv.pos.x.toFixed(2), +this.mv.pos.y.toFixed(2), +this.mv.pos.z.toFixed(2));
    }
    this.curPos.set(this.mv.pos.x, this.mv.pos.y, this.mv.pos.z);
    this.t.sendInput(cmd);
  }

  private interpDelay() { return this.t.kind === 'local' ? 1 : Math.max(4, Math.min(12, 5 + (this.t.ping / 1000) * 20)); }

  private onLocalMoveEvents(prevState: MoveState) {
    if (prevState !== MoveState.Slide && this.mv.state === MoveState.Slide) audio.play('slide_start', 0.55, 0.95 + Math.random() * 0.1);
    const e = this.mv.events;
    if (!e) return;
    this.moveEvents |= e;
    if (this.t.cfg.mode === 'range') this.drills |= e;
    if (e & MEV.JUMP) audio.play('jump', 0.5, 1 + Math.random() * 0.1);
    if (e & MEV.DOUBLE_JUMP) audio.play('djump', 0.6);
    if (e & MEV.WALLJUMP) audio.play('djump', 0.55, 1.2);
    if (e & MEV.LAND && this.mv.landSpeed > 3) { audio.play('land', clamp(this.mv.landSpeed / 14, 0.25, 1)); this.dipV -= Math.min(this.mv.landSpeed, 16) * 0.035; this.vm.onLand(this.mv.landSpeed); }
    if (e & MEV.ROLL) { this.rollT = 0; audio.play('mantle', 0.5, 0.8); }
    if (e & (MEV.MANTLE | MEV.VAULT)) { audio.play('mantle', 0.6); this.dipV -= 0.15; }
    if (e & MEV.PAD) audio.play('pad', 0.8);
    if (e & MEV.WALLRUN_START) audio.play('step_1', 0.6, 1.2);
    void prevState;
  }

  private onLocalShot(s: Shot) {
    const def = WEAPONS[s.weapon];
    this.shotsFired++;
    if (s.weapon === 'knife') { audio.play('slash', .9); this.vm.onFire(s.weapon, s.seed); return; }
    audio.gun(s.weapon, true);
    this.vm.onFire(s.weapon);
    // recoil kicks the view (player compensates by pulling down)
    this.viewPitch = clamp(this.viewPitch + s.kickPitch * DEG, -1.54, 1.54);
    this.viewYaw -= s.kickYaw * DEG;
    this.recoilP += s.kickPitch * DEG; this.recoilY += s.kickYaw * DEG;
    this.recoverTarget = -1;
    // effects
    this.r.camera.updateMatrixWorld();
    const muzzle = this.showingRunner ? this.runnerMuzzle.set(s.origin.x, s.origin.y - .2, s.origin.z) : this.vm.muzzleWorld;
    this.fx.localFlash(muzzle);
    for (let i = 0; i < s.dirs.length; i++) {
      const d = s.dirs[i];
      const end = { x: s.origin.x + d.x * def.range, y: s.origin.y + d.y * def.range, z: s.origin.z + d.z * def.range };
      this.world.trace(tr, s.origin, end, ZERO, ZERO, MASK_SHOT);
      let dist = tr.fraction * def.range;
      // stop at remote players (visual only; damage is authoritative)
      for (const [id, buf] of this.interp) {
        if (id === this.t.localId || !buf.length) continue;
        const p = buf[buf.length - 1].p;
        if (!(p.flags & 1)) continue;
        const dx = p.x - s.origin.x, dy = p.y + 1 - s.origin.y, dz = p.z - s.origin.z;
        const along = dx * d.x + dy * d.y + dz * d.z;
        if (along < 0 || along > dist) continue;
        const px = dx - d.x * along, py = dy - d.y * along, pz = dz - d.z * along;
        if (px * px + pz * pz < 0.16 && Math.abs(py) < 0.95) dist = along;
      }
      v2.set(s.origin.x + d.x * dist, s.origin.y + d.y * dist, s.origin.z + d.z * dist);
      if (settings.tracers === 'all' && (i === 0 || i % 3 === 0)) this.fx.tracer(muzzle, v2, true);
      if (tr.fraction < 1 && Math.abs(dist - tr.fraction * def.range) < 0.01) {
        v3_.set(tr.normal.x, tr.normal.y, tr.normal.z);
        this.fx.impact(v2, v3_, 'world', true);
      }
    }
    if (def.mode === 'pump') setTimeout(() => audio.play('pump', 0.55), 280);
    if (def.mode === 'bolt') setTimeout(() => audio.play('bolt', 0.6), 350);
  }

  private recoverRecoil(dt: number) {
    const def = activeDef(this.ws);
    if (this.ws.sinceShot > def.interval + 0.06 && (this.recoilP !== 0 || this.recoilY !== 0)) {
      if (this.recoverTarget < 0) this.recoverTarget = this.recoilP * (1 - def.recoilRecover);
      const rate = 9 * dt;
      const dp = Math.max(0, this.recoilP - this.recoverTarget) * Math.min(1, rate);
      this.viewPitch -= dp; this.recoilP -= dp;
      const dy = this.recoilY * Math.min(1, rate) * def.recoilRecover;
      this.viewYaw += dy; this.recoilY -= dy;
      if (Math.abs(this.recoilP - this.recoverTarget) < 1e-4) { this.recoilP = 0; this.recoilY = 0; this.recoverTarget = -1; }
    }
  }

  private wallSide(): number {
    if (this.mv.state !== MoveState.WallRun) return 0;
    const rx = Math.cos(this.viewYaw), rz = -Math.sin(this.viewYaw);
    return this.mv.wallNormal.x * rx + this.mv.wallNormal.z * rz > 0 ? -1 : 1;
  }

  private updateCamera(dt: number, pos: THREE.Vector3) {
    const cam = this.r.camera;
    const mv = this.mv;
    let targetEye = eyeHeight(mv);
    if (mv.state === MoveState.Slide) targetEye -= 0.12;
    this.eyeH += (targetEye - this.eyeH) * Math.min(1, dt * 14);
    // landing dip spring
    this.dipV += (-this.dip * 140 - this.dipV * 16) * dt;
    this.dip += this.dipV * dt;
    const motion = settings.reduceMotion ? 0.3 : 1;
    let bob = 0;
    const hs = lenXZ(mv.vel);
    if (settings.viewBob && mv.state === MoveState.Ground && hs > 1) bob = Math.sin(this.time * hs * 1.35) * 0.018 * Math.min(1, hs / 8) * motion;
    if (!this.alive) {
      if ((this.storm || this.breach) && this.latest) {
        // royale: watch anyone; breach: watch a living teammate
        const myTeam = this.teamOf(this.t.localId);
        const alive = this.latest.players.filter(p => (p.flags & 1) && p.id !== this.t.localId && (!this.breach || p.team === myTeam));
        const target = this.spectator = alive.find(p => p.id === this.killerId) ?? alive[0];
        if (target) {
          this.killerId = target.id;
          const eye = { x: target.x, y: target.y + 1.4, z: target.z };
          const dx = Math.sin(target.yaw), dz = Math.cos(target.yaw);
          const back = { x: eye.x + dx*4, y: eye.y + 1.8, z: eye.z + dz*4 };
          this.world.trace(this.camTrace, eye, back, CAM_ZERO, CAM_ZERO, MASK_SHOT);
          const f = Math.max(.02, this.camTrace.fraction - .05);
          cam.position.set(eye.x + dx*4*f, eye.y + 1.8*f, eye.z + dz*4*f);
          cam.lookAt(eye.x-dx*5, eye.y, eye.z-dz*5);
          this.r.setFov(settings.fov);
          return;
        }
      }
      // death cam: rise and look toward the killer
      cam.position.set(pos.x, pos.y + 2.2, pos.z);
      const k = this.latest?.players.find((p) => p.id === this.killerId);
      if (k && this.killerId !== this.t.localId) { v2.set(k.x, k.y + 1.2, k.z); cam.lookAt(v2); }
      this.r.setFov(settings.fov);
      return;
    }
    cam.position.set(pos.x, pos.y + this.eyeH + this.dip * motion + bob, pos.z);
    // roll: wall-run lean & slide
    const side = this.wallSide();
    const targetRoll = (mv.state === MoveState.WallRun ? side * 0.12 : mv.state === MoveState.Slide ? 0.035 : 0) * motion;
    this.roll += (targetRoll - this.roll) * Math.min(1, dt * 8);
    // forward roll after a hard crouch landing (first person; a dip only with reduced motion)
    let flip = 0;
    if (this.rollT < 1) {
      this.rollT = Math.min(1, this.rollT + dt / 0.55);
      const k = this.rollT, ease = k * k * (3 - 2 * k);
      if (settings.reduceMotion || this.thirdPerson) cam.position.y -= Math.sin(k * Math.PI) * 0.35;
      else { flip = ease * Math.PI * 2; cam.position.y -= Math.sin(k * Math.PI) * 0.45; }
    }
    cam.rotation.set(this.viewPitch - flip, this.viewYaw, this.roll, 'YXZ');
    let runner = false;
    if (this.thirdPerson && !this.localEmote && !this.vm.inspecting) {
      // Converge on the original sight line, leaving simulated aim unchanged.
      const eye = cam.position;
      const look = v2.set(0, 0, -1).applyQuaternion(cam.quaternion);
      const aim = this.tpAim.copy(look).multiplyScalar(45).add(eye);
      this.world.trace(this.camTrace, eye, aim, ZERO, ZERO, MASK_SHOT);
      // ease the convergence distance: snapping it as the crosshair crosses a near edge jerks the view
      const want = Math.max(2.5, 45 * this.camTrace.fraction);
      this.aimDist += (want - this.aimDist) * (1 - Math.exp(-dt * (want < this.aimDist ? 14 : 8)));
      aim.copy(look).multiplyScalar(this.aimDist).add(eye);
      const back = v3_.set(1.05, .44, 3.65).applyQuaternion(cam.quaternion).add(eye);
      this.world.trace(this.camTrace, eye, back, CAM_MIN, CAM_MAX, MASK_SHOT);
      const limit = this.camTrace.startSolid ? 0 : this.camTrace.fraction;
      this.boom = Math.min(limit, this.boom + dt * 4);
      // aiming down sights glides the camera in to the eye instead of cutting
      const reach = this.boom * (1 - easeInOut(this.ws.ads));
      // hysteresis: near walls the boom hovers around the cut-off, which made the view flicker
      if (reach > (this.runnerShown ? .28 : .4)) {
        eye.lerp(back, reach);
        cam.lookAt(aim);
        cam.rotateZ(this.roll);
        this.showingRunner = runner = true;
      }
    }
    this.runnerShown = runner;
    // FOV: speed kick + ADS zoom
    const speedK = settings.speedFov ? clamp((hs - MOVE.sprintSpeed) / 10, 0, 1) : 0;
    this.fovK += (speedK - this.fovK) * Math.min(1, dt * 4);
    const def = activeDef(this.ws);
    const adsMul = 1 + (def.adsFov - 1) * easeInOut(this.ws.ads);
    this.r.setFov(settings.fov + this.fovK * 9 * motion, adsMul);
    cam.updateMatrixWorld();
    const f = v2.set(0, 0, -1).applyQuaternion(cam.quaternion);
    audio.setListener(cam.position.x, cam.position.y, cam.position.z, f.x, f.y, f.z);
  }

  private updateRemote(dt: number) {
    const renderTick = this.clockTick - this.interpDelay();
    const list: PlayerView[] = [];
    for (const [id, buf] of this.interp) {
      if (!buf.length) continue;
      let p: NetPlayer;
      if (id === this.t.localId) p = buf[buf.length - 1].p;
      else {
        let i = buf.length - 1;
        while (i > 0 && buf[i - 1].tick > renderTick) i--;
        const b = buf[i], a = buf[Math.max(0, i - 1)];
        if (a === b || b.tick <= renderTick) {
          // extrapolate a little if we're starved
          const over = Math.min(6, renderTick - b.tick) * DT;
          p = { ...b.p, x: b.p.x + b.p.vx * over, y: b.p.y + Math.max(-3, b.p.vy) * over * 0.5, z: b.p.z + b.p.vz * over };
        } else {
          const f = clamp((renderTick - a.tick) / (b.tick - a.tick), 0, 1);
          p = { ...b.p, x: a.p.x + (b.p.x - a.p.x) * f, y: a.p.y + (b.p.y - a.p.y) * f, z: a.p.z + (b.p.z - a.p.z) * f, yaw: lerpAngle(a.p.yaw, b.p.yaw, f), pitch: a.p.pitch + (b.p.pitch - a.p.pitch) * f };
          if (Math.hypot(b.p.x - a.p.x, b.p.z - a.p.z) > 6) p = { ...b.p };
        }
        this.remoteFootsteps(p, dt);
        this.shownAt.set(id, { x: p.x, y: p.y, z: p.z, crouch: (p.flags & 2) !== 0 });
      }
      const re = this.roster.get(id);
      const self = id === this.t.localId;
      if (self && this.showingRunner) {
        const { vel, state, crouched, sprinting } = this.mv;
        p = { ...p, x: this.renderPos.x, y: this.renderPos.y, z: this.renderPos.z,
          vx: vel.x, vy: vel.y, vz: vel.z, yaw: this.viewYaw, pitch: this.viewPitch, state,
          weapon: WEAPON_IDS.indexOf(this.ws.slots[this.ws.active]),
          flags: (p.flags & ~18) | (crouched ? 2 : 0) | (sprinting ? 16 : 0) };
      }
      // emoting: show our own avatar at the predicted position, facing where we started the emote
      if (self && this.localEmote) p = { ...p, x: this.renderPos.x, y: this.renderPos.y, z: this.renderPos.z, vx: 0, vy: 0, vz: 0, yaw: this.emoteYaw, pitch: 0, state: MoveState.Ground, flags: (p.flags | 1) & ~4 };
      // other players' emotes come from the snapshots, timed to the moment we render them at
      let emote: { e: number; t: number; key: number } | undefined;
      if (self) emote = this.localEmote ?? undefined;
      else if (p.emote >= 0 && renderTick >= p.emoteStart) emote = { e: p.emote, t: (renderTick - p.emoteStart) * DT, key: p.emoteStart };
      const wall = p.state !== MoveState.WallRun ? 0 : self && this.showingRunner ? this.wallSide() : this.wallSideOf(p);
      // The rendered position interpolates between the previous and current simulation ticks.
      const motion = self && this.showingRunner ? {
        events: this.moveEvents, landSpeed: this.mv.landSpeed,
        mantlePhase: this.mv.mantleDur > 0 ? clamp((this.mv.mantleT - DT + this.acc) / this.mv.mantleDur, 0, 1) : 0,
      } : undefined;
      list.push({ p, motion, name: this.nameOf(id), friendly: this.isFriendly(id), isLocal: self && !this.localEmote && !this.showingRunner, emote, skin: re?.skin, blade: re?.blade, fin: re?.fin, wall });
    }
    this.moveEvents = 0;
    this.players.sync(list, dt, this.r.camera);
  }

  /** Which side of a wall-running player the wall is on (1 right, -1 left), for their lean. */
  private wallSideOf(p: NetPlayer): number {
    const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    const from = { x: p.x, y: p.y + 1, z: p.z };
    let best = 0, bestF = 1;
    for (const side of [1, -1]) {
      this.world.trace(this.wallTrace, from, { x: from.x + rx * side * 0.9, y: from.y, z: from.z + rz * side * 0.9 }, ZERO, ZERO, MASK_SHOT);
      if (this.wallTrace.fraction < bestF) { bestF = this.wallTrace.fraction; best = side; }
    }
    return best;
  }

  private remoteFootsteps(p: NetPlayer, dt: number) {
    let st = this.remoteStep.get(p.id);
    if (!st) this.remoteStep.set(p.id, (st = { d: 0, x: p.x, z: p.z, state: p.state, vy: p.vy }));
    const moved = Math.hypot(p.x - st.x, p.z - st.z);
    st.x = p.x; st.z = p.z;
    if (!(p.flags & 1) || p.flags & 32) return;
    if (p.state === MoveState.Ground || p.state === MoveState.WallRun) {
      st.d += moved;
      if (st.d > (p.state === MoveState.WallRun ? 1.6 : 2.3)) {
        st.d = 0; audio.play3d(`step_${Math.floor(Math.random() * 4)}`, p.x, p.y, p.z, 0.8, 1, 4);
        if (Math.hypot(p.x - this.mv.pos.x, p.z - this.mv.pos.z) < 15 && !this.isFriendly(p.id)) this.hud.soundCue(Math.atan2(-(p.x - this.mv.pos.x), -(p.z - this.mv.pos.z)) - this.viewYaw, 'step');
      }
    }
    if (st.state !== MoveState.Ground && p.state === MoveState.Ground && st.vy < -5) audio.play3d('land', p.x, p.y, p.z, 0.7, 1, 4);
    if (st.state === MoveState.Ground && p.state === MoveState.Air && p.vy > 4) audio.play3d('jump', p.x, p.y, p.z, 0.6, 1, 4);
    st.state = p.state; st.vy = p.vy;
    void dt;
  }

  private updateAudio(dt: number) {
    const mv = this.mv;
    const hs = lenXZ(mv.vel);
    if (this.alive && (mv.state === MoveState.Ground || mv.state === MoveState.WallRun)) {
      this.stepDist += hs * dt;
      const stride = mv.state === MoveState.WallRun ? 1.5 : mv.sprinting ? 2.4 : 2.0;
      if (this.stepDist > stride && hs > 1.5 && !mv.crouched) { this.stepDist = 0; audio.play(`step_${Math.floor(Math.random() * 4)}`, mv.sprinting ? 0.35 : 0.22, 0.95 + Math.random() * 0.1); }
    }
    audio.loop('slide', this.alive && mv.state === MoveState.Slide ? clamp(hs / 12, 0.15, 0.6) : 0, clamp(hs / 15, 0.2, 1));
    const speed = Math.hypot(mv.vel.x, mv.vel.y, mv.vel.z);
    audio.loop('wind', this.alive ? clamp((speed - 7) / 16, 0, 0.5) : 0, clamp(speed / 20, 0.1, 1));
  }

  private updateHud(dt: number) {
    const def = activeDef(this.ws);
    const s = this.latest;
    if (this.t.cfg.mode === 'range') {
      this.updateGuide();
      while (this.dmgWindow.length && this.time - this.dmgWindow[0].t > 3) this.dmgWindow.shift();
    }
    const spread = currentSpread(this.ws, this.mv);
    const pxPerDeg = window.innerHeight / this.r.camera.fov;
    this.hud.update(dt, {
      hp: this.hp, alive: this.alive, respawnT: this.respawnT,
      weapon: def.id === 'knife' ? bladeModel(wallet.blade).name.toUpperCase() + ' KNIFE' : def.name, cls: def.cls, mag: this.ws.mags[this.ws.active], magSize: def.mag, reload: this.ws.reload > 0,
      reloadK: this.ws.reload > 0 ? 1 - this.ws.reload / (def.perShell ?? (this.ws.mags[this.ws.active] === 0 ? def.reloadEmpty : def.reload)) : 0,
      secondary: WEAPONS[this.ws.slots[this.ws.active === 0 ? 1 : 0]].name,
      spreadPx: spread * pxPerDeg, ads: this.ws.ads, scope: this.vm.scoped, scopeKind: this.vm.scopeKind,
      speed: lenXZ(this.mv.vel), state: this.mv.state,
      timeLeft: s?.timeLeft ?? 0, teamScores: s?.teamScores ?? [0, 0], phase: s?.phase ?? 'live',
      ping: this.t.ping, fps: 0, drawCalls: this.r.info.calls, tris: this.r.info.tris, scale: this.r.info.scale,
      trialTime: this.trialDone >= 0 ? this.trialDone : this.trialStart >= 0 ? this.time - this.trialStart : -1,
      trialCp: this.trialSplits.length, trialTotal: this.t.map.trial?.checkpoints.length ?? 0,
      dps: this.dmgWindow.reduce((a, b) => a + b.d, 0) / 3,
      debug: this.debug ? `state ${['GROUND', 'AIR', 'SLIDE', 'WALLRUN', 'MANTLE'][this.mv.state]} | v ${lenXZ(this.mv.vel).toFixed(1)} m/s | y ${this.mv.pos.y.toFixed(2)} | pending ${this.pending.length} | tick ${this.latestTick} | mouse ${this.input.mouseMode.toUpperCase()} ev ${this.input.stats.events} min|d| ${Number.isFinite(this.input.stats.minAbs) ? this.input.stats.minAbs : '-'} zero ${this.input.stats.zero}` : '',
      loot: s?.loot, weaponSlots: this.ws.slots, active: this.ws.active, emoting: !!this.localEmote,
      wallrun: this.mv.state === MoveState.WallRun ? 1 - this.mv.wallTime / MOVE.wallRunMaxTime : -1,
      airJumps: this.mv.airJumps,
    }, this.r.camera);
    // trial checkpoint markers are projected by the hud
    if (this.t.map.trial && this.t.cfg.mode === 'trial') {
      const cp = this.t.map.trial.checkpoints[this.trialSplits.length];
      if (this.checkpoint) {
        const {box, tint} = this.checkpoint;
        box.visible = !!cp && this.trialDone < 0;
        if (box.visible) {
          box.position.set(...cp.p);
          box.scale.set(...cp.s);
          tint.material.color.set(this.trialSplits.length + 1 === this.t.map.trial.checkpoints.length ? '#55ffbc' : '#ff7017');
        }
      }
      if (cp && this.trialDone < 0) { v2.set(cp.p[0], cp.p[1] + cp.s[1] / 2, cp.p[2]); this.hud.waypoint(v2, this.r.camera, this.trialSplits.length === this.t.map.trial.checkpoints.length - 1 ? 'FINISH' : `CP ${this.trialSplits.length + 1}`, v2.distanceTo(this.r.camera.position)); }
      else this.hud.waypoint(null, this.r.camera, '', 0);
    }
  }

  private updateGuide() {
    const k = settings.keys;
    const pad = this.input.device === 'pad';
    const touch = this.input.device === 'touch' || (IS_TOUCH && !pad);
    const jump = touch ? 'JUMP' : pad ? 'A' : keyLabel(k.jump);
    const slide = touch ? 'SLIDE' : pad ? 'B' : keyLabel(k.crouch);
    const forward = touch ? 'Push the stick forward' : pad ? 'Push LS forward' : 'Hold ' + keyLabel(k.forward);
    const sprint = settings.autoSprint || touch ? forward : forward + (pad ? ' + L3' : ' + ' + keyLabel(k.sprint));
    const toggle = touch ? 'GUIDE' : pad ? 'R3' : keyLabel(k.use);
    const lessons = [
      { bit: RANGE_HIT, name: 'Target practice', hint: 'Hit a target. ' + (touch ? 'Hold AIM, then FIRE.' : pad ? 'Aim with LT and fire with RT.' : 'Right-click to aim, left-click to fire.') },
      { bit: MEV.SLIDE_START, name: 'Slide', hint: sprint + ' to sprint. Hold ' + slide + ' under the tunnel.', point: [20, 2.6, -9] },
      { bit: MEV.VAULT, name: 'Vault', hint: 'Run at the low rail. Press ' + jump + ' one step before it.', point: [20, 1.8, -26] },
      { bit: MEV.MANTLE, name: 'Climb', hint: forward + ' and hold ' + jump + ' near the ledge to pull up.', point: [20, 3.4, -34] },
      { bit: MEV.DOUBLE_JUMP, name: 'Double jump', hint: 'Jump, then press ' + jump + ' again at the top of your jump.' },
    ];
    // Credit moves in any order so players can explore freely.
    const remaining = lessons.filter(l => !(this.drills & l.bit));
    const next = remaining[0];
    if (!next && this.guideDoneAt === Infinity) this.guideDoneAt = this.time;
    const show = this.guide && this.time - this.guideDoneAt < 5;
    const point = show && next?.point;
    const marker = point ? v2.set(point[0], point[1], point[2]) : null;
    this.hud.waypoint(marker, this.r.camera, next?.name.toUpperCase() ?? '', marker?.distanceTo(this.renderPos) ?? 0);
    if (!show) return this.hud.lesson('', '', '');
    const title = next ? (lessons.length - remaining.length + 1) + ' / ' + lessons.length + '   ' + next.name : 'Course complete';
    const camera = touch ? 'CAM' : pad ? 'LB' : keyLabel(k.camera);
    const inspect = touch ? 'VIEW' : pad ? 'D-pad right' : keyLabel(k.inspect);
    this.hud.lesson(title, next?.hint ?? camera + ' switches camera. Equip your knife and press ' + inspect + ' to spin it.',
      toggle + (next ? ' · Hide guide' : ' · Replay'));
  }

  setPaused(p: boolean) {
    this.paused = p;
    if (p) this.pendingSlot = -1;
    if (p) audio.stopLoops();
  }

  /** Change loadout (applies on next respawn). */
  setLoadout(l: [WeaponId, WeaponId]) { this.t.setLoadout(l); }

  restartTrial() {
    if (this.t.cfg.mode !== 'trial') return;
    // inject a USE press next tick
    const cmd: InputCmd = { fwd: 0, right: 0, buttons: BTN.USE, yaw: this.viewYaw, pitch: this.viewPitch, seq: ++this.seq, viewTick: this.clockTick };
    this.t.sendInput(cmd);
  }

  dispose() {
    this.closeWheel(false);
    this.input.enabled = false;
    audio.stopLoops();
    this.players.clear();
    this.r.scene.remove(this.mapGroup, this.players.group);
    // Session-local resources. Leave shared GLB geometry and finish caches alive.
    for (const obj of [this.sky, this.fx.group, this.decor, this.ghostMesh]) {
      if (!obj) continue;
      obj.removeFromParent();
      obj.traverse(o => {
        const m = o as THREE.Mesh;
        if (!m.geometry) return;
        m.geometry.dispose();
        if (m instanceof THREE.InstancedMesh) m.dispose();
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
          (mat as THREE.MeshBasicMaterial).map?.dispose();
          mat.dispose();
        }
      });
    }
    this.vm.detach(this.r.vmScene);
    this.mapGroup.children.forEach(o => (o as THREE.Mesh).geometry?.dispose());
    this.mats.dispose();
    this.t.close();
  }
}

function lerpAngle(a: number, b: number, t: number) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
function haptic(ms: number) { if (settings.haptics && IS_TOUCH && navigator.vibrate) try { navigator.vibrate(ms); } catch { /* */ } }
function wrap(a: number) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
function easeInOut(t: number) { return t * t * (3 - 2 * t); }
export { WEAPON_IDS };
