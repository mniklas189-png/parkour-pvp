import * as THREE from 'three';
import { ss, bell, seg, smooth, keys, mix } from './anim';

/**
 * Full-body emote choreography for the runner rig. Pure functions of the emote's clock, so every
 * client (and the emoting player's own third-person camera) shows the same frame at the same time.
 *
 * Conventions match players.ts: joint rotation.x > 0 swings a limb forward, knees flex negative,
 * negative spine/hips x leans forward, positive neck x looks up, positive y turns left.
 * Hand targets and elbow poles are in spine space (shoulders at about y 0.6, -Z is forward).
 */
export interface EmotePose {
  hipsY: number; hipsX: number; hipsZ: number; hipsYaw: number;
  spineX: number; spineY: number; spineZ: number;
  neckX: number; neckY: number; neckZ: number;
  thighL: number; thighR: number; kneeL: number; kneeR: number;
  /** Leg spread (positive = outward on both sides). */
  splayL: number; splayR: number;
  /** Sideways knee fold, positive = shin toward the body's midline (cross-legged). */
  foldL: number; foldR: number;
  hR: THREE.Vector3; hL: THREE.Vector3; pR: THREE.Vector3; pL: THREE.Vector3;
  /** Whole body: rise (m), backflip (rad, about the hips), turn (rad, about the vertical). */
  lift: number; flip: number; turn: number;
  /** Whole body: sideways tilt (rad) and the height (m) the flip/turn/tilt pivot about. */
  roll: number; pivot: number;
  /** Juggled knife in spine space (null = not shown). */
  knife: THREE.Vector3 | null; knifeSpin: number;
}

export function newPose(): EmotePose {
  return {
    hipsY: 0.92, hipsX: 0, hipsZ: 0, hipsYaw: 0, spineX: 0, spineY: 0, spineZ: 0, neckX: 0, neckY: 0, neckZ: 0,
    thighL: 0, thighR: 0, kneeL: -0.06, kneeR: -0.06, splayL: 0.085, splayR: 0.085, foldL: 0, foldR: 0,
    hR: new THREE.Vector3(), hL: new THREE.Vector3(), pR: new THREE.Vector3(), pL: new THREE.Vector3(),
    lift: 0, flip: 0, turn: 0, roll: 0, pivot: 0.95, knife: null, knifeSpin: 0,
  };
}

const KNIFE = new THREE.Vector3(), TV = new THREE.Vector3();
const tmp: number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
/** Right/left hands from one keyframe table whose rows are [t, x, y, z] (right hand; left is mirrored). */
function hands(o: EmotePose, t: number, rows: number[][]) {
  keys(t, rows, tmp);
  o.hR.set(tmp[0], tmp[1], tmp[2]);
  o.hL.set(-tmp[0], tmp[1], tmp[2]);
}
function handR(o: EmotePose, t: number, rows: number[][]) { keys(t, rows, tmp); o.hR.set(tmp[0], tmp[1], tmp[2]); }
function handL(o: EmotePose, t: number, rows: number[][]) { keys(t, rows, tmp); o.hL.set(tmp[0], tmp[1], tmp[2]); }
function poles(o: EmotePose, x: number, y: number, z: number) { o.pR.set(x, y, z); o.pL.set(-x, y, z); }
function legs(o: EmotePose, thigh: number, knee: number) { o.thighL = o.thighR = thigh; o.kneeL = o.kneeR = knee; }

const DOWN = [0.27, 0.02, 0.02];

