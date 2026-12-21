import type { LootChoice } from '../game/loot';
import { InputCmd, type RaceFormat, Snapshot, NetPlayer, SimEvent, EvType, MatchConfig, RosterEntry, Phase } from '../game/types';
import { PlayerMove, newPlayerMove } from '../movement/types';
import { WeaponState, newWeaponState } from '../weapons/system';
import { WEAPON_IDS, WeaponId } from '../weapons/defs';
import { MOVE } from '../movement/config';
import { Cosmetics } from '../cosmetics';

/**
 * Wire protocol. Hot-path messages (inputs, snapshots) are compact binary;
 * rare control messages are JSON text frames.
 */
// Race snapshots carry shared timing and standings. Older clients cannot join race rooms.
export const PROTOCOL_VERSION = 21;
export const MSG_INPUT = 1;
export const MSG_SNAPSHOT = 2;

export type ClientMsg =
  | { t: 'hello'; name: string; version: number }
  | { t: 'loot'; choice: LootChoice }
  | { t: 'create'; cfg: Partial<MatchConfig>; public: boolean; loadout: [WeaponId, WeaponId]; cos?: Cosmetics }
  | { t: 'join'; code: string; loadout: [WeaponId, WeaponId]; cos?: Cosmetics }
  | { t: 'quick'; loadout: [WeaponId, WeaponId]; cos?: Cosmetics; mode?: 'duel' | 'royale' | 'trial'; race?: RaceFormat; mapId?: string }
  | { t: 'loadout'; l: [WeaponId, WeaponId]; cos?: Cosmetics }
  | { t: 'ready'; value: boolean }
  | { t: 'startRoyale' }
  | { t: 'leave' }
  /** `s`: sequence number of the first input command that belongs to the emote. */
  | { t: 'emote'; e: number; s?: number }
  | { t: 'chat'; text: string }
  | { t: 'pong'; c: number }
  | { t: 'ping'; c: number };

export type ServerMsg =
  | { t: 'welcome'; id: number; code: string; cfg: MatchConfig; public: boolean }
  | { t: 'roster'; list: RosterEntry[] }
  | { t: 'chat'; id: number; name: string; text: string; team: number }
  | { t: 'error'; msg: string }
  | { t: 'ping'; c: number }
  | { t: 'pong'; c: number };

export interface RoomInfo { race?: RaceFormat; code: string; mode: string; mapId: string; players: number; humans: number; max: number; phase: Phase; joinable?: boolean }

// ---------------------------------------------------------------- byte buffers
export class Writer {
  buf: ArrayBuffer;
  view: DataView;
  o = 0;
  constructor(size = 2048) { this.buf = new ArrayBuffer(size); this.view = new DataView(this.buf); }
  private ensure(n: number) {
    if (this.o + n <= this.buf.byteLength) return;
    const nb = new ArrayBuffer(Math.max(this.buf.byteLength * 2, this.o + n));
    new Uint8Array(nb).set(new Uint8Array(this.buf));
    this.buf = nb; this.view = new DataView(nb);
  }
  u8(v: number) { this.ensure(1); this.view.setUint8(this.o, v); this.o += 1; }
  i8(v: number) { this.ensure(1); this.view.setInt8(this.o, v); this.o += 1; }
  u16(v: number) { this.ensure(2); this.view.setUint16(this.o, v); this.o += 2; }
  i16(v: number) { this.ensure(2); this.view.setInt16(this.o, Math.max(-32768, Math.min(32767, Math.round(v)))); this.o += 2; }
  u32(v: number) { this.ensure(4); this.view.setUint32(this.o, v >>> 0); this.o += 4; }
  f32(v: number) { this.ensure(4); this.view.setFloat32(this.o, v); this.o += 4; }
  f64(v: number) { this.ensure(8); this.view.setFloat64(this.o, v); this.o += 8; }
  str(s: string) { const b = new TextEncoder().encode(s.slice(0, 64)); this.u8(b.length); this.ensure(b.length); new Uint8Array(this.buf, this.o, b.length).set(b); this.o += b.length; }
  reset() { this.o = 0; }
  bytes() { return new Uint8Array(this.buf, 0, this.o); }
}

