import { MOVE } from '@vr/shared';
import { clamp01, mix, ss } from './anim';

// Measured on runner.glb, from the knee down to the boot pivot.
export const SHIN = .335;

const TAU = Math.PI * 2;
const THIGH = .43, SOLE = .07, STRIDE = 4.12;

/** Distance travelled in one left-to-left cycle. Short steps at a jog, then open out. */
export function strideLength(speed: number) {
  return Math.min(STRIDE, .91 + .365 * speed);
}

export function takeoffSide(phase: number, speed: number, last = 1) {
  // Drive the leg already swinging forward. Alternate on successive standing jumps.
  return speed < 1 ? -last : Math.sin(phase + .58) >= 0 ? 1 : -1;
}

export function contactPhase(side: number, dir: number) {
  return (side > 0 ? Math.PI : 0) - dir * .37;
}

export function newGait() {
  return { height: 0, lean: 0, twist: 0, roll: 0, pump: 0,
    left: { thigh: 0, knee: 0, ankle: 0 }, right: { thigh: 0, knee: 0, ankle: 0 } };
}
type Gait = ReturnType<typeof newGait>;
type Leg = Gait['left'];

// One boot in the runner's sagittal plane, measured at the ankle.
// Cycle, forward (m), elevation above rest (m), pitch, then their slopes per cycle.
// Match ground speed through support. Roll onto the toe, recover heel first,
// drive the knee through and sweep the foot back *before* it touches down.
const PATH = [
  [0,      0,    0,    0,    -STRIDE, 0,   0],
  [.09,  -.352, .083, -.62,  -3.2,   1.5, -8],
  [.2,   -.555, .301, -1.32,  -.62,  1.8, -5],
  [.32,  -.49,  .418, -1.8,   1.68,   0,   0],
  [.48,  -.115, .349, -1.28,  2.82,  -.38, 5],
  [.65,   .308, .285, -.4,    2.18,  -.67, 5],
  [.79,   .438, .18,   .08,   0,     -.98, 1],
  [.87,   .385, .091,  .12,  -1.46, -1.44, 0],
  [.94,   .2472,.008,  .09,  -STRIDE,-.42,-2],
  [1,     0,    0,     0,    -STRIDE, 0,   0],
];

function sample(i: number, k: number, j: number) {
  const a = PATH[i], b = PATH[i + 1], span = b[0] - a[0];
  return mix(a[j], b[j], k * k * (3 - 2 * k)) +
    span * k * (1 - k) * ((1 - k) * a[j + 3] - k * b[j + 3]);
}

function step(out: Leg, cycle: number, reach: number, lift: number, hip: number, lean: number) {
  const t = cycle - Math.floor(cycle);
  let i = 0;
  while (PATH[i + 1][0] < t) i++;
  const k = (t - PATH[i][0]) / (PATH[i + 1][0] - PATH[i][0]);
  const x = reach * sample(i, k, 1);
  const pitch = lift * sample(i, k, 3);
  const height = SOLE + lift * sample(i, k, 2);
  // Keep the sole above the floor as the ankle rolls over the ball of the foot.
  const floor = SOLE * Math.cos(pitch) + (pitch > 0 ? .08 : -.15) * Math.sin(pitch);
  const down = hip - Math.max(height, floor);
  const cos = (x * x + down * down - THIGH * THIGH - SHIN * SHIN) / (2 * THIGH * SHIN);
  const bend = Math.acos(Math.max(-.8, Math.min(.983, cos)));
  const thigh = Math.atan2(x, down) + Math.atan2(SHIN * Math.sin(bend), THIGH + SHIN * Math.cos(bend));
  out.thigh = thigh + lean * .35;
  out.knee = -bend;
  out.ankle = Math.max(-.52, Math.min(.73, pitch - thigh + bend));
}