/** Fill `o` with the pose of emote `id` at time `t` (seconds since it started). */
export function emotePose(id: string, t: number, o: EmotePose): EmotePose {
  // neutral stance
  o.hipsY = 0.92; o.hipsX = o.hipsZ = o.hipsYaw = 0; o.spineX = o.spineY = o.spineZ = 0; o.neckX = o.neckY = o.neckZ = 0;
  legs(o, 0, -0.06); o.splayL = o.splayR = 0.085; o.foldL = o.foldR = 0;
  o.hR.set(0.27, 0.02, 0.02); o.hL.set(-0.27, 0.02, 0.02); poles(o, 0.5, 0.3, 0.6);
  o.lift = o.flip = o.turn = o.roll = 0; o.pivot = 0.95; o.knife = null; o.knifeSpin = 0;
  switch (id) {
    case 'loser': {
      const sway = Math.sin(t * Math.PI * 2), kick = sway ** 2;
      o.hipsY -= .08 * (1 - kick); o.lift = .09 * kick;
      o.hipsZ = -.16 * sway; o.spineZ = .32 * sway; o.neckY = .28 * sway;
      legs(o, .32 * (1 - kick), -.72 * (1 - kick));
      const l = Math.max(0, -sway), r = Math.max(0, sway);
      o.thighL += l; o.thighR += r; o.splayL += .58 * l; o.splayR += .58 * r;
      o.hR.set(.09, .89, -.26); o.pR.set(.88, .58, -.16);
      o.hL.set(-.26, .16 + .14 * kick, -.14); o.pL.set(-.9, .34, .18);
      break;
    }
    case 'shuffle': {
      const a = t * Math.PI * 3, step = Math.sin(a), hop = Math.cos(a) ** 2;
      o.spineX = -.25; o.hipsYaw = .45 * step; o.spineY = -.67 * step;
      o.lift = .12 * hop; o.hipsY -= .08 * (1 - hop);
      o.thighL = .44 + .8 * step; o.thighR = .44 - .8 * step;
      o.kneeL = -.32 - .94 * Math.max(0, Math.sin(a + .7));
      o.kneeR = -.32 - .94 * Math.max(0, -Math.sin(a + .7));
      o.hR.set(.26, .38 + .29 * step, -.22 - .28 * step);
      o.hL.set(-.26, .38 - .29 * step, -.22 + .28 * step);
      break;
    }
    case 'disco': {
      const wave = Math.sin(t * Math.PI * 2);
      o.turn = 2 * Math.PI * ss(t, 2, 2.85);
      o.hipsZ = .19 * wave; o.spineZ = -.36 * wave; o.spineY = -.45 * wave;
      o.neckX = .2 * wave; o.neckY = -.4 * wave;
      o.splayL = o.splayR = .28;
      legs(o, .23, -.46); o.hipsY -= .06;
      o.hR.set(.21 + .45 * wave, .56 + .5 * wave, -.29);
      o.hL.set(-.21, .17, -.11); poles(o, .9, .26, .15);
      break;
    }
    case 'dab': {
      const side = Math.sin(t * Math.PI), snap = Math.tanh(4 * side);
      const dip = snap ** 2;
      o.hipsY -= .12 * dip; o.spineZ = .46 * snap; o.neckX = -.6 * dip; o.neckY = .58 * snap;
      legs(o, .46 * dip, -.96 * dip); o.splayL = o.splayR = .29;
      o.hR.set(.33 + .42 * snap, .34 + .35 * dip, -.29);
      o.hL.set(-.33 + .42 * snap, .34 + .35 * dip, -.29);
      poles(o, .95, .63, -.32);
      break;
    }
    case 'backflip': {
      // crouch, swing the arms and launch; tuck through a full back rotation; stick the landing
      const crouch = ss(t, 0, 0.32) * (1 - ss(t, 0.34, 0.46));
      const tuck = ss(t, 0.5, 0.66) * (1 - ss(t, 0.95, 1.1));
      const land = ss(t, 1.08, 1.18) * (1 - ss(t, 1.3, 1.75));
      const s = seg(t, 0.42, 1.12);
      o.lift = 1.15 * 4 * s * (1 - s);
      const f = seg(t, 0.44, 1.1);
      o.flip = 2 * Math.PI * f * f * f * (f * (f * 6 - 15) + 10);
      o.hipsY = 0.92 - 0.28 * crouch - 0.25 * land;
      legs(o, 0.95 * crouch + 2.0 * tuck + 0.8 * land, -0.06 - 1.7 * crouch - 2.3 * tuck - 1.5 * land);
      o.spineX = -0.4 * crouch - 0.5 * tuck - 0.3 * land + 0.25 * bell(t, 0.38, 0.56);
      o.neckX = 0.3 * bell(t, 0.4, 0.7) - 0.2 * tuck;
      hands(o, t, [[0, ...DOWN], [0.32, 0.22, 0.05, 0.38], [0.46, 0.25, 1.05, -0.1], [0.6, 0.2, 0.95, -0.2], [0.72, 0.2, -0.1, -0.42],
        [1.0, 0.2, -0.1, -0.42], [1.16, 0.48, 0.5, -0.12], [1.55, 0.42, 0.38, -0.15], [1.9, ...DOWN]]);
      poles(o, 0.8, 0.2, 0.3);
      break;
    }
    case 'powerup': {
      // wide stance, fists back while energy gathers (trembling), then an arms-up burst
      const stance = ss(t, 0, 0.3) * (1 - ss(t, 2.55, 3.0));
      const charge = ss(t, 0.25, 0.5) * (1 - ss(t, 1.62, 1.72));
      const burst = ss(t, 1.66, 1.8) * (1 - ss(t, 2.5, 2.95));
      const shake = (Math.sin(t * 71) + Math.sin(t * 53)) * 0.012 * charge * seg(t, 0.3, 1.7);
      o.splayL = o.splayR = 0.085 + 0.2 * stance;
      legs(o, 0.3 * stance, -0.06 - 0.55 * stance);
      o.hipsY = 0.92 - 0.1 * stance + shake + 0.04 * burst;
      o.spineX = -0.3 * charge + 0.25 * burst;
      o.spineZ = shake * 2;
      o.neckX = -0.3 * charge + 0.4 * burst;
      o.lift = 0.18 * bell(t, 1.66, 2.0);
      hands(o, t, [[0, ...DOWN], [0.35, 0.3, 0.12, 0.16], [1.62, 0.3, 0.1, 0.18], [1.78, 0.56, 1.0, -0.1], [2.5, 0.52, 0.95, -0.08], [2.95, ...DOWN]]);
      if (charge > 0.5) poles(o, 0.6, 0, 0.8); else poles(o, 0.9, 0.4, 0.2);
      break;
    }
    case 'robot': robot(o, t); break;
    case 'juggle': juggle(o, t); break;
    case 'zen': {
      // fold into a cross-legged float, turn once slowly, settle back down
      const rise = ss(t, 0.1, 1.0) * (1 - ss(t, 4.2, 4.9));
      const fold = ss(t, 0.1, 0.7) * (1 - ss(t, 4.3, 4.85));
      o.lift = 0.7 * rise + 0.06 * Math.sin(t * 2.4) * rise;
      o.turn = 2 * Math.PI * ss(t, 0.9, 4.3);
      // thighs level and wide, shins folded sideways across each other (one a little lower)
      o.thighL = o.thighR = 1.5 * fold;
      o.kneeL = -0.06 - 0.32 * fold; o.kneeR = -0.06 - 0.12 * fold;
      o.foldL = o.foldR = 2.2 * fold;
      o.splayL = o.splayR = 0.085 + 0.45 * fold;
      o.hipsY = 0.92 - 0.05 * fold;
      o.neckX = -0.12 * fold;
      hands(o, t, [[0, ...DOWN], [0.7, 0.4, -0.12, -0.32], [4.3, 0.4, -0.12, -0.32], [4.9, ...DOWN]]);
      poles(o, 0.9, 0.1, -0.1);
      break;
    }
    case 'spin': {
      // wind up, pirouette four times with the arms out, finish in a pointing lunge
      const wind = ss(t, 0, 0.35) * (1 - ss(t, 0.35, 0.55));
      const spin = ss(t, 0.3, 0.5) * (1 - ss(t, 1.85, 2.0));
      const lunge = ss(t, 1.92, 2.08) * (1 - ss(t, 2.4, 2.7));
      const f = seg(t, 0.35, 1.95);
      o.turn = 8 * Math.PI * f * f * f * (f * (f * 6 - 15) + 10);
      o.spineY = -0.6 * wind;
      o.spineX = 0.1 * spin - 0.15 * lunge;
      o.hipsY = 0.92 - 0.06 * wind + 0.03 * spin - 0.18 * lunge;
      o.thighL = 0.2 * wind + 0.75 * lunge; o.kneeL = -0.06 - 0.35 * wind - 1.0 * lunge;
      o.thighR = 0.2 * wind + 0.55 * spin - 0.45 * lunge; o.kneeR = -0.06 - 0.35 * wind - 1.5 * spin - 0.2 * lunge;
      o.splayR = 0.085 + 0.3 * spin;
      handR(o, t, [[0, ...DOWN], [0.3, -0.1, 0.42, -0.25], [0.5, 0.82, 0.62, 0.02], [1.95, 0.82, 0.62, 0.02], [2.08, 0.18, 0.75, -0.55], [2.4, 0.18, 0.75, -0.55], [2.7, ...DOWN]]);
      handL(o, t, [[0, -0.27, 0.02, 0.02], [0.3, -0.35, 0.25, 0.15], [0.5, -0.82, 0.62, 0.02], [1.95, -0.82, 0.62, 0.02], [2.08, -0.4, 0.25, 0.25], [2.4, -0.4, 0.25, 0.25], [2.7, -0.27, 0.02, 0.02]]);
      poles(o, 0.5, 0.2, 0.9);
      break;
    }
    case 'hype': {
      // two jumps (the second a 360) with fists up, then fist pumps
      const c1 = bell(t, 0.05, 0.3), c2 = bell(t, 0.68, 0.95), c3 = bell(t, 1.48, 1.72);
      const s1 = seg(t, 0.25, 0.7), s2 = seg(t, 0.9, 1.5);
      o.lift = 0.55 * 4 * s1 * (1 - s1) + 0.75 * 4 * s2 * (1 - s2);
      o.turn = 2 * Math.PI * ss(t, 0.92, 1.45);
      const air = bell(t, 0.27, 0.68) + bell(t, 0.92, 1.48);
      const crouch = c1 + c2 + c3;
      const pump = t > 1.65 && t < 2.55 ? Math.abs(Math.sin((t - 1.65) * Math.PI * 3.2)) : 0;
      legs(o, 0.8 * crouch + 0.7 * air, -0.06 - 1.4 * crouch - 1.3 * air);
      o.hipsY = 0.92 - 0.22 * crouch - 0.03 * pump;
      o.spineX = -0.25 * crouch + 0.1 * air;
      o.neckX = 0.25 * air + 0.15 * ss(t, 1.6, 1.8) * (1 - ss(t, 2.5, 2.8));
      const up = ss(t, 0.22, 0.32) * (1 - ss(t, 1.55, 1.7));
      const pumping = ss(t, 1.6, 1.75) * (1 - ss(t, 2.5, 2.8));
      o.hR.set(mix(0.27, 0.22, up), mix(0.02, 1.05, up), mix(0.02, -0.1, up)).lerp(TV.set(0.25, 0.62 + 0.32 * pump, -0.12), pumping);
      o.hL.set(mix(-0.27, -0.22, up), mix(0.02, 1.05, up), mix(0.02, -0.1, up)).lerp(TV.set(-0.33, 0.16, 0.06), pumping);
      o.pR.set(0.8, 0.3, 0.3); o.pL.set(pumping > 0.5 ? -1 : -0.8, pumping > 0.5 ? 0.1 : 0.3, pumping > 0.5 ? 0 : 0.3);
      break;
    }
    case 'throne': {
      // a hard-light throne appears; sit, cross the legs, hands behind the head, tap a foot
      const sit = ss(t, 0.35, 1.0) * (1 - ss(t, 4.55, 5.15));
      const cross = ss(t, 1.05, 1.5) * (1 - ss(t, 4.25, 4.6));
      o.hipsY = 0.92 - 0.37 * sit;
      legs(o, 1.5 * sit, -0.06 - 1.5 * sit);
      o.thighR += 0.3 * cross;
      o.kneeR += 0.6 * cross + 0.12 * Math.sin(t * 7) * cross;
      o.splayR = 0.085 - 0.4 * cross;
      o.spineX = 0.2 * sit;
      o.neckX = 0.1 * sit;
      o.neckZ = 0.1 * cross;
      hands(o, t, [[0, ...DOWN], [0.4, 0.3, 0.08, 0.05], [1.0, 0.34, 0.1, -0.02], [1.5, 0.13, 0.82, 0.12], [4.2, 0.13, 0.82, 0.12], [4.6, 0.34, 0.1, -0.02], [5.2, ...DOWN]]);
      if (ss(t, 1.0, 1.5) * (1 - ss(t, 4.2, 4.6)) > 0.5) poles(o, 0.9, 0.8, -0.1); else poles(o, 0.7, 0.1, 0.4);
      break;
    }
  }
  return o;
}

