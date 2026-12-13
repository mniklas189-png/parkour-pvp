import { Vec3, v3 } from '../math/vec3';

export const enum MoveState { Ground = 0, Air = 1, Slide = 2, WallRun = 3, Mantle = 4 }

/** Input button bitmask. Shared by every input device & the network protocol. */
export const BTN = {
  JUMP: 1, CROUCH: 2, SPRINT: 4, FIRE: 8, ADS: 16, RELOAD: 32, SWAP: 64, SLOT1: 128, SLOT2: 256, MELEE: 512, USE: 1024, HEAL: 2048,
} as const;

/** Movement events raised during a tick (bitmask), consumed by audio/camera/animation. */
export const MEV = {
  JUMP: 1, DOUBLE_JUMP: 2, LAND: 4, SLIDE_START: 8, WALLRUN_START: 16, WALLJUMP: 32, MANTLE: 64, PAD: 128,
  WALLRUN_END: 256, SLIDE_END: 512, VAULT: 1024, ROLL: 2048,
} as const;

/** One tick of player intent. */
export interface MoveInput {
  /** -1..1 */
  fwd: number;
  /** -1..1 */
  right: number;
  buttons: number;
  yaw: number;
  pitch: number;
}

export interface PlayerMove {
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  pitch: number;
  state: MoveState;
  grounded: boolean;
  groundNormal: Vec3;
  groundBrush: number;
  crouched: boolean;
  sprinting: boolean;
  prevButtons: number;
  coyote: number;
  jumpBuffer: number;
  airJumps: number;
  airTime: number;
  slideBoostCd: number;
  slideTime: number;
  wallNormal: Vec3;
  wallTime: number;
  wallGrace: number;
  lastWallNormal: Vec3;
  hasLastWall: boolean;
  mantleT: number;
  mantleDur: number;
  mantleFrom: Vec3;
  mantleTo: Vec3;
  mantleExit: number;
  events: number;
  landSpeed: number;
  /** Airborne from a jump pad: the landing deals no fall damage. */
  padAir: boolean;
  /** Fall damage from this tick's landing (0 if none); applied by the sim. */
  fallDmg: number;
}

export function newPlayerMove(): PlayerMove {
  return {
    pos: v3(), vel: v3(), yaw: 0, pitch: 0, state: MoveState.Air, grounded: false, groundNormal: v3(0, 1, 0), groundBrush: -1,
    crouched: false, sprinting: false, prevButtons: 0, coyote: 0, jumpBuffer: 0, airJumps: 1, airTime: 0,
    slideBoostCd: 0, slideTime: 0, wallNormal: v3(), wallTime: 0, wallGrace: 0, lastWallNormal: v3(), hasLastWall: false,
    mantleT: 0, mantleDur: 0, mantleFrom: v3(), mantleTo: v3(), mantleExit: 0, events: 0, landSpeed: 0, padAir: false, fallDmg: 0,
  };
}

/** Deep copy (used for prediction/reconciliation & lag-comp history). */
export function copyPlayerMove(o: PlayerMove, a: PlayerMove): PlayerMove {
  for (const k in a) {
    const val = (a as any)[k];
    if (typeof val === 'object') { const d = (o as any)[k]; d.x = val.x; d.y = val.y; d.z = val.z; }
    else (o as any)[k] = val;
  }
  return o;
}
