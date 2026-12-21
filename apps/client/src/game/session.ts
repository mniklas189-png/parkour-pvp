import { chestField, dropField } from '../render/chests';
import { stormWall } from '../render/worlds';
import { runnerSilhouette } from '../render/runner';
import { scenery } from '../render/scenery';
import { checkpointMarker } from '../render/gates';
import * as THREE from 'three';
import {
  World, PlayerMove, WeaponState, InputCmd, Snapshot, NetPlayer, RosterEntry, EvType, SimEvent, Shot,
  newPlayerMove, newWeaponState, copyPlayerMove, copyWeaponState, simulateCmd, eyeHeight, WEAPONS, WEAPON_IDS,
  MoveState, MEV, BTN, RACE_BUTTONS, MAX_BOOST, DEG, clamp, lenXZ, MOVE, MAX_HEALTH, newTrace, MASK_SHOT, currentSpread, activeDef, HitZone, WeaponId,
  nearbyLoot, dropTier, LOOT_TIERS, knifeOnly, nextSlot, stormAt, bladeModel, inputFrozen, EMOTES, EMOTE_COOLDOWN, emoteCancelled,
} from '@vr/shared';
import { Renderer } from '../engine/renderer';
import { Input } from '../input/input';
import { settings, keyLabel, IS_TOUCH, haptic } from '../engine/settings';
import { artDirection } from '../render/environment/direction';
import { supplyAngles } from '../render/environment/supplies';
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
import { profile, recordMatch, recordTrial, trialPR, saveGhost, loadGhost, GHOST_HZ, GHOST_LIMIT } from './profile';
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

/**
 * Touch aim assist tuning (controller keeps its own gentler values in aimAssist()).
 * Angles in radians, rates per second. Toned down on 2026-12-19: it locked on too hard.
 */
export const TOUCH_ASSIST = {
  /** Pressing AIM near a target pulls toward it for this long... */
  snapTime: 0.2,
  /** ...within this angle (and this multiple of the target's apparent size)... */
  snapReach: 0.17, snapCone: 2.6,
  /** ...covering this share of the gap per step: the last bit of aim is the player's. */
  snapPull: 0.6,
  /** Widest angle a target is tracked at, at hip fire and extra when fully aimed. */
  reach: 0.1, reachAds: 0.05, cone: 2,
  /** Share of a strafing target's turn the view follows while engaged. */
  follow: 0.6,
  /** Magnetism: pull rate (hip, extra when aimed) and how much of the gap it closes. */
  rate: 3, rateAds: 2, pull: 0.6, pitch: 0.75,
  /** Only holding AIM (no look, move or fire input) still pulls, but this much weaker. */
  passive: 0.45,
  /** Friction: look slow-down right on the target (hip, extra when aimed). */
  friction: 0.32, frictionAds: 0.13,
};

/**
 * Cinematic recoil for heavy guns, client view only (the shared recoil values and the sim are
 * unchanged). Weight 0 (automatics, bursts) keeps the plain per-shot kick.
 */
export const SHOT_FEEL: Partial<Record<WeaponId, number>> = { longbow: 1, breaker: 0.65, rook: 0.45, quasar: 0.45, talon: 0.25 };
export const SHOT_PUNCH = {
  /** Guns at least this slow (s between shots) spring the aim kick in and ease it back. */
  slowGun: 0.4,
  /** The real aim kick arrives at this rate (1/s): about 90% in 60 ms instead of one frame. */
  kickIn: 38,
  /** Slow guns start settling back this long after the shot, easing in at this rate (1/s). */
  settleAfter: 0.22, settleRate: 5.5, settleEase: 0.16,
  /** Aim-neutral effects at weight 1: camera roll (rad), FOV pulse (deg of base FOV), push-back (m), scope pulse (scale). */
  roll: 0.05, fov: 6, push: 0.09, scope: 0.07,
  /** The punch envelope is a damped spring (stiffness 1/s^2, damping ratio) kicked by weight x impulse:
   *  peaks at about 1 after ~90 ms, swings back a little and settles in ~0.5 s. */
  stiffness: 180, damping: 0.42, impulse: 23,
};

