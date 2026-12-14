import { Vec3, v3, clamp, dist, lenXZ } from '../math/vec3';
import { World, newTrace, MASK_SHOT } from '../physics/world';
import { MOVE } from '../movement/config';
import { BTN, MoveState, newPlayerMove, PlayerMove } from '../movement/types';
import { movePlayer, eyeHeight, HULL_MINS, hullMax } from '../movement/controller';
import { WEAPONS, WeaponId, MAX_HEALTH, REGEN_DELAY, REGEN_RATE } from '../weapons/defs';
import { WeaponState, newWeaponState, tickWeapon, Shot, shotDamage, HitZone } from '../weapons/system';
import { MapDef, SpawnDef } from '../maps/types';
import { ROYALE_COUNTDOWN, stormAt, zoneOf } from './royale';
import { BREACH_COUNTDOWN, BREACH_ROUND_PAUSE, BREACH_ROUND_TIME, BREACH_FUSE, BREACH_PLANT_TIME, BREACH_DEFUSE_TIME, BREACH_DEFUSE_RANGE, BREACH_STILL_SPEED, BREACH_ROUNDS, CoreKind, siteAt } from './breach';
import { nearbyLoot, exchangeGun, inReach, upgrades, LootChoice, rollLoot, knifeOnly, KIT_LIMIT, KIT_HEALTH, MAX_SHIELD, CHEST_SHIELD, LOOT_TIERS, LootDrop, rollTier, gunSlot, dropAt, takeSupplies, goldGuns, GOLD_KITS, GOLD_SHIELD } from './loot';
import { rayVsPlayer } from './hitbox';
import {
  MatchConfig, PlayerEntity, SimEvent, EvType, InputCmd, Snapshot, NetPlayer, RosterEntry, Phase,
} from './types';
import { BotBrain } from '../bots/brain';
import { NavGraph, buildNavGraph } from '../bots/nav';
import { Cosmetics, DEFAULT_COSMETICS, botCosmetics, sanitizeCosmetics } from '../cosmetics';
import { EMOTES, EMOTE_COOLDOWN, emoteCancelled } from '../social';

export const TICK_RATE = MOVE.tickRate;
export const DT = 1 / TICK_RATE;
/** Maximum lag compensation window in ticks (200 ms). */
export const MAX_REWIND = Math.round(0.2 * TICK_RATE);
const HIST = 32;
/** Input queue tuning (see step()). */
const CREDIT_RATE = 1.03;
const CREDIT_CAP = 12;
const JITTER_BUFFER = 2;
const MAX_PER_TICK = 4;
const MAX_QUEUE = 24;
const RESPAWN_TIME = 3;
const SPAWN_PROTECT = 1.5;
/** Duel: pause after a round is decided, then the countdown (both phases are 'warmup'). */
const ROUND_END_PAUSE = 2;
const ROUND_COUNTDOWN = 3;

const BOT_NAMES = ['Vesper', 'Kilo', 'Rune', 'Mako', 'Juno', 'Talon', 'Nyx', 'Orrin', 'Sable', 'Quill', 'Drift', 'Echo', 'Wren', 'Atlas', 'Ferro', 'Lumen',
  'Cinder', 'Hollis', 'Pike', 'Saffi', 'Brask', 'Iota', 'Marlow', 'Tamsin', 'Corvo', 'Zephyr'];

const tr = newTrace();
const tmp = v3(), tmp2 = v3(), rew = v3();

/**
 * Apply the per-command input rules shared by client prediction and the server
 * (sprint is cancelled by firing/aiming, ADS slows movement), then simulate movement + weapon.
 */
export function simulateCmd(world: World, mv: PlayerMove, ws: WeaponState, cmd: InputCmd, seed: number, infiniteAmmo: boolean, frozen: boolean, shots: Shot[]) {
  let buttons = frozen ? 0 : cmd.buttons;
  let fwd = frozen ? 0 : cmd.fwd, right = frozen ? 0 : cmd.right;
  if (buttons & (BTN.FIRE | BTN.ADS)) buttons &= ~BTN.SPRINT;
  if (ws.ads > 0.01) {
    const m = 1 + (WEAPONS[ws.slots[ws.active]].adsMoveSpeed - 1) * ws.ads;
    fwd *= m; right *= m;
  }
  const prev = mv.prevButtons;
  movePlayer(world, mv, { fwd, right, buttons, yaw: cmd.yaw, pitch: cmd.pitch }, DT, ws.active === 2 ? MOVE.knifeSpeed : 1);
  tmp.x = mv.pos.x; tmp.y = mv.pos.y + eyeHeight(mv); tmp.z = mv.pos.z;
  tickWeapon(ws, mv, buttons, prev, DT, tmp, seed, infiniteAmmo, shots);
}

/**
 * Players can't move or shoot: after the match, and during a duel's round countdown.
 * Shared by the server and client prediction so both agree tick-for-tick.
 */
export function inputFrozen(mode: string, phase: Phase, roundT: number): boolean {
  return phase === 'ended' || (mode === 'royale' && phase === 'warmup') || (mode === 'duel' && phase === 'warmup' && roundT > 0 && roundT <= ROUND_COUNTDOWN)
    || (mode === 'breach' && phase === 'warmup' && roundT > 0 && roundT <= BREACH_COUNTDOWN);
}

/**
 * Spawn facing: authored yaws sometimes point straight at a wall. If the authored direction is
 * blocked within 8 m, turn toward the most open direction (preferring the authored one and the
 * map centre). Deterministic and cached per spawn, so server and offline play agree.
 */
const facingCache = new WeakMap<SpawnDef, number>();
export function spawnYaw(world: World, s: SpawnDef): number {
  const hit = facingCache.get(s);
  if (hit !== undefined) return hit;
  const t = newTrace();
  const eye = v3(s.p[0], s.p[1] + 1.5, s.p[2]);
  const free = (yaw: number) => {
    const end = v3(eye.x - Math.sin(yaw) * 30, eye.y, eye.z - Math.cos(yaw) * 30);
    world.trace(t, eye, end, HULL_ZERO, HULL_ZERO, MASK_SHOT);
    return t.fraction * 30;
  };
  const authored = (s.yaw * Math.PI) / 180;
  let best = authored;
  if (free(authored) < 8) {
    const toCenter = Math.atan2(s.p[0], s.p[2]); // yaw that faces the origin
    let bestScore = -Infinity;
    for (let i = 0; i < 24; i++) {
      const yaw = authored + (i * Math.PI * 2) / 24;
      const score = Math.min(free(yaw), 25) + Math.cos(yaw - authored) * 4 + Math.cos(yaw - toCenter) * 3;
      if (score > bestScore) { bestScore = score; best = yaw; }
    }
  }
  facingCache.set(s, best);
  return best;
}

