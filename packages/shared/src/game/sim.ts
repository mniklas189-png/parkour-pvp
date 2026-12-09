import { Vec3, v3, clamp, dist } from '../math/vec3';
import { World, newTrace, MASK_SHOT } from '../physics/world';
import { MOVE } from '../movement/config';
import { BTN, MoveState, newPlayerMove, PlayerMove } from '../movement/types';
import { movePlayer, eyeHeight, HULL_MINS, hullMax } from '../movement/controller';
import { WEAPONS, WeaponId, MAX_HEALTH, REGEN_DELAY, REGEN_RATE } from '../weapons/defs';
import { WeaponState, newWeaponState, tickWeapon, Shot, shotDamage, HitZone } from '../weapons/system';
import { MapDef, SpawnDef } from '../maps/types';
import { rayVsPlayer } from './hitbox';
import {
  MatchConfig, PlayerEntity, SimEvent, EvType, InputCmd, Snapshot, NetPlayer, RosterEntry, Phase,
} from './types';
import { BotBrain } from '../bots/brain';
import { NavGraph, buildNavGraph } from '../bots/nav';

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

const BOT_NAMES = ['Vesper', 'Kilo', 'Rune', 'Mako', 'Juno', 'Talon', 'Nyx', 'Orrin', 'Sable', 'Quill', 'Drift', 'Echo', 'Wren', 'Atlas', 'Ferro', 'Lumen'];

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
  movePlayer(world, mv, { fwd, right, buttons, yaw: cmd.yaw, pitch: cmd.pitch }, DT);
  tmp.x = mv.pos.x; tmp.y = mv.pos.y + eyeHeight(mv); tmp.z = mv.pos.z;
  tickWeapon(ws, mv, buttons, prev, DT, tmp, seed, infiniteAmmo, shots);
}