export class Reader {
  view: DataView;
  o = 0;
  constructor(buf: ArrayBuffer | Uint8Array) {
    this.view = buf instanceof Uint8Array ? new DataView(buf.buffer, buf.byteOffset, buf.byteLength) : new DataView(buf);
  }
  get left() { return this.view.byteLength - this.o; }
  u8() { const v = this.view.getUint8(this.o); this.o += 1; return v; }
  i8() { const v = this.view.getInt8(this.o); this.o += 1; return v; }
  u16() { const v = this.view.getUint16(this.o); this.o += 2; return v; }
  i16() { const v = this.view.getInt16(this.o); this.o += 2; return v; }
  u32() { const v = this.view.getUint32(this.o); this.o += 4; return v; }
  f32() { const v = this.view.getFloat32(this.o); this.o += 4; return v; }
  f64() { const v = this.view.getFloat64(this.o); this.o += 8; return v; }
  str() { const n = this.u8(); const b = new Uint8Array(this.view.buffer, this.view.byteOffset + this.o, n); this.o += n; return new TextDecoder().decode(b); }
}

// ---------------------------------------------------------------- inputs
export function encodeInputs(w: Writer, cmds: InputCmd[]) {
  w.reset();
  w.u8(MSG_INPUT);
  w.u8(cmds.length);
  for (const c of cmds) {
    w.u32(c.seq); w.f64(c.viewTick);
    w.i8(Math.round(c.fwd * 127)); w.i8(Math.round(c.right * 127));
    w.u16(c.buttons); w.f64(c.yaw); w.f32(c.pitch);
  }
  return w.bytes();
}

export function decodeInputs(r: Reader): InputCmd[] {
  const n = r.u8();
  if (n > 16 || r.left < n * 28) throw new Error('bad input packet');
  const out: InputCmd[] = [];
  for (let i = 0; i < n; i++) {
    const seq = r.u32(), viewTick = r.f64();
    const fwd = r.i8() / 127, right = r.i8() / 127;
    const buttons = r.u16(), yaw = r.f64(), pitch = r.f32();
    out.push({ seq, viewTick, fwd, right, buttons, yaw, pitch });
  }
  return out;
}

// ---------------------------------------------------------------- player state (prediction)
const MOVE_KEYS = Object.keys(newPlayerMove()) as (keyof PlayerMove)[];
function writeMove(w: Writer, m: PlayerMove) {
  for (const k of MOVE_KEYS) {
    const v = m[k] as any;
    if (typeof v === 'object') { w.f64(v.x); w.f64(v.y); w.f64(v.z); }
    else if (typeof v === 'boolean') w.u8(v ? 1 : 0);
    else w.f64(v);
  }
}
function readMove(r: Reader, m: PlayerMove) {
  for (const k of MOVE_KEYS) {
    const v = m[k] as any;
    if (typeof v === 'object') { v.x = r.f64(); v.y = r.f64(); v.z = r.f64(); }
    else if (typeof v === 'boolean') (m as any)[k] = r.u8() === 1;
    else (m as any)[k] = r.f64();
  }
}
function writeWs(w: Writer, s: WeaponState) {
  // The fixed third slot has no mutable ammo or loadout data.
  w.u8(WEAPON_IDS.indexOf(s.slots[0])); w.u8(WEAPON_IDS.indexOf(s.slots[1]));
  w.u8(s.mags[0]); w.u8(s.mags[1]); w.u8(s.active);
  w.f64(s.cooldown); w.f64(s.reload); w.f64(s.switchT); w.u8(s.burstLeft); w.u16(s.shotIndex);
  w.f64(s.bloom); w.f64(s.ads); w.u32(s.shotCounter); w.f64(s.sinceShot); w.f64(s.fireQueued);
}
function readWs(r: Reader, s: WeaponState) {
  s.slots[0] = WEAPON_IDS[r.u8()]; s.slots[1] = WEAPON_IDS[r.u8()];
  s.mags[0] = r.u8(); s.mags[1] = r.u8(); s.active = r.u8() as WeaponState['active'];
  s.cooldown = r.f64(); s.reload = r.f64(); s.switchT = r.f64(); s.burstLeft = r.u8(); s.shotIndex = r.u16();
  s.bloom = r.f64(); s.ads = r.f64(); s.shotCounter = r.u32(); s.sinceShot = r.f64(); s.fireQueued = r.f64();
}

// ---------------------------------------------------------------- snapshots
const PHASES: Phase[] = ['warmup', 'live', 'ended'];
const TRIAL_KINDS = ['start', 'cp', 'finish', 'reset', 'recover'] as const;