export interface AddPlayerOpts { isBot?: boolean; isDummy?: boolean; team?: 0 | 1; loadout?: [WeaponId, WeaponId]; cos?: Cosmetics }

// Maps never change, so every match on a map shares one navigation graph. The Battle Royale
// arenas are large enough that building it takes a noticeable fraction of a second.
const navCache = new Map<string, NavGraph>();
export function navFor(world: World, map: MapDef): NavGraph {
  let nav = navCache.get(map.id);
  if (!nav) navCache.set(map.id, nav = buildNavGraph(world, map));
  return nav;
}

export class GameSim {
  readonly world: World;
  readonly map: MapDef;
  cfg: MatchConfig;
  tick = 0;
  time = 0;
  phase: Phase = 'live';
  phaseT = 0;
  timeLeft: number;
  teamScores: [number, number] = [0, 0];
  /** Duel round state: countdown to the next round (warmup phase), and whether players still need to be respawned. */
  roundT = 0;
  private roundSpawnPending = false;
  /** Breach: the attacking team (swaps at halftime) and the Core. */
  atk: 0 | 1 = 0;
  core = { planted: false, site: -1, x: 0, y: 0, z: 0 };
  players = new Map<number, PlayerEntity>();
  /** Events raised during the most recent step(). */
  events: SimEvent[] = [];
  bots = new Map<number, BotBrain>();
  private nav: NavGraph | null = null;
  private nextId = 1;
  private shots: Shot[] = [];

  readonly opened: number[];
  readonly drops: LootDrop[] = [];
  private nextDropId = 1;
  constructor(map: MapDef, cfg: MatchConfig) {
    this.map = map;
    this.opened = Array(cfg.mode === 'royale' ? map.royale?.chests.length ?? 0 : 0).fill(0);
    this.cfg = { ...cfg };
    this.world = new World(map.brushes, map.gravityScale);
    this.timeLeft = cfg.timeLimit;
    if (cfg.mode === 'range' && map.targets) {
      for (const t of map.targets) this.addDummy(t.p, t.yaw, t.strafe, t.label);
    }
    if (cfg.mode === 'royale') this.timeLeft = this.cfg.timeLimit = zoneOf(map.royale).seconds;
    if (cfg.mode === 'royale' || cfg.mode === 'duel' || cfg.mode === 'breach') this.phase = 'warmup';
  }

  get royaleLobby() { return this.cfg.mode === 'royale' && this.phase === 'warmup' && this.roundT === 0; }

  startRoyale() {
    if (!this.royaleLobby || this.players.size < 2) return false;
    this.roundT = ROYALE_COUNTDOWN;
    return true;
  }

  private updateRoyale() {
    const survivors = [...this.players.values()].filter(p => p.alive);
    if (this.phase === 'warmup') {
      if (!this.roundT) return;
      if (survivors.length < 2) { this.roundT = 0; return; }
      this.roundT = Math.max(0, this.roundT - DT);
      if (this.roundT > 0) return;
      this.phase = 'live';
      this.events.push({ t: EvType.Phase, phase: 'live', winner: -1, winnerTeam: -1 });
    }
    if (this.phase !== 'live') return;
    this.timeLeft = Math.max(0, this.timeLeft - DT);
    const zone = stormAt(this.timeLeft, this.map.royale);
    const distance = (p: PlayerEntity) => Math.hypot(p.mv.pos.x, p.mv.pos.z);
    // Resolve simultaneous storm eliminations by health, then proximity to safety.
    survivors.sort((a,b) => a.hp - b.hp || distance(b) - distance(a) || a.kills - b.kills);
    let remaining = survivors.length;
    for (const p of survivors) {
      if (remaining <= 1) break;
      if (this.timeLeft > 0 && distance(p) <= zone.radius) continue;
      p.lastHurtT = this.time;
      p.hp -= zone.damage * DT;
      if (p.hp <= 0 || !this.timeLeft) {
        this.kill(p, p, p.ws.slots[p.ws.active], false);
        remaining--;
      }
    }
    if (remaining <= 1) this.endMatch();
  }

  get isDuel() { return this.cfg.mode === 'duel'; }
  get isBreach() { return this.cfg.mode === 'breach'; }
  get teamMode() { return this.cfg.mode === 'tdm' || this.cfg.mode === 'duel' || this.cfg.mode === 'breach'; }
  /** Breach needs at least one player on each side to run rounds. */
  breachReady() {
    let a = 0, b = 0;
    for (const p of this.players.values()) if (!p.isDummy) p.team === 0 ? a++ : b++;
    return a > 0 && b > 0;
  }

  // ---------------------------------------------------------------- breach rounds
  private updateBreach() {
    if (this.phase === 'warmup') {
      if (this.roundT <= 0) return; // waiting for both sides
      this.roundT -= DT;
      if (this.roundSpawnPending && this.roundT <= BREACH_COUNTDOWN) { this.roundSpawnPending = false; this.startBreachRound(); }
      if (this.roundT <= 0) {
        this.roundT = 0;
        this.phase = 'live';
        this.timeLeft = BREACH_ROUND_TIME;
        this.events.push({ t: EvType.Phase, phase: 'live', winner: -1, winnerTeam: -1 });
      }
      return;
    }
    if (this.phase !== 'live') return;
    this.timeLeft = Math.max(0, this.timeLeft - DT);
    this.updateObjective();
    if (this.phase !== 'live' || this.timeLeft > 0) return;
    if (this.core.planted) {
      this.coreEvent('boom', -1);
      this.endRound(this.atk);
    } else this.endRound((1 - this.atk) as 0 | 1);
  }

