import { MEV, MOVE, MoveState, NetPlayer, newTrace, Vec3, World } from '@vr/shared';
import { EmotePose } from './emotes';
import { takeoffSide } from './locomotion';
import { ss, bell, clamp01, mix } from './anim';

/** One-shot parkour moves layered over the runner's locomotion. */
export const enum Move { Jump, Flip, WallKick, Land, Roll, Vault, Climb }

export const MOVE_DUR: Record<Move, number> = {
  [Move.Jump]: 0.34, [Move.Flip]: 0.52, [Move.WallKick]: 0.46, [Move.Land]: 0.32,
  [Move.Roll]: 0.55, [Move.Vault]: 0.46, [Move.Climb]: 0.24,
};

export interface MoveRun {
  kind: Move;
  t: number;
  /** Leading leg, flip direction or direction away from the wall. */
  side: number;
  /** Landing strength. */
  amt: number;
  /** Fixed point on the top surface for the support hand. */
  plant?: Vec3;
  /** How close the runner was to the handhold at takeoff (0 far, 1 near). */
  close?: number;
  /** A thin rail leaves a drop after the push-off. */
  airborneExit?: boolean;
}

export interface LocalMotion {
  events: number;
  landSpeed: number;
  mantlePhase: number;
}

export interface MoveHistory {
  move?: MoveRun;
  prevState?: MoveState;
  prevVy?: number;
  impact?: number;
  wallSide?: number;
  lead?: number;
  phase?: number;
}

const point = { x: 0, y: 0, z: 0 };

/** Trace once on entry, first to the rail face, then down onto its top.
 * A narrow corner can miss the hand probe even when the player hull hit. */
export function vaultPlant(world: World, p: Pick<NetPlayer, 'x' | 'y' | 'z' | 'yaw'>): Vec3 | undefined {
  const x = -Math.sin(p.yaw), z = -Math.cos(p.yaw);
  const from = { x: p.x + z * .29, y: p.y + .15, z: p.z - x * .29 };
  const reach = MOVE.vaultReach + MOVE.radius + .12;
  const to = { x: from.x + x * reach, y: from.y, z: from.z + z * reach };
  const hit = world.trace(newTrace(), from, to, point, point);
  if (hit.startSolid || hit.fraction === 1) return;
  from.x = to.x = hit.end.x + x * .1;
  from.z = to.z = hit.end.z + z * .1;
  from.y = p.y + MOVE.vaultMaxHeight + .1;
  world.trace(hit, from, to, point, point);
  if (hit.startSolid || hit.fraction === 1 || hit.normal.y < MOVE.walkableNormal) return;
  hit.end.y += .05; // wrist above the palm
  return hit.end;
}

/** Use predicted events locally. Remote snapshots can skip the takeoff tick or show
 * zero velocity at the collision one frame before the state becomes grounded. */