// ---------------------------------------------------------------- robot: snap between poses on the beat
const BEAT = 0.5, BEAT0 = 0.25;
// [hR xyz, hL xyz, spineY, neckX, neckY, neckZ]
const ROBOT: number[][] = [
  [0.27, 0.02, 0.02, -0.27, 0.02, 0.02, 0, 0, 0, 0],
  [0.28, 0.32, -0.36, -0.28, 0.32, -0.36, 0, 0, 0, 0],
  [0.5, 0.88, -0.05, -0.28, 0.32, -0.36, -0.25, 0, -0.6, 0],
  [0.28, 0.32, -0.36, -0.5, 0.88, -0.05, 0.25, 0, 0.6, 0],
  [0.62, 0.6, -0.05, -0.62, 0.6, -0.05, 0, 0.2, 0, 0],
  [0.28, 0.32, -0.36, -0.28, 0.32, -0.36, 0.55, 0, 0.45, 0],
  [0.28, 0.32, -0.36, -0.28, 0.32, -0.36, -0.55, 0, -0.45, 0],
  [0.12, 1.12, -0.1, -0.32, 0.16, 0.06, 0, 0.35, 0, 0],
  [0.55, 0.5, -0.2, -0.55, 0.72, -0.2, 0, 0, 0, 0.22],
  [0.28, 0.32, -0.36, -0.28, 0.32, -0.36, 0, 0, 0, 0],
];
const _a: number[] = [];
function robot(o: EmotePose, t: number) {
  const n = ROBOT.length - 1;
  const i = Math.max(0, Math.min(n, Math.floor((t - BEAT0) / BEAT) + 1));
  const since = t - (BEAT0 + (i - 1) * BEAT);
  const back = ss(t, 4.6, 5.0);
  const from = ROBOT[Math.max(0, i - 1)], to = ROBOT[i];
  const k = i === 0 ? 0 : smooth(seg(since, 0, 0.09));
  for (let j = 0; j < 10; j++) _a[j] = mix(from[j], to[j], k) * (1 - back) + ROBOT[0][j] * back;
  // servo buzz right after each snap
  const buzz = i > 0 ? Math.sin(since * 90) * 0.006 * Math.exp(-since * 20) : 0;
  o.hR.set(_a[0] + buzz, _a[1], _a[2]); o.hL.set(_a[3] - buzz, _a[4], _a[5]);
  o.spineY = _a[6]; o.neckX = _a[7]; o.neckY = _a[8]; o.neckZ = _a[9];
  const dip = i > 0 && t < 4.6 ? Math.exp(-since * 14) : 0;
  legs(o, 0.15 * dip, -0.06 - 0.3 * dip);
  o.hipsY = 0.92 - 0.04 * dip;
  const up = ROBOT[i] === ROBOT[4] && k > 0.5 && back < 0.5;
  poles(o, 0.6, up ? 1 : -0.4, up ? 0 : 0.2);
}
/** Beat times for the robot (sound + floor pulses). */
export const ROBOT_BEATS = Array.from({ length: ROBOT.length - 1 }, (_, i) => BEAT0 + i * BEAT);