  /** Holding USE (standing still) arms the Core inside a site, or neutralises it next to it. */
  private updateObjective() {
    for (const p of this.players.values()) {
      if (p.isDummy || !p.alive) { p.objT = 0; continue; }
      const mv = p.mv;
      const holding = (p.lastCmd.buttons & BTN.USE) !== 0 && mv.grounded && lenXZ(mv.vel) <= BREACH_STILL_SPEED;
      const attacker = p.team === this.atk;
      let ok = false, site = -1;
      if (attacker && !this.core.planted) { site = siteAt(this.map, mv.pos.x, mv.pos.y, mv.pos.z); ok = holding && site >= 0; }
      else if (!attacker && this.core.planted) ok = holding && Math.hypot(mv.pos.x - this.core.x, mv.pos.y - this.core.y, mv.pos.z - this.core.z) <= BREACH_DEFUSE_RANGE;
      p.objT = ok ? p.objT + DT : 0;
      if (attacker && p.objT >= BREACH_PLANT_TIME) {
        this.core = { planted: true, site, x: mv.pos.x, y: mv.pos.y, z: mv.pos.z };
        this.timeLeft = BREACH_FUSE;
        p.score += 50;
        for (const q of this.players.values()) q.objT = 0;
        this.coreEvent('plant', p.id);
        this.stopEmote(p);
        return;
      }
      if (!attacker && p.objT >= BREACH_DEFUSE_TIME) {
        p.score += 50;
        for (const q of this.players.values()) q.objT = 0;
        this.coreEvent('defuse', p.id);
        this.endRound(p.team);
        return;
      }
    }
  }

  private coreEvent(kind: CoreKind, id: number) {
    const c = this.core;
    this.events.push({ t: EvType.Core, kind, id, site: c.site, x: c.x, y: c.y, z: c.z });
  }

  /** Elimination: the round ends when a side has nobody left (attackers only lose that way before arming). */
  private checkBreach() {
    if (!this.isBreach || this.phase !== 'live') return;
    let atk = 0, def = 0;
    for (const p of this.players.values()) if (!p.isDummy && p.alive) p.team === this.atk ? atk++ : def++;
    if (!def) this.endRound(this.atk);
    else if (!atk && !this.core.planted) this.endRound((1 - this.atk) as 0 | 1);
  }

  private endRound(winnerTeam: 0 | 1) {
    if (this.phase !== 'live') return;
    this.teamScores[winnerTeam]++;
    for (const p of this.players.values()) p.objT = 0;
    const limit = this.cfg.scoreLimit || BREACH_ROUNDS;
    if (this.teamScores[winnerTeam] >= limit) { this.endMatch(); return; }
    // halftime: after (limit - 1) rounds the teams trade sides
    if (this.teamScores[0] + this.teamScores[1] === Math.max(1, limit - 1)) this.atk = (1 - this.atk) as 0 | 1;
    this.phase = 'warmup';
    this.roundT = BREACH_ROUND_PAUSE + BREACH_COUNTDOWN;
    this.roundSpawnPending = true;
    this.events.push({ t: EvType.Phase, phase: 'warmup', winner: -1, winnerTeam });
  }

  /** Everyone back to their side's spawns with fresh weapons; the Core is reset. */
  private startBreachRound() {
    this.core = { planted: false, site: -1, x: 0, y: 0, z: 0 };
    for (const p of this.players.values()) if (!p.isDummy) this.spawn(p);
  }
  private duelists() { return [...this.players.values()].filter((p) => !p.isDummy); }

  get navGraph(): NavGraph {
    if (!this.nav) this.nav = navFor(this.world, this.map);
    return this.nav;
  }

  addPlayer(name: string, opts: AddPlayerOpts = {}): PlayerEntity {
    const id = this.nextId++;
    let team: 0 | 1 = opts.team ?? 0;
    if (this.teamMode && opts.team === undefined) {
      let a = 0, b = 0;
      for (const p of this.players.values()) if (!p.isDummy) p.team === 0 ? a++ : b++;
      team = a <= b ? 0 : 1;
    }
    const loadout = opts.loadout ?? ['kestrel', 'p9'];
    const p: PlayerEntity = {
      id, name, team, isBot: !!opts.isBot, isDummy: !!opts.isDummy,
      mv: newPlayerMove(), ws: newWeaponState(loadout[0], loadout[1]), loadout,
      tiers: [0,0], shield: 0, kits: 0, healReady: 0, hp: MAX_HEALTH, alive: false, respawnT: 0, lastHurtT: -99, protectT: 0,
      kills: 0, deaths: 0, score: 0, shots: 0, hits: 0, heads: 0, damage: 0, streak: 0,
      queue: [], lastCmd: { fwd: 0, right: 0, buttons: 0, yaw: 0, pitch: 0, seq: 0, viewTick: 0 },
      credits: 4, cmdsRun: 0, ack: 0, seed: (id * 2654435761) >>> 0, ping: 0,
      hist: new Float32Array(HIST * 5).fill(-1), trial: { active: false, startTick: 0, next: 0, splits: [] }, lastAttacker: -1,
      emoteReady: 0, emote: -1, emoteStart: -1, emoteFrom: 0, emoteAt: 0, objT: 0,
      cos: opts.cos ? sanitizeCosmetics(opts.cos) : opts.isBot ? botCosmetics(id + this.tick) : { ...DEFAULT_COSMETICS, fin: {} },
    };
    this.players.set(id, p);
    if (opts.isBot) this.bots.set(id, new BotBrain(id, this.cfg.botSkill));
    if (!p.isDummy) {
      this.events.push({ t: EvType.Join, id, name });
      this.spawn(p);
      // a duel starts (or restarts) as soon as the second duelist arrives
      if (this.isDuel && this.duelists().length === 2) this.restart();
      if (this.isBreach) {
        if (this.phase === 'warmup' && this.roundT === 0 && this.breachReady()) this.restart();
        // joining mid-round: sit out until the next round
        else if (this.phase === 'live') { p.alive = false; p.respawnT = 1e9; }
      }
    }
    return p;
  }

  addBot(): PlayerEntity {
    // Build (or fetch) the navigation graph now, before the match starts. Big arenas take a moment.
    void this.navGraph;
    const used = new Set([...this.players.values()].map((p) => p.name));
    const name = BOT_NAMES.find((n) => !used.has(n)) ?? `Bot ${this.nextId}`;
    const prim: WeaponId[] = ['kestrel', 'halberd', 'wisp', 'breaker', 'kestrel', 'wisp', 'longbow', 'vandal', 'talon'];
    const sec: WeaponId[] = ['p9', 'p9', 'rook', 'hornet'];
    const loadout: [WeaponId, WeaponId] = [prim[(this.nextId * 7) % prim.length], sec[(this.nextId * 5) % sec.length]];
    return this.addPlayer(name, { isBot: true, loadout });
  }

  private addDummy(p: [number, number, number], yaw: number, strafe?: { dist: number; speed: number }, label?: string) {
    const e = this.addPlayer(label ?? 'Target', { isDummy: true, team: 1 });
    e.mv.pos.x = p[0]; e.mv.pos.y = p[1]; e.mv.pos.z = p[2];
    e.mv.yaw = (yaw * Math.PI) / 180; e.mv.state = MoveState.Ground; e.mv.grounded = true;
    e.alive = true; e.hp = MAX_HEALTH;
    const a = e.mv.yaw;
    e.dummy = { ox: p[0], oz: p[2], ax: Math.cos(a), az: -Math.sin(a), dist: strafe?.dist ?? 0, speed: strafe?.speed ?? 0, t: 0 };
  }