/** Solve both legs from the same pelvis height, including impact compression. */
export function groundPose(o: Gait, phase: number, speed: number, forward: number, landing: number) {
  const pace = ss(speed, 0, 2.4), run = ss(speed, 3, MOVE.sprintSpeed * MOVE.knifeSpeed);
  const drive = pace * (.58 + .42 * clamp01(forward / Math.max(1, speed)));
  const lift = drive * (.37 + .63 * run);
  const reach = pace * strideLength(speed) / STRIDE;
  const swing = Math.sin(phase), weight = Math.cos(phase);
  o.height = .879 - .047 * pace - .016 * lift + (.031 * pace + .042 * lift) * swing * swing - landing * .145;
  o.lean = .085 * pace + .164 * lift + landing * .32;
  o.twist = -.12 * drive * swing;
  o.roll = -.032 * weight * drive;
  o.pump = Math.sin(phase + .39) * drive;
  const y = o.height - .05;
  step(o.left, phase / TAU - .5, reach, lift, y - .1 * o.roll, o.lean);
  step(o.right, phase / TAU, reach, lift, y + .1 * o.roll, o.lean);
}

function blendLeg(leg: Leg, target: Leg, k: number) {
  leg.thigh = mix(leg.thigh, target.thigh, k);
  leg.knee = mix(leg.knee, target.knee, k);
  leg.ankle = mix(leg.ankle, target.ankle, k);
}

const touchdown = newGait();

/** A continuous jump from extension to reach. Use vertical speed to locate
 * the apex so pads, low gravity and walking off an edge have the right timing. */
export function airPose(o: Gait, side: number, speed: number, vy: number, time: number, forward: number, dir: number, launched: boolean) {
  const lead = side > 0 ? o.left : o.right, trail = side > 0 ? o.right : o.left;
  const run = ss(speed, .4, MOVE.sprintSpeed);
  const drive = launched ? ss(time, 0, .16) : 0, follow = launched ? ss(time, .065, .345) : .45;
  const reach = ss(-vy, .2, 6.1), drop = ss(-vy, 7, 12);
  const rise = ss(vy, 0, 4), open = 1 - reach;
  const split = run * (1 - drop);
  lead.thigh = mix(.36 + .28 * split, .71 + drive * (.35 + .43 * split), open);
  lead.knee = mix(-.49, -.8 - .9 * drive, open);
  lead.ankle = .15 - .17 * open;
  trail.thigh = mix(.2 + .1 * split, .18 - .62 * split + follow * (.58 + .63 * split), open);
  trail.knee = mix(-.52 - .93 * split, -.35 - 1.67 * follow, open);
  trail.ankle = .18 - .38 * rise;
  o.height = .88 - .032 * drive + .01 * reach;
  o.lean = .11 + .16 * split + .065 * rise - .10 * reach - .09 * drop;
  o.twist = -side * (.046 + .112 * split) * (1 - .53 * reach);
  o.roll = side * (.025 + .04 * split) * open;
  o.pump = side * (.48 + .52 * split) * (.55 + .45 * drive) * (1 - .6 * reach);
  // Unfold towards the first support pose. A drop longer than a normal
  // jump opens the stance for balance instead of holding a sprint in midair.
  const contact = ss(-vy, 2.1, MOVE.jumpSpeed - 1) * (1 - drop);
  if (contact > 0) {
    groundPose(touchdown, contactPhase(side, dir), speed, forward, 0);
    blendLeg(o.left, touchdown.left, contact);
    blendLeg(o.right, touchdown.right, contact);
    o.height = mix(o.height, touchdown.height, contact);
    o.lean = mix(o.lean, touchdown.lean, contact);
    o.roll = mix(o.roll, touchdown.roll, contact);
    o.twist = mix(o.twist, touchdown.twist, contact);
    o.pump = mix(o.pump, touchdown.pump, contact);
  }
  if (drop > 0) {
    const balance = Math.sin(time * 6) * drop;
    lead.thigh += .22 * balance;
    trail.thigh -= .22 * balance;
    lead.knee -= .38 * drop + .23 * balance;
    trail.knee -= .38 * drop - .23 * balance;
    o.roll += .052 * balance;
  }
}