export interface MatchResult {
  mode: string; mapName: string; won: boolean; placement: number; kills: number; deaths: number; score: number;
  accuracy: number; headshots: number; roster: RosterEntry[]; winnerName: string; teamScores: [number, number]; myTeam: number; credits?: number;
}

export interface TrialResult {
  time: number; splits: number[]; previous?: { time: number; splits: number[] };
  record: boolean; credits: number; peakSpeed: number; recoveries: number;
}

interface InterpSample { tick: number; p: NetPlayer }

export interface ChestPickup { gold: boolean; kits: number; shield: number; uid?: number }

export class GameSession {
  readonly world: World;
  private mats: MaterialLib;
  private mapGroup: THREE.Group;
  private decor: THREE.Group;
  private checkpoint?: ReturnType<typeof checkpointMarker>;
  private nextGate?: ReturnType<typeof checkpointMarker>;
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
  /** Aim kick still to arrive (slow guns spring it in), and the visual punch spring. */
  private kickP = 0; private kickY = 0;
  private punch = 0; private punchV = 0; private punchSide = 1;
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
  trialStart = -1;
  trialSplits: number[] = [];
  trialDone = -1;
  trialResult?: TrialResult;
  private peakSpeed = 0;
  private lastBoost = 0;
  private raceCount = 0;
  private raceRecoveries = 0;
  private get trialRun() {
    if (this.t.cfg.race) return this.latest?.race?.rows.find(r => r.id === this.t.localId);
    return this.t.cfg.mode === 'trial' ? this.t.sim?.players.get(this.t.localId)?.trial : undefined;
  }
  private get trialTime() {
    return this.trialDone >= 0 ? this.trialDone : this.trialStart >= 0 ? (this.latestTick - this.trialStart) * DT : -1;
  }
  private ghostRec: number[] = [];
  private ghost: number[] | null = null;
  private ghostMesh: THREE.Mesh | null = null;
  // range
  private guide = true;
  private drills = 0;
  private guideDoneAt = Infinity;
  private dmgWindow: { t: number; d: number }[] = [];
  inventoryOpen = false;
  wantsInventory: boolean | ChestPickup = false;
  paused = false;
  ended = false;
  private time = 0;
  private hits = 0; private shotsFired = 0; private heads = 0;
  private streak = 0;
  onEnd: (r: MatchResult) => void = () => {};
  debug = false;