  removePlayer(id: number) {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    this.bots.delete(id);
    this.events.push({ t: EvType.Leave, id, name: p.name });
    // duel opponent left: back to waiting
    if (this.isDuel && this.phase !== 'ended') {
      this.roundSpawnPending = false;
      this.restart();
    }
    if (this.isBreach && this.phase !== 'ended') {
      if (!this.breachReady()) { this.roundSpawnPending = false; this.restart(); }
      else this.checkBreach();
    }
  }

  /**
   * Request an emote (validated: known emote, alive, cooldown). It starts with input command `fromSeq`
   * (the client's next command), so movement still queued from before the request can't cancel it.
   * The emote then lives in every snapshot until it ends, so all players see it. Returns true when accepted.
   */
  emote(id: number, e: number, fromSeq = 0): boolean {
    const p = this.players.get(id);
    if (!p || p.isDummy || !p.alive || !Number.isInteger(e) || e < 0 || e >= EMOTES.length || this.time < p.emoteReady) return false;
    // the client enforces the full cooldown; leave room for network jitter here
    p.emoteReady = this.time + EMOTE_COOLDOWN * 0.75;
    p.emote = e;
    p.emoteStart = -1;
    p.emoteFrom = Math.max(Number.isFinite(fromSeq) ? Math.floor(fromSeq) : 0, p.ack + 1);
    p.emoteAt = this.time;
    return true;
  }

  stopEmote(p: PlayerEntity) { p.emote = -1; p.emoteStart = -1; }

  /** Emote bookkeeping for one simulated command (before and after it moved the player). */
  private emoteCmd(p: PlayerEntity, cmd: InputCmd, after: boolean) {
    if (p.emote < 0 || cmd.seq < p.emoteFrom) return;
    if (!after) { if (emoteCancelled(cmd)) this.stopEmote(p); return; }
    if (p.mv.state !== MoveState.Ground) this.stopEmote(p);
    else if (p.emoteStart < 0) p.emoteStart = this.tick;
  }

  setCosmetics(id: number, cos: unknown) {
    const p = this.players.get(id);
    if (p) p.cos = sanitizeCosmetics(cos);
  }

  setLoadout(id: number, loadout: [WeaponId, WeaponId]) {
    const p = this.players.get(id);
    if (!p) return;
    if (WEAPONS[loadout[0]]?.slot !== 'primary' || WEAPONS[loadout[1]]?.slot !== 'secondary') return;
    p.loadout = loadout;
  }

  private removeEmptyDrop(drop: LootDrop) {
    if (!drop.guns.length && !drop.kits && !drop.shield) this.drops.splice(this.drops.indexOf(drop),1);
  }

  chooseLoot(id:number, choice:LootChoice) {
    const p = this.players.get(id);
    if (!p?.alive || this.cfg.mode !== 'royale' || this.phase !== 'live' || !choice) return false;
    const drop = this.drops.find(d=>d.uid === choice.uid);
    if (!drop || !inReach(this.world,p.mv.pos,drop)) return false;
    if (choice.gun === undefined) takeSupplies(p,drop);
    else {
      const gun = drop.guns.find(g=>g.id === choice.gun && g.tier === choice.tier);
      if (!gun) return false;
      exchangeGun(p.ws,p,drop,gun);
    }
    this.removeEmptyDrop(drop);
    this.stopEmote(p);
    return true;
  }

  pushInput(id: number, cmd: InputCmd) {
    const p = this.players.get(id);
    if (!p || cmd.seq <= p.ack) return;
    if (p.queue.length && cmd.seq <= p.queue[p.queue.length - 1].seq) return; // duplicate / out of order
    // basic sanitation (server-side validation)
    if (!Number.isFinite(cmd.fwd) || !Number.isFinite(cmd.right) || !Number.isFinite(cmd.yaw) || !Number.isFinite(cmd.pitch)) return;
    cmd.fwd = clamp(cmd.fwd, -1, 1); cmd.right = clamp(cmd.right, -1, 1);
    cmd.pitch = clamp(cmd.pitch, -1.56, 1.56);
    cmd.buttons &= 0xfff;
    p.queue.push(cmd);
    // bound input latency: keep the freshest commands, drop the oldest backlog
    while (p.queue.length > MAX_QUEUE) p.queue.shift();
  }

  /**
   * Credit simulation time the host could not tick (e.g. a throttled server skipping ahead after a stall),
   * so clients' queued inputs from that period can still be processed instead of piling up forever.
   */
  grantCredits(ticks: number) {
    for (const p of this.players.values()) p.credits = Math.min(p.credits + ticks, CREDIT_CAP);
  }