export function trackMove(a: MoveHistory, p: Pick<NetPlayer, 'state' | 'vy' | 'flags'>, dt: number, fwd: number, right: number, local?: LocalMotion) {
  const state = p.state, prev = a.prevState, vy = a.prevVy ?? 0;
  a.prevState = state;
  a.prevVy = p.vy;
  const air = state === MoveState.Air, grounded = state === MoveState.Ground || state === MoveState.Slide;
  const events = local?.events ?? 0;
  const launched = local ? events & (MEV.JUMP | MEV.PAD | MEV.DOUBLE_JUMP | MEV.WALLJUMP)
    : prev !== undefined && p.vy > 2 && p.vy - vy > 2.5;
  const landed = local ? events & MEV.LAND : prev === MoveState.Air || prev === MoveState.WallRun;
  const start = (kind: Move, side = 1, amt = 1) => { a.move = { kind, t: 0, side, amt }; };
  if (state === MoveState.Mantle && prev !== state) {
    const vault = local ? events & MEV.VAULT : prev === MoveState.Ground;
    start(vault ? Move.Vault : Move.Climb);
  } else if (air && launched) {
    const wallJump = local ? events & MEV.WALLJUMP : prev === MoveState.WallRun;
    const doubleJump = local ? events & MEV.DOUBLE_JUMP : prev === MoveState.Air && p.vy < 9;
    if (wallJump) start(Move.WallKick, -(a.wallSide || (right > 0 ? -1 : 1)));
    else if (doubleJump) start(Move.Flip, fwd < -1.5 ? -1 : 1);
    else {
      a.lead = takeoffSide(a.phase ?? 0, Math.hypot(fwd, right), a.lead);
      start(Move.Jump, a.lead);
    }
  } else if (air && prev === MoveState.Ground && a.move?.kind !== Move.Vault) {
    a.lead = takeoffSide(a.phase ?? 0, Math.hypot(fwd, right), a.lead);
    a.move = undefined;
  } else if (grounded && landed) {
    const impact = local?.landSpeed ?? a.impact ?? 0;
    const rolled = local ? events & MEV.ROLL : impact > MOVE.fallSafeSpeed && (state === MoveState.Slide || (p.flags & 2));
    if (rolled) start(Move.Roll);
    else if (impact > 3 && state !== MoveState.Slide) start(Move.Land, a.lead, clamp01((impact - 3) / 12));
  }
  if (!air || launched) a.impact = 0;
  else if (p.vy < 0) a.impact = -p.vy;

  const m = a.move;
  if (!m) return;
  const dur = MOVE_DUR[m.kind];
  if (m.kind === Move.Vault) {
    // The hull can clear a low rail in 190 ms. Give the leg sweep its own
    // clock and let it finish over the far edge, even on a short approach.
    // A crate can support the hull for just a few ticks before the drop.
    if (air && (prev === MoveState.Mantle || m.t < dur - .09)) m.airborneExit = true;
    if (state === MoveState.Mantle) {
      const limit = local ? local.mantlePhase : .9;
      m.t = Math.max(m.t, Math.min(m.t + dt, dur * limit));
    } else {
      m.t += dt;
      const interrupted = m.airborneExit ? !air : !air && state !== MoveState.Ground;
      if (interrupted || (p.flags & 2) || m.t >= dur + (m.airborneExit ? .28 : .09)) a.move = undefined;
    }
  } else if (m.kind === Move.Climb) {
    if (state === MoveState.Mantle) m.t = local ? dur * local.mantlePhase : Math.min(dur * .9, m.t + dt);
    else m.t += dt * (m.t < dur * .85 ? 1.6 : 1);
    if (m.t >= dur + .1) a.move = undefined;
  } else {
    m.t += dt;
    if (m.t >= dur || state === MoveState.WallRun || (m.kind === Move.Jump && !air)) a.move = undefined;
  }
}

// Hand targets are in spine space. A weight of zero keeps that hand on the grip.
export const MOVE_ARMS = { r: 0, l: 0 };

export function moveWeight(m: MoveRun): number {
  const dur = MOVE_DUR[m.kind];
  if (m.kind === Move.Land) return ss(m.t, 0, .065) * (1 - ss(m.t, .065, dur)) * (.36 + .64 * m.amt);
  if (m.kind === Move.Vault) {
    const release = m.airborneExit ? ss(m.t, dur + .12, dur + .28) : ss(m.t, dur - .09, dur + .09);
    return ss(m.t, 0, .095 - .031 * (m.close ?? 0)) * (1 - release);
  }
  if (m.kind === Move.Climb) return ss(m.t, 0, dur * .2) * (1 - ss(m.t, dur * .85, dur + .1));
  return ss(m.t, 0, .055) * (1 - ss(m.t, dur - .11, dur));
}

function neutral(o: EmotePose) {
  o.hipsY = 0.92; o.hipsX = o.hipsZ = o.hipsYaw = 0; o.spineX = o.spineY = o.spineZ = 0; o.neckX = o.neckY = o.neckZ = 0;
  o.thighL = o.thighR = 0; o.kneeL = o.kneeR = -0.06; o.splayL = o.splayR = 0.02; o.foldL = o.foldR = 0;
  o.hR.set(0.27, 0.02, 0.02); o.hL.set(-0.27, 0.02, 0.02);
  o.pR.set(0.5, 0.3, 0.6); o.pL.set(-0.5, 0.3, 0.6);
  o.lift = o.flip = o.turn = o.roll = 0; o.pivot = 0.95; o.knife = null; o.knifeSpin = 0;
  MOVE_ARMS.r = MOVE_ARMS.l = 0;
}