function writeEvent(w: Writer, e: SimEvent) {
  w.u8(e.t);
  switch (e.t) {
    case EvType.Kill: w.u16(e.killer); w.u16(e.victim); w.u8(WEAPON_IDS.indexOf(e.weapon)); w.u8(e.head ? 1 : 0); break;
    case EvType.Hit: w.u16(e.attacker); w.u16(e.victim); w.u16(e.dmg); w.u8(e.zone); w.u8(e.killed ? 1 : 0); w.f32(e.x); w.f32(e.y); w.f32(e.z); break;
    case EvType.Shot: w.u16(e.id); w.u8(WEAPON_IDS.indexOf(e.weapon)); w.f32(e.ox); w.f32(e.oy); w.f32(e.oz); w.u8(e.ends.length / 3); for (const v of e.ends) w.f32(v); w.u32(e.seed); break;
    case EvType.Spawn: w.u16(e.id); break;
    case EvType.Trial: w.u16(e.id); w.u8(TRIAL_KINDS.indexOf(e.kind)); w.u8(e.index); w.f32(e.time); break;
    case EvType.Phase: w.u8(PHASES.indexOf(e.phase)); w.i16(e.winner); w.i8(e.winnerTeam); break;
    case EvType.Join: case EvType.Leave: w.u16(e.id); w.str(e.name); break;
  }
}
function readEvent(r: Reader): SimEvent {
  const t = r.u8() as EvType;
  switch (t) {
    case EvType.Kill: return { t, killer: r.u16(), victim: r.u16(), weapon: WEAPON_IDS[r.u8()], head: r.u8() === 1 };
    case EvType.Hit: return { t, attacker: r.u16(), victim: r.u16(), dmg: r.u16(), zone: r.u8(), killed: r.u8() === 1, x: r.f32(), y: r.f32(), z: r.f32() };
    case EvType.Shot: { const id = r.u16(), weapon = WEAPON_IDS[r.u8()], ox = r.f32(), oy = r.f32(), oz = r.f32(); const n = r.u8(); const ends: number[] = []; for (let i = 0; i < n * 3; i++) ends.push(r.f32()); return { t, id, weapon, ox, oy, oz, ends, seed: r.u32() }; }
    case EvType.Spawn: return { t, id: r.u16() };
    case EvType.Trial: return { t, id: r.u16(), kind: TRIAL_KINDS[r.u8()], index: r.u8(), time: r.f32() };
    case EvType.Phase: return { t, phase: PHASES[r.u8()], winner: r.i16(), winnerTeam: r.i8() };
    case EvType.Join: case EvType.Leave: return { t, id: r.u16(), name: r.str() } as SimEvent;
  }
  throw new Error('bad event ' + t);
}

export function encodeSnapshot(w: Writer, s: Snapshot) {
  w.reset();
  w.u8(MSG_SNAPSHOT);
  w.u32(s.tick); w.u8(PHASES.indexOf(s.phase)); w.f32(s.timeLeft); w.f32(s.roundT); w.u16(s.teamScores[0]); w.u16(s.teamScores[1]);
  w.u8(s.loot?.opened.length ?? 0);
  if (s.loot?.opened.length) {
    for (const id of s.loot.opened) w.u16(id);
    w.u8(s.loot.kits); w.f32(s.loot.cooldown);
    w.u8(s.loot.shield); w.u8(s.loot.tiers[0]); w.u8(s.loot.tiers[1]);
    w.u8(s.loot.drops.length);
    for (const drop of s.loot.drops) {
      w.u32(drop.uid); w.u16(drop.owner); w.f32(drop.pos.x); w.f32(drop.pos.y); w.f32(drop.pos.z);
      w.u8(drop.kits); w.u8(drop.shield); w.u8(drop.guns.length);
      for (const gun of drop.guns) { w.u8(WEAPON_IDS.indexOf(gun.id)); w.u8(gun.tier); w.u8(gun.ammo); }
    }
  }
  w.u8(s.players.length);
  for (const p of s.players) {
    w.u16(p.id); w.f32(p.x); w.f32(p.y); w.f32(p.z);
    w.i16(p.vx * 100); w.i16(p.vy * 100); w.i16(p.vz * 100);
    w.f32(p.yaw); w.i16(p.pitch * 10000);
    w.u8(p.state); w.u8(p.flags); w.u8(p.weapon); w.u8(Math.round(p.ads * 255)); w.u8(Math.min(255, p.hp)); w.u8(p.team);
    // emote: index + 1 (0 = none), then how many ticks it has been playing
    w.u8(p.emote + 1);
    if (p.emote >= 0) w.u16(Math.max(0, Math.min(65535, s.tick - p.emoteStart)));
  }
  if (s.you) {
    w.u8(1); w.u16(s.you.id); w.u32(s.you.ack); w.f32(s.you.hp); w.u8(s.you.alive ? 1 : 0); w.f32(s.you.respawnT);
    writeMove(w, s.you.mv); writeWs(w, s.you.ws);
  } else w.u8(0);
  w.u8(Math.min(255, s.events.length));
  for (let i = 0; i < Math.min(255, s.events.length); i++) writeEvent(w, s.events[i]);
  if (s.race) {
    w.u32(s.race.startTick); w.u8(s.race.rows.length);
    for (const p of s.race.rows) {
      w.u16(p.id); w.str(p.name); w.u8(p.place); w.u8(+p.left); w.u8(p.boost); w.u16(p.recoveries);
      w.u8(p.splits.length);
      for (const time of p.splits) w.u32(Math.round(time * MOVE.tickRate));
    }
  }
  return w.bytes();
}