  /** Advance the simulation by one fixed tick. */
  step() {
    this.events.length = 0;
    this.tick++;
    this.time += DT;
    if (this.cfg.mode === 'royale' && this.phase !== 'ended') this.updateRoyale();
    else if (this.isBreach && this.phase !== 'ended') this.updateBreach();
    else if (this.phase === 'live' && this.cfg.timeLimit > 0 && this.cfg.mode !== 'trial' && this.cfg.mode !== 'range') {
      this.timeLeft -= DT;
      if (this.timeLeft <= 0) { this.timeLeft = 0; this.endMatch(); }
    } else if (this.phase === 'ended') {
      this.phaseT -= DT;
      if (this.phaseT <= 0 && this.cfg.intermission) this.restart();
    }
    if (this.isDuel && this.phase === 'warmup' && this.roundT > 0) {
      this.roundT -= DT;
      if (this.roundSpawnPending && this.roundT <= ROUND_COUNTDOWN) {
        this.roundSpawnPending = false;
        this.spawnDuelists();
      }
      if (this.roundT <= 0) {
        this.roundT = 0;
        this.phase = 'live';
        this.events.push({ t: EvType.Phase, phase: 'live', winner: -1, winnerTeam: -1 });
      }
    }

    for (const [id, brain] of this.bots) {
      const p = this.players.get(id);
      if (p && (this.cfg.mode !== 'royale' || (this.phase === 'live' && p.alive))) this.pushInput(id, brain.think(this, p));
    }

    for (const p of this.players.values()) {
      if (p.isDummy) { this.updateDummy(p); continue; }
      // Token bucket: one command per tick plus 3% tolerance, so a client whose clock runs slightly fast
      // (or a server that stalled) drains its backlog instead of accumulating input lag. Long-term a
      // client can never simulate more than 3% faster than real time (speed-hack bound).
      p.credits = Math.min(p.credits + CREDIT_RATE, CREDIT_CAP);
      let n = 0;
      while (p.queue.length > 0 && p.credits >= 1 && (n === 0 || (p.queue.length > JITTER_BUFFER && n < MAX_PER_TICK))) {
        const cmd = p.queue.shift()!;
        p.credits--;
        p.cmdsRun++;
        n++;
        this.runCmd(p, cmd);
      }
      if (p.emote >= 0) {
        const expired = p.emoteStart >= 0 ? (this.tick - p.emoteStart) * DT >= EMOTES[p.emote].dur : this.time - p.emoteAt > 1;
        if (expired || !p.alive) this.stopEmote(p);
      }
      if (!p.alive) {
        if (this.cfg.mode === 'royale') continue;
        p.respawnT -= DT;
        // duels respawn only between rounds (or freely while waiting for an opponent)
        if (p.respawnT <= 0 && this.phase !== 'ended' && (!this.isDuel || this.duelists().length < 2) && (!this.isBreach || !this.breachReady())) this.spawn(p);
      } else {
        p.protectT = Math.max(0, p.protectT - DT);
        if (this.cfg.mode !== 'royale' && !this.isBreach && this.time - p.lastHurtT > REGEN_DELAY && p.hp < MAX_HEALTH) p.hp = Math.min(MAX_HEALTH, p.hp + REGEN_RATE * DT);
      }
    }
    // lag-compensation history
    for (const p of this.players.values()) {
      const o = (this.tick % HIST) * 5;
      p.hist[o] = this.tick; p.hist[o + 1] = p.mv.pos.x; p.hist[o + 2] = p.mv.pos.y; p.hist[o + 3] = p.mv.pos.z; p.hist[o + 4] = p.mv.crouched ? 1 : 0;
    }
  }

  private runCmd(p: PlayerEntity, cmd: InputCmd) {
    p.ack = cmd.seq;
    p.lastCmd = cmd;
    if (!p.alive) return;
    // duel countdown freezes both players in their spawn
    const frozen = inputFrozen(this.cfg.mode, this.phase, this.roundT);
    if (this.cfg.mode === 'trial' && (cmd.buttons & BTN.USE) && !(p.mv.prevButtons & BTN.USE)) {
      this.resetTrial(p);
      p.mv.prevButtons |= BTN.USE;
      return;
    }
    if (!frozen && this.cfg.mode === 'royale' && this.map.royale) {
      const pressed = cmd.buttons & ~p.mv.prevButtons;
      if (pressed & BTN.USE) {
        const {chest,drop} = nearbyLoot(this.world,p.mv.pos,this.map.royale.chests,this.opened,this.drops,p.ws,p,p.isBot);
        let source = drop;
        if (chest >= 0) {
          this.opened[chest] = p.id;
          const {x,y,z,gold} = this.map.royale.chests[chest], spot = {x,y,z};
          if (gold) {
            source = {uid:this.nextDropId++,owner:0,pos:spot,guns:goldGuns(p.ws), kits:GOLD_KITS, shield:GOLD_SHIELD};
          } else {
            const id = rollLoot(p.ws);
            source = {uid:this.nextDropId++,owner:0,pos:spot,
              guns:[{id,tier:rollTier(),ammo:WEAPONS[id].mag}], kits:1, shield:CHEST_SHIELD};
          }
          this.drops.push(source);
        }
        if (source) {
          takeSupplies(p,source);
          if (p.isBot) {
            for (const gun of source.guns) {
              if (upgrades(p.ws,p.tiers,gun)) exchangeGun(p.ws,p,source,gun);
            }
          }
          this.removeEmptyDrop(source);
          this.stopEmote(p);
        }
      }
      if ((pressed & BTN.HEAL) && p.kits && p.hp < MAX_HEALTH && this.time >= p.healReady) {
        p.kits--;
        p.hp = Math.min(MAX_HEALTH, p.hp + KIT_HEALTH);
        p.healReady = this.time + 4;
        this.stopEmote(p);
      }
    }
    this.shots.length = 0;
    this.emoteCmd(p, cmd, false);
    simulateCmd(this.world, p.mv, p.ws, cmd, p.seed, !!this.cfg.infiniteAmmo || this.cfg.mode === 'range', frozen, this.shots);
    this.emoteCmd(p, cmd, true);
    for (const s of this.shots) this.resolveShot(p, s, cmd.viewTick);
    if (this.shots.length) p.protectT = 0;
    if (p.mv.fallDmg > 0) this.fallDamage(p, p.mv.fallDmg);
    if (p.alive && p.mv.pos.y < this.map.killY) {
      if (this.cfg.mode === 'trial') this.resetTrial(p);
      else this.kill(p, p, p.ws.slots[p.ws.active], false);
    }
    if (this.cfg.mode === 'trial') this.updateTrial(p);
  }

  /** Lag-compensated position of `q` at fractional tick. */
  private posAt(q: PlayerEntity, tickF: number, out: Vec3): boolean {
    const t0 = Math.floor(tickF), f = tickF - t0;
    const a = (t0 % HIST) * 5, b = ((t0 + 1) % HIST) * 5;
    if (q.hist[a] !== t0) { out.x = q.mv.pos.x; out.y = q.mv.pos.y; out.z = q.mv.pos.z; return q.mv.crouched; }
    if (q.hist[b] !== t0 + 1 || f === 0) { out.x = q.hist[a + 1]; out.y = q.hist[a + 2]; out.z = q.hist[a + 3]; return q.hist[a + 4] > 0; }
    out.x = q.hist[a + 1] + (q.hist[b + 1] - q.hist[a + 1]) * f;
    out.y = q.hist[a + 2] + (q.hist[b + 2] - q.hist[a + 2]) * f;
    out.z = q.hist[a + 3] + (q.hist[b + 3] - q.hist[a + 3]) * f;
    return (f < 0.5 ? q.hist[a + 4] : q.hist[b + 4]) > 0;
  }