/** Full-body stunts. Ordinary jumps and landings stay on the locomotion rig. */
export function movePose(m: MoveRun, o: EmotePose): EmotePose {
  neutral(o);
  const t = m.t, s = m.side;
  switch (m.kind) {
    case Move.Flip: {
      // Gather the knees before the fastest part of the rotation, open to spot the landing.
      const tuck = ss(t, .025, .17) * (1 - ss(t, .31, .48));
      o.flip = -s * 2 * Math.PI * ss(t, .045, .46);
      o.pivot = 1.04;
      o.thighL = .62 + 1.57 * tuck; o.thighR = .24 + 1.86 * tuck;
      o.kneeL = -.7 - 1.57 * tuck; o.kneeR = -.42 - 1.84 * tuck;
      o.splayL = o.splayR = .06 + .1 * tuck;
      o.spineX = -.42 * tuck; o.neckX = -.36 * tuck + .18 * s * bell(t, .32, .5);
      o.hipsX = -.14 * tuck;
      o.hL.set(-.26, .05, -.32); o.hR.set(.26, .05, -.32);
      MOVE_ARMS.l = MOVE_ARMS.r = ss(t, 0, .1) * (1 - ss(t, .36, .47));
      break;
    }
    case Move.WallKick: {
      // The wall-side leg extends against the wall, then folds into the spin.
      const tuck = ss(t, .05, .18) * (1 - ss(t, .26, .44));
      const drive = 1.21 + .45 * tuck, kick = -.32 + 1.41 * tuck;
      const heel = -.22 - 1.48 * tuck;
      o.turn = s * 2 * Math.PI * ss(t, .055, .415);
      o.roll = -s * (.32 * bell(t, 0, .42) + .16 * tuck);
      o.thighL = s > 0 ? kick : drive; o.thighR = s > 0 ? drive : kick;
      o.kneeL = s > 0 ? heel : -1.58; o.kneeR = s > 0 ? -1.58 : heel;
      o.splayL = s > 0 ? .42 * (1 - tuck) : .1; o.splayR = s > 0 ? .1 : .42 * (1 - tuck);
      o.spineX = -.15 - .23 * tuck; o.neckY = s * .45 * Math.sin(2 * Math.PI * t / MOVE_DUR[m.kind]);
      o.hL.set(-.69 + .4 * tuck, .36, -.22); MOVE_ARMS.l = 1;
      break;
    }
    case Move.Roll: {
      // Reach, tuck the chin over one shoulder, then open into a low slide.
      const tuck = ss(t, 0, .105) * (1 - ss(t, .36, .51));
      const shoulder = bell(t, .035, .46);
      o.flip = -2 * Math.PI * ss(t, .04, .465);
      o.roll = .48 * shoulder; o.turn = -.24 * shoulder;
      o.pivot = .58;
      // The ground contact travels from boots to shoulder, back and hips.
      // Raise the pelvis over the helmet, then settle it before extending the legs.
      o.lift = -.12 * bell(t, .04, .135)
        + .34 * ss(t, .128, .19) * (1 - ss(t, .195, .255))
        - .4 * ss(t, .235, .305) * (1 - ss(t, .385, .475));
      o.hipsY = .53 + .06 * tuck;
      o.thighL = 1.32 + .88 * tuck; o.thighR = 1.35 + .75 * tuck;
      o.kneeL = -.35 - 2 * tuck; o.kneeR = -2.44 + .08 * tuck;
      o.splayL = o.splayR = .14;
      o.hipsX = -.22 * tuck; o.spineX = -.87 * tuck - .2;
      o.neckX = -.72 * tuck; o.neckY = -.5 * shoulder;
      o.hL.set(-.33, .06, -.35); o.hR.set(.3, .18, -.4);
      MOVE_ARMS.r = MOVE_ARMS.l = 1;
      break;
    }
    case Move.Vault: {
      // Dive over the support arm. The outside heel whips up first, then the
      // inside knee threads under the chest and opens into the landing stride.
      const u = t / MOVE_DUR[m.kind];
      // Bring the shoulder over the plant sooner on a close approach. Leave
      // the tuck and extension on the longer clock, even after hand release.
      const close = m.close ?? 0;
      const reach = u + .21 * close * ss(u, 0, .18) * (1 - ss(u, .44, .98));
      const dive = ss(reach, .06, .46) * (1 - ss(reach, .5, .96));
      const bank = ss(reach, .03, .34) * (1 - ss(reach, .47, .92));
      const sweep = ss(reach, .07, .46) * (1 - ss(u, .60, .99));
      const thread = ss(u, .17, .61);
      const stride = ss(u, .60, .99);
      o.lift = -(.34 + .07 * close) * ss(reach, 0, .33) * (1 - ss(reach, .5, 1));
      o.pivot = o.hipsY;
      o.hipsX = -.21 - .81 * dive; o.spineX = -.28 - .13 * dive;
      o.roll = .56 * bank; o.hipsZ = .22 * bank;
      o.spineY = .24 * bank - .54 * thread * (1 - stride);
      o.neckX = .26 + .56 * dive; o.neckZ = -.45 * bank;

      o.thighR = -.14 + .44 * sweep + .36 * stride;
      o.kneeR = -.32 + .09 * sweep - .58 * bell(u, .16, .51) - 1.53 * ss(u, .56, .87);
      o.splayR = .1 + .44 * sweep;
      o.thighL = .06 + 2.4 * thread - 1.3 * stride;
      o.kneeL = -.27 - 2.08 * ss(u, .14, .57) + 1.94 * stride;
      o.splayL = .05 - .38 * sweep; o.foldL = .36 * sweep;
      if (m.airborneExit) {
        // Reach down with the left foot and let the trailing heel unfold.
        const drop = ss(t - MOVE_DUR[m.kind], -.04, .23);
        o.thighL -= .68 * drop; o.kneeL += .18 * drop;
        o.thighR -= .48 * drop; o.kneeR += 1.08 * drop;
        o.hipsX += .1 * drop; o.spineX += .09 * drop;
      }

      // Wind the free arm back and cast it forward as the planted hand releases.
      const swing = ss(u, .22, .66);
      o.hR.set(.53 + .22 * bank - .13 * swing, .16 + .47 * swing - .39 * stride, .13 - .65 * swing);
      o.pR.set(.87, .5, .44);
      o.hL.set(-.34, .46 - .46 * swing, -.54 + .76 * ss(reach, .35, .85));
      o.pL.set(-.68, .18, .16);
      MOVE_ARMS.r = 1 - ss(u, .67, 1.02);
      MOVE_ARMS.l = 1 - ss(reach, .62, 1.03);
      break;
    }
    case Move.Climb: {
      // Pull down past the chest while the leading knee comes up over the lip.
      const u = t / MOVE_DUR[m.kind];
      const pull = ss(u, .02, .48);
      const knee = ss(u, .15, .55) * (1 - ss(u, .68, 1.16));
      const y = .51 - .56 * pull, z = -.48 + .5 * ss(u, .5, .82);
      o.hR.set(.28, y, z); o.hL.set(-.28, y, z);
      o.pR.set(.58, .25, .28); o.pL.set(-.58, .25, .28);
      MOVE_ARMS.l = 1 - ss(u, .55, .84); MOVE_ARMS.r = 1 - ss(u, .66, .96);
      o.thighL = .18 + 1.97 * knee; o.kneeL = -.6 - 1.55 * knee;
      o.splayL = .08 + .32 * bell(u, .12, .77);
      o.thighR = -.35 + 1.28 * ss(u, .67, 1.08); o.kneeR = -.48 - 1.65 * bell(u, .12, 1.22);
      o.hipsY = .92 - .51 * knee;
      o.spineX = -.29 - .64 * knee; o.hipsX = -.15 * knee;
      o.neckX = .23 + .48 * knee;
      break;
    }
  }
  return o;
}