  constructor(private r: Renderer, private input: Input, private hud: Hud, readonly t: Transport) {
    const map = { ...t.map, theme: artDirection(t.map) };
    this.world = t.sim?.world ?? new World(map.brushes, map.gravityScale);
    this.players = new PlayerViews(this.world);
    this.mats = createMaterialLib(settings.quality, map, QUALITY_PRESETS[settings.quality].anisotropy);
    // The renderer switches shadow maps live, including for parked vehicles.
    this.mapGroup = buildMapMeshes(map, this.world, this.mats);
    const supplies = supplyAngles(map, this.world);
    this.decor = scenery(map, settings.quality === 'low', supplies);
    if (t.cfg.mode === 'royale') {
      this.updateDrops = dropField(this.decor,map.royale?.chests.length ?? 0);
      if (map.royale) this.updateChests = chestField(this.decor, map, supplies);
      this.storm = stormWall();
      this.decor.add(this.storm);
    }
    r.scene.add(this.decor);
    this.sky = createSky(map.theme, settings.quality === 'low');
    r.scene.add(this.mapGroup, this.sky, this.fx.group, this.players.group);
    r.applyTheme(map.theme, this.sky);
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
      this.nextGate = checkpointMarker(true);
      // Keep takeoff markings visible below the reticle, with the knife at the edge of the frame.
      if (map.trial?.difficulty) r.vmCamera.setViewOffset(innerWidth, innerHeight, -innerWidth*.11, -innerHeight*.11, innerWidth, innerHeight);
      this.decor.add(this.checkpoint.box, this.nextGate.box);
      this.positionGates();
    }
    if (t.cfg.mode === 'trial' && !t.cfg.race) {
      this.ghost = loadGhost(map.id);
      this.ghostMesh = new THREE.Mesh(runnerSilhouette(), new THREE.MeshBasicMaterial({ color: '#50eaff', transparent: true, opacity: 0.38, depthWrite: false }));
      this.ghostMesh.visible = false;
      r.scene.add(this.ghostMesh);
    }
    this.seed = (t.localId * 2654435761) >>> 0;
    hud.setMode(t.cfg.mode, map, t.kind === 'online');
    // Seed prediction with the authored spawn before the first local input can overwrite its yaw.
    if (t.sim) {
      t.onRoster(t.sim.roster());
      this.onSnapshot(t.sim.snapshotFor(t.localId, []));
    }
    input.enabled = true;
  }

  private nameOf(id: number) { return this.roster.get(id)?.name ?? (id === this.t.localId ? settings.playerName : `#${id}`); }
  private teamOf(id: number) { return this.roster.get(id)?.team ?? this.latest?.players.find((p) => p.id === id)?.team ?? 0; }
  private isFriendly(id: number) { return this.t.cfg.mode === 'tdm' && this.teamOf(id) === this.teamOf(this.t.localId); }
  private get teamGame() { const m = this.t.cfg.mode; return m === 'tdm' || m === 'duel'; }

  // ---------------------------------------------------------------- snapshots
  private onSnapshot(s: Snapshot) {
    const previous = this.latest?.loot;
    this.latest = s;
    if (s.loot && previous && s.you && s.phase === 'live') {
      const loot = s.loot, ws = s.you.ws;
      let chest;
      for (let i = 0; i < loot.opened.length; i++) {
        if (!loot.opened[i] || previous.opened[i]) continue;
        const spot = this.t.map.royale?.chests[i];
        if (!spot) continue;
        const { x, y, z, gold } = spot;
        if (loot.opened[i] === this.t.localId) chest = spot;
        else {
          if (Math.hypot(x-this.mv.pos.x, y-this.mv.pos.y, z-this.mv.pos.z) > 24) continue;
          audio.play3d('crate_unlock', x, y+.7, z, .6, 1, 3);
        }
        if (!settings.reduceMotion) this.fx.burst(x, y+.88, z, gold ? '#ffe073' : '#64ecff', gold ? 48 : 25);
      }
      const gained: string[] = [];
      for (const slot of [0,1] as const) {
        const id = ws.slots[slot];
        if (id !== 'knife' && (id !== this.ws.slots[slot] || loot.tiers[slot] > previous.tiers[slot])) {
          gained.push(LOOT_TIERS[loot.tiers[slot]].name.toUpperCase()+' '+WEAPONS[id].name);
        }
      }
      const kits = loot.kits-previous.kits;
      if (kits > 0) gained.push('+'+kits+(kits===1 ? ' MEDKIT' : ' MEDKITS'));
      if (loot.shield > previous.shield) gained.push('+'+(loot.shield-previous.shield)+' SHIELD');
      if (chest) {
        const { x, y, z, gold } = chest;
        const pack = loot.drops.find(d => d.owner === 0 && Math.hypot(d.pos.x-x, d.pos.y-y, d.pos.z-z) < .05);
        const tier = pack ? dropTier(pack) : 0;
        this.wantsInventory = { gold: !!gold, kits: Math.max(0, kits), shield: Math.max(0, loot.shield - previous.shield), uid: pack?.uid };
        audio.play('crate_unlock', .78, gold ? .94 : 1.12);
        audio.play(gold ? 'reveal_epic' : tier >= 2 ? 'reveal_rare' : 'emote_chime', gold ? .5 : .36, 1.13, 'ui');
        haptic(gold ? 38 : 17);
      } else if (gained.length) {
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
    if (s.race) this.syncRace(s);
    for (const e of s.events) this.onEvent(e);
    if (this.trialStart >= 0 && this.trialDone < 0) {
      this.peakSpeed = Math.max(this.peakSpeed, lenXZ(this.mv.vel));
      // One sample every three simulation ticks, independent of render rate and pause duration.
      if (!s.race && (s.tick - this.trialStart) % (MOVE.tickRate / GHOST_HZ) === 0 && this.trialTime < GHOST_LIMIT) {
        const {x,y,z} = this.mv.pos;
        this.ghostRec.push(+x.toFixed(2), +y.toFixed(2), +z.toFixed(2));
      }
    }
  }

  private reconcile(you: NonNullable<Snapshot['you']>) {
    const wasAlive = this.alive;
    this.hp = you.hp; this.alive = you.alive; this.respawnT = you.respawnT;
    if (!you.alive) { this.closeWheel(false); this.stopLocalEmote(); this.pending.length = 0; copyPlayerMove(this.mv, you.mv); copyWeaponState(this.ws, you.ws); this.ws.ads = 0; this.clearPunch(); return; }
    if (!wasAlive) {
      // fresh spawn: hard reset
      copyPlayerMove(this.mv, you.mv); copyWeaponState(this.ws, you.ws);
      this.viewYaw = you.mv.yaw; this.viewPitch = this.t.map.trial?.difficulty ? -7 * DEG : 0; this.pending.length = 0;
      this.curPos.set(this.mv.pos.x, this.mv.pos.y, this.mv.pos.z); this.prevPos.copy(this.curPos); this.smooth.set(0, 0, 0);
      this.recoilP = this.recoilY = 0; this.clearPunch();
      this.hud.hideDeath();
      return;
    }
    while (this.pending.length && this.pending[0].seq <= you.ack) this.pending.shift();
    const ox = this.mv.pos.x, oy = this.mv.pos.y, oz = this.mv.pos.z;
    copyPlayerMove(this.mv, you.mv);
    copyWeaponState(this.ws, you.ws);
    const shots: Shot[] = [];
    for (const cmd of this.pending) simulateCmd(this.world, this.mv, this.ws, cmd, this.seed, !!this.t.cfg.infiniteAmmo || this.t.cfg.mode === 'range', this.frozenNow(), shots, this.trialRun?.boost);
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
        if (!this.t.cfg.race && e.id === me) this.onTrial(e);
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
            this.hud.banner(mine ? 'ROUND WON' : 'ROUND LOST', 2600);
            audio.play(mine ? 'kill' : 'ui_click', 0.8, 1, 'ui');
          }
        }
        break;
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
      if (n !== this.duelCount) audio.play('count_' + n, 1, 1, 'ui');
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
        audio.play('count_' + n, 1, 1, 'ui');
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
    if (res.mode === 'royale' || res.mode === 'ffa' || res.mode === 'tdm' || res.mode === 'duel') res.credits = award(matchReward({ mode: res.mode, kills: res.kills, headshots: res.headshots, won, rounds: res.teamScores[myTeam] }));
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

  // Rebuild local progress from authoritative splits even if a snapshot was skipped.
  private syncRace(s: Snapshot) {
    const id = this.t.localId, race = s.race!;
    const row = race.rows.find(r => r.id === id);
    if (!row || !s.you) return;
    const event = { t: EvType.Trial, id, index: 0, time: 0 } as const;
    const reset = !race.startTick && this.trialStart >= 0;
    const recover = row.recoveries > this.raceRecoveries;
    this.raceRecoveries = row.recoveries;
    if (reset || recover) {
      this.pending.length = 0;
      copyPlayerMove(this.mv, s.you.mv);
      if (reset) this.onTrial({ ...event, kind: 'reset' });
    }
    const count = Math.ceil(s.roundT);
    if (count && this.raceCount !== count) audio.play('count_' + count, 1, 1, 'ui');
    this.raceCount = count;
    if (!race.startTick) return;
    if (this.trialStart !== race.startTick) {
      this.onTrial({ ...event, kind: 'start' });
      this.trialStart = race.startTick;
      audio.play('cp', .8, 1.25, 'ui');
    }
    for (let index = this.trialSplits.length; index < row.splits.length; index++) {
      const finish = index + 1 === this.t.map.trial!.checkpoints.length;
      this.onTrial({ ...event, kind: finish ? 'finish' : 'cp', index, time: row.splits[index] });
    }
    if (recover) this.onTrial({ ...event, kind: 'recover', index: row.splits.length - 1, time: this.trialTime });
  }

  private onTrial(e: Extract<SimEvent, { t: EvType.Trial }>) {
    const id = this.t.map.id;
    if (e.kind === 'reset' || e.kind === 'recover') {
      this.lastBoost = 0;
      this.stopLocalEmote();
      this.closeWheel(false);
      this.input.resetToggles();
      this.viewYaw = this.mv.yaw; this.viewPitch = this.t.map.trial?.difficulty ? -7 * DEG : this.mv.pitch;
      this.curPos.set(this.mv.pos.x, this.mv.pos.y, this.mv.pos.z);
      this.prevPos.copy(this.curPos);
      this.smooth.set(0, 0, 0);
      this.roll = this.dip = this.dipV = this.fovK = this.recoilP = this.recoilY = 0;
      this.rollT = 1; this.eyeH = eyeHeight(this.mv); this.clearPunch();
      if (e.kind === 'recover') {
        audio.play('emote_whoosh', .42, .86, 'ui');
        this.hud.trial.recover(e.index, e.time);
        return;
      }
    }
    if (e.kind === 'reset' || e.kind === 'start') {
      this.trialStart = e.kind === 'start' ? this.latestTick : -1;
      this.trialDone = -1;
      this.trialResult = undefined;
      this.trialSplits = []; this.ghostRec = []; this.peakSpeed = 0;
      this.hud.trial.reset();
      return;
    }
    this.trialSplits.push(e.time);
    const previous = trialPR(id);
    const boost = this.trialRun?.boost ?? 0;
    if (e.kind === 'cp') {
      this.hud.trial.split(e.index, e.time, previous?.splits?.[e.index], boost);
      audio.play('cp', .62, 1 + .07 * (boost || e.index % 5), 'ui');
      if (boost) audio.play('emote_whoosh', .26, 1.15, 'ui');
      if (boost === MAX_BOOST && this.lastBoost < MAX_BOOST) audio.play('emote_chime', .36, 1.2, 'ui');
      if (!settings.reduceMotion) {
        const {x,y,z} = this.mv.pos;
        this.fx.burst(x - Math.sin(this.mv.yaw)*1.7, y+.7, z - Math.cos(this.mv.yaw)*1.7, boost ? '#59f5ff' : '#ffae4d', 16, 1.4);
      }
      this.lastBoost = boost;
      haptic(boost === MAX_BOOST ? 18 : 10);
      return;
    }
    if (this.trialResult) return;
    this.trialDone = e.time;
    const record = !this.t.cfg.race && (!previous || e.time < previous.time);
    if (record) {
      recordTrial(id, e.time, this.trialSplits);
      this.ghost = e.time <= GHOST_LIMIT ? this.ghostRec : null;
      if (this.ghost) saveGhost(id, this.ghost);
    }
    this.trialResult = {
      time: e.time, splits: this.trialSplits.slice(), previous, record, credits: award(record ? 90 : 30),
      peakSpeed: this.peakSpeed, recoveries: this.trialRun?.recoveries ?? 0,
    };
    audio.play(record ? 'reveal_epic' : 'reveal_rare', .63, 1.1, 'ui');
    haptic(42);
  }

  private positionGates() {
    const gates = this.t.map.trial!.checkpoints, i = this.trialSplits.length;
    this.checkpoint!.place(gates[i], i === gates.length - 1, settings.reduceMotion ? 0 : this.time);
    this.nextGate!.place(gates[i+1], i === gates.length - 2, 0);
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
    this.applyKick(dt);
    this.recoverRecoil(dt);

    // fixed-step simulation
    this.acc += dt;
    if (this.acc > 0.25) this.acc = 0.25;
    while (this.acc >= DT) {
      this.acc -= DT;
      if (this.trialDone < 0) this.tick();
      if (this.trialDone >= 0) { this.acc = 0; break; }
    }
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
    else this.updateDuel(dt);
    if (this.vm.needsWarm) { this.vm.needsWarm = false; this.r.warm(); }
    this.r.updateShadowCenter(pos.x, pos.y, pos.z);
    if (!this.paused && !this.ended) this.updateAudio(dt);
    this.updateHud(dt);
    if (this.ghostMesh && this.ghost && this.trialStart >= 0 && this.trialDone < 0) {
      const t = this.trialTime * GHOST_HZ;
      const i = Math.floor(t) * 3;
      if (i + 5 < this.ghost.length) {
        const f = t - Math.floor(t);
        const dx = this.ghost[i+3] - this.ghost[i], dz = this.ghost[i+5] - this.ghost[i+2];
        const dy = this.ghost[i+4] - this.ghost[i+1];
        if (Math.hypot(dx, dz) > .01) this.ghostMesh.rotation.y = Math.atan2(-dx, -dz);
        this.ghostMesh.position.set(this.ghost[i] + dx*f, this.ghost[i+1] + dy*f, this.ghost[i+2] + dz*f);
        // Hide the path across recoveries and keep a tied ghost out of the player's face.
        this.ghostMesh.visible = Math.hypot(dx,dy,dz) < 2.5 && this.ghostMesh.position.distanceTo(this.renderPos) > 1.1;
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
    if (this.t.cfg.race || !settings.aimAssist || this.input.device === 'kbm') return 1;
    const touch = this.input.device === 'touch';
    const ads = this.ws.ads;
    const def = activeDef(this.ws);
    // no snap for scoped rifles: a free one-shot quickscope would be too strong against mouse players
    if (touch && ads > 0 && this.assistPrevAds === 0 && def.cls !== 'SNIPER' && def.cls !== 'DMR') this.assistSnap = TOUCH_ASSIST.snapTime;
    this.assistPrevAds = ads;
    this.assistSnap = Math.max(0, this.assistSnap - dt);
    const snapping = this.assistSnap > 0;
    if (def.cls === 'MELEE') return 1;
    const maxDist = def.cls === 'SNIPER' || def.cls === 'DMR' ? 110 : def.cls === 'SHOTGUN' ? 30 : 70;
    const cam = this.r.camera;
    const ex = cam.position.x, ey = cam.position.y, ez = cam.position.z;
    // widest angle (radians) a target may be off the crosshair
    const T = TOUCH_ASSIST;
    const reach = snapping ? T.snapReach : touch ? T.reach + T.reachAds * ads : 0.09;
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
      const cone = touch ? Math.min(reach, Math.max(0.05, Math.atan2(1.3, flat) * (snapping ? T.snapCone : T.cone))) : Math.min(reach, Math.max(0.035, Math.atan2(0.9, flat)) * 2.2);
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
    const active = snapping || looking || firing || Math.abs(mx) + Math.abs(my) > 0.2;
    const engaged = active || (touch && ads > 0.5);
    // follow (touch): turn with the target as it strafes (or as we move)
    const dirYaw = this.viewYaw + bestYaw;
    if (touch && best === this.assistId && engaged) this.viewYaw += wrap(dirYaw - this.assistYaw) * T.follow;
    this.assistId = best; this.assistYaw = dirYaw;
    if (engaged) {
      // controller keeps its gentler pull (yaw 0.35, pitch 0.25)
      const rate = snapping ? 16 : touch ? T.rate + T.rateAds * ads : 3.2;
      const k = touch ? 1 - Math.exp(-dt * rate) : Math.min(1, dt * rate);
      const pull = snapping ? T.snapPull : touch ? T.pull * (active ? 1 : T.passive) : 0.35;
      this.viewYaw += bestYaw * k * pull;
      this.viewPitch = clamp(this.viewPitch + bestPitch * k * (touch ? pull * T.pitch : 0.25), -1.54, 1.54);
    }
    // friction: strongest right on the target, fading out to the edge of the cone
    const near = 1 - Math.min(1, bestErr / bestCone);
    return touch ? 1 - near * (T.friction + T.frictionAds * ads) : 0.6;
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
    if (this.t.cfg.race) buttons &= RACE_BUTTONS;
    const renderTick = this.clockTick - this.interpDelay();
    // moving, jumping, crouching or shooting cancels an emote
    if (this.localEmote && (emoteCancelled({ fwd: my, right: mx, buttons }) || !this.alive)) this.stopLocalEmote();
    const yaw = this.localEmote ? this.emoteYaw : this.viewYaw, pitch = this.localEmote ? 0 : this.viewPitch;
    const cmd: InputCmd = { fwd: my, right: mx, buttons, yaw, pitch, seq: ++this.seq, viewTick: renderTick };
    this.prevPos.copy(this.curPos);
    if (this.alive && !this.ended) {
      const shots: Shot[] = [];
      const prevState = this.mv.state, prevSlot = this.ws.active, prevReload = this.ws.reload, prevMag = this.ws.mags[prevSlot];
      simulateCmd(this.world, this.mv, this.ws, cmd, this.seed, !!this.t.cfg.infiniteAmmo || this.t.cfg.mode === 'range', this.frozenNow(), shots, this.trialRun?.boost);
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
    // recoil kicks the view (player compensates by pulling down); slow heavy guns spring it in
    const weight = SHOT_FEEL[s.weapon] ?? 0;
    if (weight > 0 && def.interval >= SHOT_PUNCH.slowGun) { this.kickP += s.kickPitch * DEG; this.kickY += s.kickYaw * DEG; }
    else {
      this.viewPitch = clamp(this.viewPitch + s.kickPitch * DEG, -1.54, 1.54);
      this.viewYaw -= s.kickYaw * DEG;
      this.recoilP += s.kickPitch * DEG; this.recoilY += s.kickYaw * DEG;
    }
    this.recoverTarget = -1;
    if (weight > 0) {
      // aim-neutral punch: roll to a random side, FOV pulse, push-back and scope pulse (see updateCamera)
      this.punchSide = Math.random() < 0.5 ? -1 : 1;
      this.punchV += weight * SHOT_PUNCH.impulse;
    }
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

  private clearPunch() { this.kickP = this.kickY = this.punch = this.punchV = 0; }

  /** Feed the pending aim kick in (slow guns): fast, but over a few frames instead of one. */
  private applyKick(dt: number) {
    if (!this.kickP && !this.kickY) return;
    const k = 1 - Math.exp(-dt * SHOT_PUNCH.kickIn);
    let dp = this.kickP * k, dy = this.kickY * k;
    if (Math.abs(this.kickP - dp) < 1e-5 && Math.abs(this.kickY - dy) < 1e-5) { dp = this.kickP; dy = this.kickY; }
    this.kickP -= dp; this.kickY -= dy;
    this.viewPitch = clamp(this.viewPitch + dp, -1.54, 1.54);
    this.viewYaw -= dy;
    this.recoilP += dp; this.recoilY += dy;
  }

  private recoverRecoil(dt: number) {
    const def = activeDef(this.ws);
    // slow heavy guns hold the kick briefly, then ease back down; everything else waits for the next shot window
    const slow = (SHOT_FEEL[def.id] ?? 0) > 0 && def.interval >= SHOT_PUNCH.slowGun;
    const after = slow ? SHOT_PUNCH.settleAfter : def.interval + 0.06;
    if (this.ws.sinceShot > after && !this.kickP && (this.recoilP !== 0 || this.recoilY !== 0)) {
      if (this.recoverTarget < 0) this.recoverTarget = this.recoilP * (1 - def.recoilRecover);
      const rate = (slow ? SHOT_PUNCH.settleRate * Math.min(1, (this.ws.sinceShot - after) / SHOT_PUNCH.settleEase) : 9) * dt;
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
    // shot punch spring (visual only)
    const P = SHOT_PUNCH;
    this.punchV += (-this.punch * P.stiffness - this.punchV * 2 * P.damping * Math.sqrt(P.stiffness)) * Math.min(dt, 1 / 30);
    this.punch += this.punchV * Math.min(dt, 1 / 30);
    if (Math.abs(this.punch) < 1e-4 && Math.abs(this.punchV) < 1e-3) this.punch = this.punchV = 0;
    const punch = this.punch * motion;
    let bob = 0;
    const hs = lenXZ(mv.vel);
    if (settings.viewBob && mv.state === MoveState.Ground && hs > 1) bob = Math.sin(this.time * hs * 1.35) * 0.018 * Math.min(1, hs / 8) * motion;
    if (!this.alive) {
      if (this.storm && this.latest) {
        // royale: watch a runner who is still in
        const alive = this.latest.players.filter(p => (p.flags & 1) && p.id !== this.t.localId);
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
    // the punch only rolls, pushes back and widens the view: the screen centre stays on the aim
    cam.rotation.set(this.viewPitch - flip, this.viewYaw, this.roll + punch * P.roll * this.punchSide, 'YXZ');
    if (punch > 0) cam.position.addScaledVector(v2.set(0, 0, 1).applyQuaternion(cam.quaternion), punch * P.push);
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
        cam.rotateZ(this.roll + punch * P.roll * this.punchSide);
        this.showingRunner = runner = true;
      }
    }
    this.runnerShown = runner;
    // FOV: speed kick + ADS zoom
    const speedK = settings.speedFov ? clamp((hs - MOVE.sprintSpeed) / 10, 0, 1) : 0;
    this.fovK += (speedK - this.fovK) * Math.min(1, dt * 4);
    const def = activeDef(this.ws);
    const adsMul = 1 + (def.adsFov - 1) * easeInOut(this.ws.ads);
    this.r.setFov(settings.fov + this.fovK * 9 * motion + punch * P.fov, adsMul);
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
      // All runners start on the same mark. Keep the camera clear when paths overlap.
      const overlap = !self && !!this.t.cfg.race && this.renderPos.distanceToSquared(p) < 1.44;
      list.push({ p, motion, name: this.nameOf(id), friendly: !!this.t.cfg.race || this.isFriendly(id), isLocal: overlap || (self && !this.localEmote && !this.showingRunner), emote, skin: re?.skin, blade: re?.blade, fin: re?.fin, wall });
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
      spreadPx: spread * pxPerDeg, ads: this.alive ? this.ws.ads : 0, scope: this.alive && !this.ended && this.vm.scoped, scopeKind: this.vm.scopeKind,
      scopePulse: Math.max(0, this.punch) * SHOT_PUNCH.scope * (settings.reduceMotion ? 0.3 : 1),
      speed: lenXZ(this.mv.vel), state: this.mv.state,
      timeLeft: s?.timeLeft ?? 0, teamScores: s?.teamScores ?? [0, 0], phase: s?.phase ?? 'live',
      ping: this.t.ping, fps: 0, drawCalls: this.r.info.calls, tris: this.r.info.tris, scale: this.r.info.scale,
      dps: this.dmgWindow.reduce((a, b) => a + b.d, 0) / 3,
      debug: this.debug ? `state ${['GROUND', 'AIR', 'SLIDE', 'WALLRUN', 'MANTLE'][this.mv.state]} | v ${lenXZ(this.mv.vel).toFixed(1)} m/s | y ${this.mv.pos.y.toFixed(2)} | pending ${this.pending.length} | tick ${this.latestTick} | mouse ${this.input.mouseMode.toUpperCase()} ev ${this.input.stats.events} min|d| ${Number.isFinite(this.input.stats.minAbs) ? this.input.stats.minAbs : '-'} zero ${this.input.stats.zero}` : '',
      loot: s?.loot, weaponSlots: this.ws.slots, active: this.ws.active, emoting: !!this.localEmote,
      wallrun: this.mv.state === MoveState.WallRun ? 1 - this.mv.wallTime / MOVE.wallRunMaxTime : -1,
      airJumps: this.mv.airJumps,
    }, this.r.camera);
    if (this.t.map.trial && this.t.cfg.mode === 'trial') {
      const gates = this.t.map.trial.checkpoints, index = this.trialSplits.length, cp = gates[index];
      this.positionGates();
      if (s?.race) this.hud.trial.updateRace(s, this.t.localId);
      this.hud.trial.update(this.trialTime, index, this.trialRun?.boost ?? 0, this.input.device);
      if (cp) {
        v2.set(...cp.p);
        const dist = v2.distanceTo(this.renderPos);
        v2.y += cp.s[1] + .55;
        this.hud.waypoint(v2, this.r.camera, index === gates.length - 1 ? 'FINISH' : 'GATE ' + (index+1), dist);
      } else this.hud.waypoint(null, this.r.camera, '', 0);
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
    this.players.fx.dispose();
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
    if (this.t.map.trial?.difficulty) this.r.vmCamera.clearViewOffset();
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
function wrap(a: number) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
function easeInOut(t: number) { return t * t * (3 - 2 * t); }
export { WEAPON_IDS };