  private resolveShot(p: PlayerEntity, shot: Shot, viewTick: number) {
    const d = WEAPONS[shot.weapon];
    const rewindTick = clamp(viewTick || this.tick, this.tick - MAX_REWIND, this.tick);
    const ends: number[] = [];
    const dmgBy = new Map<PlayerEntity, { dmg: number; zone: HitZone; pt: Vec3 }>();
    p.shots++;
    for (const dir of shot.dirs) {
      tmp.x = shot.origin.x + dir.x * d.range; tmp.y = shot.origin.y + dir.y * d.range; tmp.z = shot.origin.z + dir.z * d.range;
      this.world.trace(tr, shot.origin, tmp, HULL_ZERO, HULL_ZERO, MASK_SHOT);
      let best = tr.fraction * d.range;
      let victim: PlayerEntity | null = null;
      let zone = HitZone.None;
      for (const q of this.players.values()) {
        if (q === p || !q.alive) continue;
        if (this.teamMode && q.team === p.team && !q.isDummy) continue;
        // humans see the world slightly in the past (interpolation), so rewind victims for them; bots see the present
        const crouched = p.isBot ? (rew.x = q.mv.pos.x, rew.y = q.mv.pos.y, rew.z = q.mv.pos.z, q.mv.crouched) : this.posAt(q, rewindTick, rew);
        // cheap reject: distance from ray to player center
        tmp2.x = rew.x - shot.origin.x; tmp2.y = rew.y + 0.9 - shot.origin.y; tmp2.z = rew.z - shot.origin.z;
        const along = tmp2.x * dir.x + tmp2.y * dir.y + tmp2.z * dir.z;
        if (along < -1 || along > best + 1) continue;
        const px = tmp2.x - dir.x * along, py = tmp2.y - dir.y * along, pz = tmp2.z - dir.z * along;
        if (px * px + py * py + pz * pz > 2.5) continue;
        const h = rayVsPlayer(shot.origin, dir, best, rew, crouched);
        if (h && h.t < best) { best = h.t; victim = q; zone = h.zone; }
      }
      ends.push(shot.origin.x + dir.x * best, shot.origin.y + dir.y * best, shot.origin.z + dir.z * best);
      if (victim) {
        if (d.slot === 'melee') zone = HitZone.Body;
        const dmg = shotDamage(d, best, zone);
        const e = dmgBy.get(victim);
        const pt = { x: shot.origin.x + dir.x * best, y: shot.origin.y + dir.y * best, z: shot.origin.z + dir.z * best };
        if (e) { e.dmg += dmg; if (zone === HitZone.Head) e.zone = HitZone.Head; }
        else dmgBy.set(victim, { dmg, zone, pt });
        if (d.slot === 'melee') break;
      }
    }
    this.events.push({ t: EvType.Shot, id: p.id, weapon: shot.weapon, ox: shot.origin.x, oy: shot.origin.y, oz: shot.origin.z, ends, seed: shot.seed });
    if (dmgBy.size) p.hits++;
    for (const [q, h] of dmgBy) this.damage(q, p, h.dmg, h.zone, shot.weapon, h.pt);
  }

  damage(q: PlayerEntity, attacker: PlayerEntity, dmg: number, zone: HitZone, weapon: WeaponId, pt: Vec3) {
    if (!q.alive || q.protectT > 0 || this.phase === 'ended') return;
    if (this.isDuel && this.phase !== 'live' && this.duelists().length === 2) return;
    if (this.isBreach && this.phase !== 'live' && this.breachReady()) return;
    if (this.cfg.mode === 'royale' && weapon !== 'knife') {
      const slot = gunSlot(weapon);
      if (attacker.ws.slots[slot] === weapon) dmg *= 1 + LOOT_TIERS[attacker.tiers[slot]].bonus / 100;
    }
    dmg = Math.round(dmg);
    const absorbed = Math.min(q.shield, dmg);
    q.shield -= absorbed;
    q.hp -= dmg - absorbed;
    q.lastHurtT = this.time;
    q.lastAttacker = attacker.id;
    attacker.damage += dmg;
    if (zone === HitZone.Head) attacker.heads++;
    const killed = q.hp <= 0;
    this.events.push({ t: EvType.Hit, attacker: attacker.id, victim: q.id, dmg, zone, killed, x: pt.x, y: pt.y, z: pt.z });
    if (killed) this.kill(q, attacker, weapon, zone === HitZone.Head);
  }

  /** Landing damage (already reduced by a roll). Reported as a self-inflicted hit. */
  private fallDamage(p: PlayerEntity, dmg: number) {
    if (!p.alive || p.protectT > 0 || this.phase === 'ended' || this.cfg.mode === 'trial') return;
    if (this.isDuel && this.phase !== 'live' && this.duelists().length === 2) return;
    if (this.isBreach && this.phase !== 'live' && this.breachReady()) return;
    const absorbed = Math.min(p.shield, dmg);
    p.shield -= absorbed;
    p.hp -= dmg - absorbed;
    p.lastHurtT = this.time;
    const killed = p.hp <= 0;
    this.events.push({ t: EvType.Hit, attacker: p.id, victim: p.id, dmg, zone: HitZone.Legs, killed, x: p.mv.pos.x, y: p.mv.pos.y, z: p.mv.pos.z });
    if (killed) this.kill(p, p, p.ws.slots[p.ws.active], false);
  }

  kill(victim: PlayerEntity, killer: PlayerEntity, weapon: WeaponId, head: boolean) {
    if (!victim.alive) return;
    victim.alive = false;
    victim.hp = 0;
    this.stopEmote(victim);
    victim.respawnT = victim.isDummy ? 1.0 : RESPAWN_TIME;
    victim.streak = 0;
    this.events.push({ t: EvType.Kill, killer: killer.id, victim: victim.id, weapon, head });
    if (victim.isDummy) return;
    victim.deaths++;
    if (this.cfg.mode === 'royale') {
      const drop = dropAt(this.world, this.nextDropId++, victim.id, victim.mv.pos, victim.ws, victim);
      if (drop) this.drops.push(drop);
      victim.respawnT = 0;
      victim.placement = 1 + [...this.players.values()].filter(p => p.alive).length;
    }
    if (killer !== victim) {
      killer.kills++;
      killer.streak++;
      this.bots.get(killer.id)?.onKill(this);
      killer.score += 100 + (head ? 25 : 0);
      if (this.cfg.mode === 'tdm') this.teamScores[killer.team]++;
    } else {
      if (this.cfg.mode !== 'royale') killer.score = Math.max(0, killer.score - 50);
    }
    if (victim.placement === 2 && this.phase === 'live') this.endMatch();
    if (this.phase === 'live' && this.cfg.scoreLimit > 0) {
      if (this.cfg.mode === 'ffa' && killer.kills >= this.cfg.scoreLimit) this.endMatch();
      if (this.cfg.mode === 'tdm' && this.teamScores[killer.team] >= this.cfg.scoreLimit) this.endMatch();
    }
    if (this.isDuel) {
      victim.respawnT = 1e9;
      if (this.phase === 'live' && this.duelists().length === 2) {
        // the survivor takes the round (a fall/suicide hands it to the opponent)
        const winnerTeam = killer !== victim ? killer.team : (1 - victim.team) as 0 | 1;
        this.teamScores[winnerTeam]++;
        if (this.cfg.scoreLimit > 0 && this.teamScores[winnerTeam] >= this.cfg.scoreLimit) this.endMatch();
        else {
          this.phase = 'warmup';
          this.roundT = ROUND_END_PAUSE + ROUND_COUNTDOWN;
          this.roundSpawnPending = true;
          this.events.push({ t: EvType.Phase, phase: 'warmup', winner: killer !== victim ? killer.id : -1, winnerTeam });
        }
      } else victim.respawnT = RESPAWN_TIME;
    }
    if (this.isBreach && this.breachReady()) {
      // one life per round
      victim.respawnT = 1e9;
      this.checkBreach();
    }
  }

