import type { MapDef, SiteDef } from '../maps/types';

/**
 * Mode id 'breach', shown to players as OVERLOAD (experimental): round-based attack/defend. Attackers arm a Core inside one of two
 * sites, defenders stop them or neutralise the Core. One life per round, first to
 * BREACH_ROUNDS wins, sides swap after BREACH_HALF rounds.
 */
export const BREACH_ROUNDS = 5;
export const BREACH_HALF = 4;
/** Seconds of live play before the Core is armed (defenders win when it runs out). */
export const BREACH_ROUND_TIME = 100;
/** Seconds from arming to detonation. */
export const BREACH_FUSE = 40;
/** Seconds of holding USE to arm / neutralise. */
export const BREACH_PLANT_TIME = 3.5;
export const BREACH_DEFUSE_TIME = 6;
/** How close a defender must be to the Core to neutralise it (metres). */
export const BREACH_DEFUSE_RANGE = 2.2;
/** Faster than this (m/s, horizontal) and arming/neutralising is interrupted. */
export const BREACH_STILL_SPEED = 2.5;
/** Frozen pre-round countdown, and the pause after a round is decided. */
export const BREACH_COUNTDOWN = 5;
export const BREACH_ROUND_PAUSE = 3.5;

export interface BreachState {
  /** Team currently attacking. */
  atk: 0 | 1;
  planted: boolean;
  /** Site the Core is armed in (-1 = none). */
  site: number;
  x: number; y: number; z: number;
  /** Receiving player's arm / neutralise progress, 0..1. */
  prog: number;
}

export type CoreKind = 'plant' | 'defuse' | 'boom';

export function siteAt(map: MapDef, x: number, y: number, z: number): number {
  const sites = map.breach?.sites ?? [];
  for (let i = 0; i < sites.length; i++) if (inSite(sites[i], x, y, z)) return i;
  return -1;
}

export function inSite(s: SiteDef, x: number, y: number, z: number): boolean {
  return Math.abs(x - s.p[0]) <= s.s[0] / 2 && Math.abs(z - s.p[2]) <= s.s[2] / 2 && y >= s.p[1] - 0.5 && y <= s.p[1] + s.s[1];
}