export function decodeSnapshot(r: Reader): Snapshot {
  const tick = r.u32(), phase = PHASES[r.u8()], timeLeft = r.f32(), roundT = r.f32();
  const teamScores: [number, number] = [r.u16(), r.u16()];
  const chestCount = r.u8();
  const loot: Snapshot['loot'] = chestCount ? {
    opened: Array.from({length:chestCount},()=>r.u16()), kits:r.u8(), cooldown:r.f32(),
    shield:r.u8(), tiers:[r.u8(),r.u8()],
    drops: Array.from({length:r.u8()}, () => ({
      uid:r.u32(), owner:r.u16(), pos:{x:r.f32(),y:r.f32(),z:r.f32()}, kits:r.u8(), shield:r.u8(),
      guns:Array.from({length:r.u8()}, () => ({id:WEAPON_IDS[r.u8()],tier:r.u8(),ammo:r.u8()})),
    })),
  } : undefined;
  const n = r.u8();
  const players: NetPlayer[] = [];
  for (let i = 0; i < n; i++) {
    const p: NetPlayer = {
      id: r.u16(), x: r.f32(), y: r.f32(), z: r.f32(), vx: r.i16() / 100, vy: r.i16() / 100, vz: r.i16() / 100,
      yaw: r.f32(), pitch: r.i16() / 10000, state: r.u8(), flags: r.u8(), weapon: r.u8(), ads: r.u8() / 255, hp: r.u8(), team: r.u8(),
      emote: r.u8() - 1, emoteStart: 0,
    };
    if (p.emote >= 0) p.emoteStart = tick - r.u16();
    players.push(p);
  }
  let you: Snapshot['you'];
  if (r.u8() === 1) {
    const id = r.u16(), ack = r.u32(), hp = r.f32(), alive = r.u8() === 1, respawnT = r.f32();
    const mv = newPlayerMove(); readMove(r, mv);
    const ws = newWeaponState('kestrel', 'p9'); readWs(r, ws);
    you = { id, ack, hp, alive, respawnT, mv, ws };
  }
  const ne = r.u8();
  const events: SimEvent[] = [];
  for (let i = 0; i < ne; i++) events.push(readEvent(r));
  const race = r.left ? {
    startTick: r.u32(),
    rows: Array.from({length: r.u8()}, () => ({
      id: r.u16(), name: r.str(), place: r.u8(), left: !!r.u8(), boost: r.u8(), recoveries: r.u16(),
      splits: Array.from({ length: r.u8() }, () => r.u32() / MOVE.tickRate),
    })),
  } : undefined;
  return { tick, phase, timeLeft, roundT, teamScores, players, you, events, loot, race };
}

/** Unambiguous room code alphabet (no 0/O, 1/I). */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function makeRoomCode(len = 5): string {
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return s;
}
export function sanitizeName(n: unknown): string {
  const s = String(n ?? '').replace(/[^\p{L}\p{N} _\-.]/gu, '').trim().slice(0, 16);
  return s || 'Runner';
}