  /** Duel: both players back to opposite spawns, full health, fresh weapons. */
  private spawnDuelists() {
    for (const p of this.duelists()) this.spawn(p);
  }

  private startRoundCountdown() {
    this.phase = 'warmup';
    this.roundT = ROUND_COUNTDOWN;
    this.roundSpawnPending = false;
    this.spawnDuelists();
    this.events.push({ t: EvType.Phase, phase: 'warmup', winner: -1, winnerTeam: -1 });
  }

  private endMatch() {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    this.phaseT = this.cfg.intermission ?? 0;
    const winnerTeam = this.teamMode ? (this.teamScores[0] === this.teamScores[1] ? -1 : this.teamScores[0] > this.teamScores[1] ? 0 : 1) : -1;
    if (this.cfg.mode === 'royale') {
      const survivor = [...this.players.values()].find(p => p.alive);
      if (survivor) survivor.placement = 1;
    }
    const winner = this.isDuel ? (this.duelists().find((p) => p.team === winnerTeam)?.id ?? -1) : this.roster()[0]?.id ?? -1;
    this.roundT = 0;
    this.events.push({ t: EvType.Phase, phase: 'ended', winner, winnerTeam });
  }

  restart() {
    this.opened.fill(0);
    this.drops.length = 0;
    this.phase = this.cfg.mode === 'royale' ? 'warmup' : 'live';
    this.roundT = 0;
    this.timeLeft = this.cfg.timeLimit;
    this.teamScores = [0, 0];
    for (const p of this.players.values()) {
      if (p.isDummy) continue;
      p.placement = undefined;
      p.kills = p.deaths = p.score = p.shots = p.hits = p.heads = p.damage = p.streak = 0;
      if (!this.isDuel && !this.isBreach) this.spawn(p);
    }
    if (this.isBreach) {
      this.atk = 0;
      this.core = { planted: false, site: -1, x: 0, y: 0, z: 0 };
      this.phase = 'warmup';
      if (this.breachReady()) {
        this.roundT = BREACH_COUNTDOWN;
        this.roundSpawnPending = false;
        this.startBreachRound();
      } else {
        this.roundT = 0;
        for (const p of this.players.values()) if (!p.isDummy) this.spawn(p);
      }
      this.events.push({ t: EvType.Phase, phase: 'warmup', winner: -1, winnerTeam: -1 });
      return;
    }
    if (this.isDuel) {
      if (this.duelists().length === 2) {
        // opposite teams for the two duelists
        const [a, b] = this.duelists();
        a.team = 0; b.team = 1;
        this.startRoundCountdown();
      } else {
        this.phase = 'warmup';
        this.roundT = 0;
        for (const p of this.duelists()) this.spawn(p);
        this.events.push({ t: EvType.Phase, phase: 'warmup', winner: -1, winnerTeam: -1 });
      }
      return;
    }
    this.events.push({ t: EvType.Phase, phase: this.phase, winner: -1, winnerTeam: -1 });
  }

  private pickSpawn(p: PlayerEntity): SpawnDef {
    if (this.cfg.mode === 'trial' && this.map.trial) return this.map.trial.start;
    let spawns = this.map.spawns;
    if (this.cfg.mode === 'duel' && this.map.duelSpawns) return this.map.duelSpawns[p.team] ?? spawns[0];
    if (this.isBreach && this.map.breach) {
      // one spot per teammate on the side's line, in join order
      const side = p.team === this.atk ? this.map.breach.attack : this.map.breach.defend;
      const mates = [...this.players.values()].filter((q) => !q.isDummy && q.team === p.team);
      return side[Math.max(0, mates.indexOf(p)) % side.length];
    }
    if (this.teamMode) {
      const teamSpawns = spawns.filter((s) => s.team === p.team);
      if (teamSpawns.length) spawns = teamSpawns;
    }
    let best = spawns[0], bestScore = -Infinity;
    for (const s of spawns) {
      let minD = 80;
      for (const q of this.players.values()) {
        if (q === p || !q.alive || q.isDummy) continue;
        if (this.teamMode && q.team === p.team) continue;
        tmp.x = s.p[0]; tmp.y = s.p[1]; tmp.z = s.p[2];
        minD = Math.min(minD, dist(tmp, q.mv.pos));
      }
      const score = minD + Math.random() * 12;
      if (score > bestScore) { bestScore = score; best = s; }
    }
    return best;
  }

  spawn(p: PlayerEntity) {
    const s = this.pickSpawn(p);
    const mv = p.mv;
    const keepPrev = mv.prevButtons;
    Object.assign(mv, newPlayerMove());
    mv.prevButtons = keepPrev;
    mv.pos.x = s.p[0]; mv.pos.y = s.p[1] + 0.05; mv.pos.z = s.p[2];
    mv.yaw = this.cfg.mode === 'trial' || this.cfg.mode === 'royale' || this.cfg.mode === 'duel' || this.isBreach ? (s.yaw * Math.PI) / 180 : spawnYaw(this.world, s);
    // nudge out of solids / other players
    if (this.world.testBox(mv.pos, HULL_MINS, hullMax(mv))) mv.pos.y += 0.5;
    p.tiers = [0,0];
    p.shield = p.kits = p.healReady = 0;
    p.ws = this.cfg.mode === 'royale' ? knifeOnly() : newWeaponState(p.loadout[0], p.loadout[1]);
    p.hp = MAX_HEALTH;
    p.alive = true;
    p.protectT = this.cfg.mode === 'ffa' || this.cfg.mode === 'tdm' ? SPAWN_PROTECT : 0;
    p.lastHurtT = -99;
    p.objT = 0;
    this.stopEmote(p);
    p.trial = { active: false, startTick: 0, next: 0, splits: [] };
    this.bots.get(p.id)?.reset();
    this.events.push({ t: EvType.Spawn, id: p.id });
  }