// ---------------------------------------------------------------- blade juggle
const HOLD_R: [number, number, number] = [0.25, 0.4, -0.32], HOLD_L: [number, number, number] = [-0.25, 0.42, -0.32];
/** Knife flights: [t0, t1, from xyz, to xyz, height, turns]. */
const FLIGHTS: number[][] = [
  [0.44, 1.14, 0.25, 0.55, -0.3, 0.25, 0.45, -0.32, 0.9, 3],
  [1.5, 2.3, 0.22, 0.55, -0.3, -0.25, 0.45, -0.32, 1.3, 5],
  [2.45, 2.75, -0.2, 0.48, -0.3, 0.22, 0.48, -0.3, 0.35, 1],
];
export const JUGGLE_THROWS = FLIGHTS.map((f) => f[0]);
export const JUGGLE_CATCHES = FLIGHTS.map((f) => f[1]);
function juggle(o: EmotePose, t: number) {
  handR(o, t, [[0, ...DOWN], [0.25, ...HOLD_R], [0.38, 0.25, 0.28, -0.3], [0.46, 0.25, 0.55, -0.3], [0.7, ...HOLD_R], [1.12, ...HOLD_R],
    [1.24, 0.25, 0.33, -0.3], [1.36, ...HOLD_R], [1.44, 0.22, 0.3, -0.3], [1.52, 0.22, 0.55, -0.3], [1.8, ...HOLD_R], [2.6, 0.22, 0.48, -0.3],
    [2.75, 0.22, 0.48, -0.3], [2.85, 0.2, 0.42, -0.4], [2.95, 0.18, 0.5, -0.56], [3.15, 0.18, 0.5, -0.56], [3.4, ...DOWN]]);
  handL(o, t, [[0, -0.27, 0.02, 0.02], [0.4, -0.3, 0.12, -0.05], [1.8, -0.3, 0.12, -0.05], [2.15, ...HOLD_L], [2.3, ...HOLD_L], [2.36, -0.25, 0.36, -0.3],
    [2.42, -0.2, 0.48, -0.3], [2.48, -0.2, 0.52, -0.3], [2.7, -0.3, 0.14, -0.05], [3.4, -0.27, 0.02, 0.02]]);
  poles(o, 0.6, -0.4, 0.3);
  let air = false;
  for (const f of FLIGHTS) {
    if (t < f[0] || t > f[1]) continue;
    const s = (t - f[0]) / (f[1] - f[0]);
    KNIFE.set(mix(f[2], f[5], s), mix(f[3], f[6], s) + f[8] * 4 * s * (1 - s), mix(f[4], f[7], s));
    o.knifeSpin = -2 * Math.PI * f[9] * s;
    air = true;
    o.neckX = 0.5 * (KNIFE.y - 0.4);
    break;
  }
  if (!air) {
    // in a hand: the right one, except between the cross toss and the toss back
    KNIFE.copy(t > 2.3 && t < 2.45 ? o.hL : o.hR);
    // flourish: twirl in the hand before pointing it at the camera
    o.knifeSpin = t > 2.8 && t < 3.1 ? -4 * Math.PI * smooth(seg(t, 2.8, 3.1)) : 0;
  }
  if (t < 3.3) o.knife = KNIFE;
}
