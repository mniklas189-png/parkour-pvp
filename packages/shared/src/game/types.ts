import { MoveInput, PlayerMove } from '../movement/types';
import { WeaponId } from '../weapons/defs';
import { WeaponState, HitZone } from '../weapons/system';
import type { GunTiers, LootState } from './loot';
import { Cosmetics } from '../cosmetics';

export type ModeId = 'royale' | 'ffa' | 'tdm' | 'duel' | 'trial' | 'range';
export type Phase = 'warmup' | 'live' | 'ended';
export type BotSkill = 0 | 1 | 2;

export type RaceFormat = '1v1' | 'group';
export const RACE_CAPACITY = { '1v1': 2, group: 8 } as const;

export interface RaceRow {
  id: number;
  name: string;
  splits: number[];
  boost: number;
  recoveries: number;
  left: boolean;
  place: number;
}

export interface RaceState {
  startTick: number;
  rows: RaceRow[];
}

export interface MatchConfig {
  /** Online Time Trials share a start clock and run without weapons or bots. */
  race?: RaceFormat;
  mode: ModeId;
  mapId: string;
  /** Kills (FFA) or team kills (TDM) to win. */
  scoreLimit: number;
  /** Seconds. 0 = unlimited. */
  timeLimit: number;
  /** Number of bots to add (offline) or to fill up to (online). */
  bots: number;
  botSkill: BotSkill;
  infiniteAmmo?: boolean;
  /** Seconds between match end and restart (server rotation). */
  intermission?: number;
}

export const DEFAULT_MATCH: MatchConfig = { mode: 'ffa', mapId: 'urban', scoreLimit: 25, timeLimit: 480, bots: 5, botSkill: 1 };

export interface InputCmd extends MoveInput {
  seq: number;
  /** The (fractional) server tick the client was rendering remote players at. Used for lag compensation. */
  viewTick: number;
}

export interface TrialRun {
  active: boolean;
  startTick: number;
  next: number;
  splits: number[];
  /** A classic checkpoint may be in mid-air or a vent. Keep the actual crossing pose. */
  checkpoint?: PlayerMove;
  boost: number;
  recoveries: number;
}

export interface PlayerEntity {
  id: number;
  name: string;
  team: 0 | 1;
  isBot: boolean;
  isDummy: boolean;
  mv: PlayerMove;
  ws: WeaponState;
  loadout: [WeaponId, WeaponId];
  hp: number;
  alive: boolean;
  tiers: GunTiers;
  shield: number;
  kits: number;
  healReady: number;
  placement?: number;
  respawnT: number;
  lastHurtT: number;
  protectT: number;
  kills: number;
  deaths: number;
  score: number;
  shots: number;
  hits: number;
  heads: number;
  damage: number;
  streak: number;
  queue: InputCmd[];
  lastCmd: InputCmd;
  credits: number;
  /** Commands actually simulated (telemetry / anti speed-hack tests). */
  cmdsRun: number;
  ack: number;
  seed: number;
  ping: number;
  /** Lag-comp history ring: [tick, x, y, z, crouched] * N */
  hist: Float32Array;
  trial: TrialRun;
  /** Range dummies: patrol params. */
  dummy?: { ox: number; oz: number; ax: number; az: number; dist: number; speed: number; t: number };
  lastAttacker: number;
  cos: Cosmetics;
  /** Sim time when this player may emote again. */
  emoteReady: number;
  /** Emote being played (index into EMOTES), or -1. */
  emote: number;
  /** Tick the emote started, or -1 while it waits for the client's first command after the request. */
  emoteStart: number;
  /** The emote begins with this input sequence number; older queued commands can't cancel it. */
  emoteFrom: number;
  /** Sim time of the request (a request that never starts expires). */
  emoteAt: number;
}

export const enum EvType { Kill = 1, Hit = 2, Shot = 3, Spawn = 4, Trial = 5, Phase = 6, Join = 7, Leave = 8 }

export type SimEvent =
  | { t: EvType.Kill; killer: number; victim: number; weapon: WeaponId; head: boolean }
  | { t: EvType.Hit; attacker: number; victim: number; dmg: number; zone: HitZone; killed: boolean; x: number; y: number; z: number }
  | { t: EvType.Shot; id: number; weapon: WeaponId; ox: number; oy: number; oz: number; ends: number[]; seed: number }
  | { t: EvType.Spawn; id: number }
  | { t: EvType.Trial; id: number; kind: 'start' | 'cp' | 'finish' | 'reset' | 'recover'; index: number; time: number }
  | { t: EvType.Phase; phase: Phase; winner: number; winnerTeam: number }
  | { t: EvType.Join; id: number; name: string }
  | { t: EvType.Leave; id: number; name: string };

/** Compact per-player state broadcast to everyone. */
export interface NetPlayer {
  id: number;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  yaw: number; pitch: number;
  state: number;
  flags: number; // bit0 alive, bit1 crouched, bit2 firing recently, bit3 protected, bit4 sprinting
  weapon: number;
  ads: number;
  hp: number;
  team: number;
  /** Emote being played (index into EMOTES), or -1. */
  emote: number;
  /** Server tick the emote started (meaningful when emote >= 0). */
  emoteStart: number;
}

export interface Snapshot {
  tick: number;
  phase: Phase;
  timeLeft: number;
  /** Duel: seconds until the round starts (0 when live). */
  roundT: number;
  teamScores: [number, number];
  players: NetPlayer[];
  loot?: LootState;
  race?: RaceState;
  /** Full private state for the receiving player (prediction & reconciliation). */
  you?: { id: number; ack: number; mv: PlayerMove; ws: WeaponState; hp: number; alive: boolean; respawnT: number };
  events: SimEvent[];
}

export interface RosterEntry { id: number; name: string; team: number; kills: number; deaths: number; score: number; ping: number; bot: boolean; ready?: boolean; placement?: number; skin: string; blade?: string; fin: Partial<Record<WeaponId, string>> }