  private resetTrial(p: PlayerEntity) {
    this.spawn(p);
    this.events.push({ t: EvType.Trial, id: p.id, kind: 'reset', index: 0, time: 0 });
  }

  private updateTrial(p: PlayerEntity) {
    const trial = this.map.trial;
    if (!trial) return;
    const run = p.trial;
    const mv = p.mv;
    if (!run.active && run.next === 0) {
      const moved = Math.hypot(mv.pos.x - trial.start.p[0], mv.pos.z - trial.start.p[2]) > 0.3 || mv.vel.y > 1;
      if (moved) { run.active = true; run.startTick = this.tick; this.events.push({ t: EvType.Trial, id: p.id, kind: 'start', index: 0, time: 0 }); }
    }
    if (!run.active) return;
    const cp = trial.checkpoints[run.next];
    if (!cp) return;
    const h = hullMax(mv);
    const inside = mv.pos.x + h.x > cp.p[0] - cp.s[0] / 2 && mv.pos.x - h.x < cp.p[0] + cp.s[0] / 2 &&
      mv.pos.z + h.z > cp.p[2] - cp.s[2] / 2 && mv.pos.z - h.z < cp.p[2] + cp.s[2] / 2 &&
      mv.pos.y + h.y > cp.p[1] && mv.pos.y < cp.p[1] + cp.s[1];
    if (!inside) return;
    const time = (this.tick - run.startTick) * DT;
    run.splits.push(time);
    run.next++;
    if (run.next >= trial.checkpoints.length) {
      run.active = false;
      this.events.push({ t: EvType.Trial, id: p.id, kind: 'finish', index: run.next - 1, time });
    } else this.events.push({ t: EvType.Trial, id: p.id, kind: 'cp', index: run.next - 1, time });
  }

  private updateDummy(p: PlayerEntity) {
    const d = p.dummy!;
    if (!p.alive) {
      p.respawnT -= DT;
      if (p.respawnT <= 0) { p.alive = true; p.hp = MAX_HEALTH; }
      return;
    }
    if (this.time - p.lastHurtT > 1.2) p.hp = MAX_HEALTH;
    if (d.dist > 0) {
      d.t += DT;
      const ph = (d.t * d.speed) / d.dist;
      const off = Math.sin(ph * Math.PI) * d.dist * 0.5;
      const nx = d.ox + d.ax * off, nz = d.oz + d.az * off;
      p.mv.vel.x = (nx - p.mv.pos.x) / DT; p.mv.vel.z = (nz - p.mv.pos.z) / DT;
      p.mv.pos.x = nx; p.mv.pos.z = nz;
    }
  }

  netPlayer(p: PlayerEntity): NetPlayer {
    const mv = p.mv;
    const firing = p.ws.sinceShot < 0.15;
    return {
      id: p.id, x: mv.pos.x, y: mv.pos.y, z: mv.pos.z, vx: mv.vel.x, vy: mv.vel.y, vz: mv.vel.z, yaw: mv.yaw, pitch: mv.pitch,
      state: mv.state, weapon: WEAPON_INDEX[p.ws.slots[p.ws.active]], ads: p.ws.ads, hp: Math.max(0, Math.round(p.hp)), team: p.team,
      flags: (p.alive ? 1 : 0) | (mv.crouched ? 2 : 0) | (firing ? 4 : 0) | (p.protectT > 0 ? 8 : 0) | (mv.sprinting ? 16 : 0) | (p.isDummy ? 32 : 0),
      emote: p.emoteStart >= 0 ? p.emote : -1, emoteStart: p.emoteStart,
    };
  }

  snapshotFor(id: number, events: SimEvent[]): Snapshot {
    const me = this.players.get(id);
    const players: NetPlayer[] = [];
    for (const p of this.players.values()) players.push(this.netPlayer(p));
    return {
      tick: this.tick, phase: this.phase, timeLeft: this.timeLeft, roundT: this.roundT, teamScores: [this.teamScores[0], this.teamScores[1]], players,
      loot: this.opened.length ? {
        opened: this.opened.slice(), drops: this.drops.map(d => ({...d})),
        tiers: me ? [...me.tiers] : [0,0], shield: me?.shield ?? 0,
        kits: me?.kits ?? 0, cooldown: Math.max(0,(me?.healReady ?? 0)-this.time),
      } : undefined,
      breach: this.isBreach ? {
        atk: this.atk, planted: this.core.planted, site: this.core.site, x: this.core.x, y: this.core.y, z: this.core.z,
        prog: me ? Math.min(1, me.objT / (me.team === this.atk ? BREACH_PLANT_TIME : BREACH_DEFUSE_TIME)) : 0,
      } : undefined,
      you: me ? { id: me.id, ack: me.ack, mv: me.mv, ws: me.ws, hp: me.hp, alive: me.alive, respawnT: me.respawnT } : undefined,
      events,
    };
  }

  roster(): RosterEntry[] {
    const out: RosterEntry[] = [];
    for (const p of this.players.values()) {
      if (p.isDummy) continue;
      const fin: Partial<Record<WeaponId, string>> = {};
      for (const w of this.cfg.mode === 'royale' ? p.ws.slots : p.loadout) if (p.cos.fin[w]) fin[w] = p.cos.fin[w];
      // The permanent third slot isn't part of the selected two-weapon loadout.
      if (p.cos.fin.knife) fin.knife = p.cos.fin.knife;
      out.push({ id: p.id, name: p.name, team: p.team, kills: p.kills, deaths: p.deaths, score: p.score, ping: p.ping, bot: p.isBot, placement: p.placement, skin: p.cos.skin, blade: p.cos.blade, fin });
    }
    if (this.cfg.mode === 'royale') return out.sort((a,b) => (a.placement ?? 0) - (b.placement ?? 0) || a.id-b.id);
    return out.sort((a, b) => this.cfg.mode === 'ffa' ? b.kills - a.kills || b.score - a.score : b.score - a.score || b.kills - a.kills);
  }
}

const HULL_ZERO = v3();
import { WEAPON_IDS } from '../weapons/defs';
const WEAPON_INDEX = Object.fromEntries(WEAPON_IDS.map((w, i) => [w, i])) as Record<WeaponId, number>;