export interface AddPlayerOpts { isBot?: boolean; isDummy?: boolean; team?: 0 | 1; loadout?: [WeaponId, WeaponId] }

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
  players = new Map<number, PlayerEntity>();
  /** Events raised during the most recent step(). */
  events: SimEvent[] = [];
  bots = new Map<number, BotBrain>();
  private nav: NavGraph | null = null;
  private nextId = 1;
  private shots: Shot[] = [];

  constructor(map: MapDef, cfg: MatchConfig) {
    this.map = map;
    this.cfg = { ...cfg };
    this.world = new World(map.brushes);
    this.timeLeft = cfg.timeLimit;
    if (cfg.mode === 'range' && map.targets) {
      for (const t of map.targets) this.addDummy(t.p, t.yaw, t.strafe, t.label);
    }
  }

  get navGraph(): NavGraph {
    if (!this.nav) this.nav = buildNavGraph(this.world, this.map);
    return this.nav;
  }

  addPlayer(name: string, opts: AddPlayerOpts = {}): PlayerEntity {
    const id = this.nextId++;
    let team: 0 | 1 = opts.team ?? 0;
    if (this.cfg.mode === 'tdm' && opts.team === undefined) {
      let a = 0, b = 0;
      for (const p of this.players.values()) if (!p.isDummy) p.team === 0 ? a++ : b++;
      team = a <= b ? 0 : 1;
    }
    const loadout = opts.loadout ?? ['kestrel', 'p9'];
    const p: PlayerEntity = {
      id, name, team, isBot: !!opts.isBot, isDummy: !!opts.isDummy,
      mv: newPlayerMove(), ws: newWeaponState(loadout[0], loadout[1]), loadout,
      hp: MAX_HEALTH, alive: false, respawnT: 0, lastHurtT: -99, protectT: 0,
      kills: 0, deaths: 0, score: 0, shots: 0, hits: 0, heads: 0, damage: 0, streak: 0,
      queue: [], lastCmd: { fwd: 0, right: 0, buttons: 0, yaw: 0, pitch: 0, seq: 0, viewTick: 0 },
      credits: 4, cmdsRun: 0, ack: 0, seed: (id * 2654435761) >>> 0, ping: 0,
      hist: new Float32Array(HIST * 5).fill(-1), trial: { active: false, startTick: 0, next: 0, splits: [] }, lastAttacker: -1,
    };
    this.players.set(id, p);
    if (opts.isBot) this.bots.set(id, new BotBrain(id, this.cfg.botSkill));
    if (!p.isDummy) { this.events.push({ t: EvType.Join, id, name }); this.spawn(p); }
    return p;
  }

  addBot(): PlayerEntity {
    const used = new Set([...this.players.values()].map((p) => p.name));
    const name = BOT_NAMES.find((n) => !used.has(n)) ?? `Bot ${this.nextId}`;
    const prim: WeaponId[] = ['kestrel', 'halberd', 'wisp', 'breaker', 'kestrel', 'wisp', 'longbow'];
    const loadout: [WeaponId, WeaponId] = [prim[(this.nextId * 7) % prim.length], this.nextId % 3 === 0 ? 'rook' : 'p9'];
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
  }

  setLoadout(id: number, loadout: [WeaponId, WeaponId]) {
    const p = this.players.get(id);
    if (!p) return;
    if (WEAPONS[loadout[0]]?.slot !== 'primary' || WEAPONS[loadout[1]]?.slot !== 'secondary') return;
    p.loadout = loadout;
  }

  pushInput(id: number, cmd: InputCmd) {
    const p = this.players.get(id);
    if (!p || cmd.seq <= p.ack) return;
    if (p.queue.length && cmd.seq <= p.queue[p.queue.length - 1].seq) return; // duplicate / out of order
    // basic sanitation (server-side validation)
    if (!Number.isFinite(cmd.fwd) || !Number.isFinite(cmd.right) || !Number.isFinite(cmd.yaw) || !Number.isFinite(cmd.pitch)) return;
    cmd.fwd = clamp(cmd.fwd, -1, 1); cmd.right = clamp(cmd.right, -1, 1);
    cmd.pitch = clamp(cmd.pitch, -1.56, 1.56);
    cmd.buttons &= 0x7ff;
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
    if (this.phase === 'live' && this.cfg.timeLimit > 0 && this.cfg.mode !== 'trial' && this.cfg.mode !== 'range') {
      this.timeLeft -= DT;
      if (this.timeLeft <= 0) { this.timeLeft = 0; this.endMatch(); }
    } else if (this.phase === 'ended') {
      this.phaseT -= DT;
      if (this.phaseT <= 0 && this.cfg.intermission) this.restart();
    }

    for (const [id, brain] of this.bots) {
      const p = this.players.get(id);
      if (p) this.pushInput(id, brain.think(this, p));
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
      if (!p.alive) {
        p.respawnT -= DT;
        if (p.respawnT <= 0 && this.phase !== 'ended') this.spawn(p);
      } else {
        p.protectT = Math.max(0, p.protectT - DT);
        if (this.time - p.lastHurtT > REGEN_DELAY && p.hp < MAX_HEALTH) p.hp = Math.min(MAX_HEALTH, p.hp + REGEN_RATE * DT);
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
    const frozen = this.phase === 'ended';
    if (this.cfg.mode === 'trial' && (cmd.buttons & BTN.USE) && !(p.mv.prevButtons & BTN.USE)) {
      this.resetTrial(p);
      return;
    }
    this.shots.length = 0;
    simulateCmd(this.world, p.mv, p.ws, cmd, p.seed, !!this.cfg.infiniteAmmo || this.cfg.mode === 'range', frozen, this.shots);
    for (const s of this.shots) this.resolveShot(p, s, cmd.viewTick);
    if (this.shots.length) p.protectT = 0;
    if (p.mv.pos.y < this.map.killY) {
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
        if (this.cfg.mode === 'tdm' && q.team === p.team && !q.isDummy) continue;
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
        const dmg = shotDamage(d, best, zone);
        const e = dmgBy.get(victim);
        const pt = { x: shot.origin.x + dir.x * best, y: shot.origin.y + dir.y * best, z: shot.origin.z + dir.z * best };
        if (e) { e.dmg += dmg; if (zone === HitZone.Head) e.zone = HitZone.Head; }
        else dmgBy.set(victim, { dmg, zone, pt });
      }
    }
    this.events.push({ t: EvType.Shot, id: p.id, weapon: shot.weapon, ox: shot.origin.x, oy: shot.origin.y, oz: shot.origin.z, ends, seed: shot.seed });
    if (dmgBy.size) p.hits++;
    for (const [q, h] of dmgBy) this.damage(q, p, h.dmg, h.zone, shot.weapon, h.pt);
  }

  damage(q: PlayerEntity, attacker: PlayerEntity, dmg: number, zone: HitZone, weapon: WeaponId, pt: Vec3) {
    if (!q.alive || q.protectT > 0 || this.phase === 'ended') return;
    dmg = Math.round(dmg);
    q.hp -= dmg;
    q.lastHurtT = this.time;
    q.lastAttacker = attacker.id;
    attacker.damage += dmg;
    if (zone === HitZone.Head) attacker.heads++;
    const killed = q.hp <= 0;
    this.events.push({ t: EvType.Hit, attacker: attacker.id, victim: q.id, dmg, zone, killed, x: pt.x, y: pt.y, z: pt.z });
    if (killed) this.kill(q, attacker, weapon, zone === HitZone.Head);
  }

  kill(victim: PlayerEntity, killer: PlayerEntity, weapon: WeaponId, head: boolean) {
    victim.alive = false;
    victim.hp = 0;
    victim.respawnT = victim.isDummy ? 1.0 : RESPAWN_TIME;
    victim.streak = 0;
    this.events.push({ t: EvType.Kill, killer: killer.id, victim: victim.id, weapon, head });
    if (victim.isDummy) return;
    victim.deaths++;
    if (killer !== victim) {
      killer.kills++;
      killer.streak++;
      killer.score += 100 + (head ? 25 : 0);
      if (this.cfg.mode === 'tdm') this.teamScores[killer.team]++;
    } else {
      killer.score = Math.max(0, killer.score - 50);
    }
    if (this.phase === 'live' && this.cfg.scoreLimit > 0) {
      if (this.cfg.mode === 'ffa' && killer.kills >= this.cfg.scoreLimit) this.endMatch();
      if (this.cfg.mode === 'tdm' && this.teamScores[killer.team] >= this.cfg.scoreLimit) this.endMatch();
    }
  }

  private endMatch() {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    this.phaseT = this.cfg.intermission ?? 0;
    const winner = this.roster()[0]?.id ?? -1;
    const winnerTeam = this.cfg.mode === 'tdm' ? (this.teamScores[0] === this.teamScores[1] ? -1 : this.teamScores[0] > this.teamScores[1] ? 0 : 1) : -1;
    this.events.push({ t: EvType.Phase, phase: 'ended', winner, winnerTeam });
  }

  restart() {
    this.phase = 'live';
    this.timeLeft = this.cfg.timeLimit;
    this.teamScores = [0, 0];
    for (const p of this.players.values()) {
      if (p.isDummy) continue;
      p.kills = p.deaths = p.score = p.shots = p.hits = p.heads = p.damage = p.streak = 0;
      this.spawn(p);
    }
    this.events.push({ t: EvType.Phase, phase: 'live', winner: -1, winnerTeam: -1 });
  }

  private pickSpawn(p: PlayerEntity): SpawnDef {
    if (this.cfg.mode === 'trial' && this.map.trial) return this.map.trial.start;
    let spawns = this.map.spawns;
    if (this.cfg.mode === 'tdm') {
      const teamSpawns = spawns.filter((s) => s.team === p.team);
      if (teamSpawns.length) spawns = teamSpawns;
    }
    let best = spawns[0], bestScore = -Infinity;
    for (const s of spawns) {
      let minD = 80;
      for (const q of this.players.values()) {
        if (q === p || !q.alive || q.isDummy) continue;
        if (this.cfg.mode === 'tdm' && q.team === p.team) continue;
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
    mv.yaw = (s.yaw * Math.PI) / 180;
    // nudge out of solids / other players
    if (this.world.testBox(mv.pos, HULL_MINS, hullMax(mv))) mv.pos.y += 0.5;
    p.ws = newWeaponState(p.loadout[0], p.loadout[1]);
    p.hp = MAX_HEALTH;
    p.alive = true;
    p.protectT = this.cfg.mode === 'ffa' || this.cfg.mode === 'tdm' ? SPAWN_PROTECT : 0;
    p.lastHurtT = -99;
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
    };
  }

  snapshotFor(id: number, events: SimEvent[]): Snapshot {
    const me = this.players.get(id);
    const players: NetPlayer[] = [];
    for (const p of this.players.values()) players.push(this.netPlayer(p));
    return {
      tick: this.tick, phase: this.phase, timeLeft: this.timeLeft, teamScores: [this.teamScores[0], this.teamScores[1]], players,
      you: me ? { id: me.id, ack: me.ack, mv: me.mv, ws: me.ws, hp: me.hp, alive: me.alive, respawnT: me.respawnT } : undefined,
      events,
    };
  }

  roster(): RosterEntry[] {
    const out: RosterEntry[] = [];
    for (const p of this.players.values()) {
      if (p.isDummy) continue;
      out.push({ id: p.id, name: p.name, team: p.team, kills: p.kills, deaths: p.deaths, score: p.score, ping: p.ping, bot: p.isBot });
    }
    return out.sort((a, b) => this.cfg.mode === 'ffa' ? b.kills - a.kills || b.score - a.score : b.score - a.score || b.kills - a.kills);
  }
}

const HULL_ZERO = v3();
import { WEAPON_IDS } from '../weapons/defs';
const WEAPON_INDEX = Object.fromEntries(WEAPON_IDS.map((w, i) => [w, i])) as Record<WeaponId, number>;
