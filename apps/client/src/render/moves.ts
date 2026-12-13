import { EmotePose } from './emotes';
import { ss, bell, seg, mix } from './anim';

/**
 * One-shot parkour moves layered over the runner's locomotion: takeoffs, flips, wall kicks,
 * landings, rolls, vaults and climbs. They are detected from the movement state every client
 * already receives (see PlayerViews), so remote runners and your own third-person body match.
 *
 * Same joint conventions as emotes.ts. Hand targets are in spine space; `arms` says how much the
 * pose takes each hand off the weapon (0 = keep holding it).
 */
export const enum Move { Jump, Flip, WallKick, Land, Roll, Vault, Climb }

export const MOVE_DUR: Record<Move, number> = {
  [Move.Jump]: 0.34, [Move.Flip]: 0.52, [Move.WallKick]: 0.46, [Move.Land]: 0.36,
  [Move.Roll]: 0.55, [Move.Vault]: 0.4, [Move.Climb]: 0.42,
};

export interface MoveRun {
  kind: Move;
  t: number;
  /** Jump: leading leg (±1). Flip: 1 front, -1 back. WallKick: spin direction. Vault: side the legs pass. */
  side: number;
  /** Land: impact strength 0..1. */
  amt: number;
}

export const MOVE_ARMS = { r: 0, l: 0 };

/** 0..1 blend of a move over the locomotion pose. */
export function moveWeight(m: MoveRun): number {
  const dur = MOVE_DUR[m.kind];
  if (m.kind === Move.Land) return landCurve(m.t) * Math.min(1, 0.45 + m.amt);
  const fadeIn = m.kind === Move.Roll || m.kind === Move.Flip || m.kind === Move.WallKick ? 0.03 : 0.05;
  const k = Math.max(0, Math.min(1, m.t / fadeIn, (dur - m.t) / 0.12));
  return k * k * (3 - 2 * k);
}

/** Fast compression, slower recovery. */
const landCurve = (t: number) => (t < 0.07 ? ss(t, 0, 0.07) : 1 - ss(t, 0.07, MOVE_DUR[Move.Land]));

function neutral(o: EmotePose) {
  o.hipsY = 0.92; o.hipsX = o.hipsZ = o.hipsYaw = 0; o.spineX = o.spineY = o.spineZ = 0; o.neckX = o.neckY = o.neckZ = 0;
  o.thighL = o.thighR = 0; o.kneeL = o.kneeR = -0.06; o.splayL = o.splayR = 0.02; o.foldL = o.foldR = 0;
  o.hR.set(0.27, 0.02, 0.02); o.hL.set(-0.27, 0.02, 0.02);
  o.pR.set(0.5, 0.3, 0.6); o.pL.set(-0.5, 0.3, 0.6);
  o.lift = o.flip = o.turn = o.roll = 0; o.pivot = 0.95; o.knife = null; o.knifeSpin = 0;
  MOVE_ARMS.r = MOVE_ARMS.l = 0;
}

/** Fill `o` with move `m`'s pose at its current time. */
export function movePose(m: MoveRun, o: EmotePose): EmotePose {
  neutral(o);
  const t = m.t, s = m.side;
  switch (m.kind) {
    case Move.Jump: {
      // drive one knee up, push off the other leg
      const lead = s > 0, drive = 1 - 0.35 * ss(t, 0.12, 0.34);
      const up = 1.15 * drive, upK = -1.5 * drive, push = -0.45 * drive, pushK = -0.3 - 0.5 * ss(t, 0.08, 0.3);
      o.thighL = lead ? up : push; o.kneeL = lead ? upK : pushK;
      o.thighR = lead ? push : up; o.kneeR = lead ? pushK : upK;
      o.hipsX = -0.06; o.spineX = -0.14; o.neckX = 0.12;
      break;
    }
    case Move.Flip: {
      // tucked flip about the middle of the body (front, or back when backpedalling)
      const tuck = bell(t, 0, 0.5);
      o.flip = -s * 2 * Math.PI * ss(t, 0.03, 0.46);
      o.pivot = 1.0;
      o.thighL = o.thighR = 0.4 + 1.45 * tuck; o.kneeL = o.kneeR = -0.3 - 1.95 * tuck;
      o.splayL = o.splayR = 0.02 + 0.1 * tuck;
      o.spineX = -0.5 * tuck; o.neckX = -0.3 * tuck; o.hipsX = -0.2 * tuck;
      break;
    }
    case Move.WallKick: {
      // kick off the wall into a corkscrew, knees pulled in
      const tuck = bell(t, 0, 0.42);
      o.turn = s * 2 * Math.PI * ss(t, 0.02, 0.42);
      o.roll = -s * 0.25 * tuck;
      o.thighL = 0.35 + 0.95 * tuck; o.thighR = 0.15 + 0.75 * tuck;
      o.kneeL = -0.4 - 1.3 * tuck; o.kneeR = -0.6 - 1.0 * tuck;
      o.spineX = -0.25 * tuck;
      break;
    }
    case Move.Land: {
      const a = Math.max(0.35, m.amt);
      o.hipsY = 0.92 - 0.42 * a;
      o.thighL = 1.05 * a + 0.1; o.thighR = 0.9 * a;
      o.kneeL = -0.06 - 1.95 * a; o.kneeR = -0.06 - 1.8 * a;
      o.splayL = o.splayR = 0.06 + 0.08 * a;
      o.hipsX = -0.22 * a; o.spineX = -0.5 * a; o.neckX = 0.38 * a;
      break;
    }
    case Move.Roll: {
      // shoulder-to-hip forward roll, balled up around its centre
      const tuck = ss(t, 0, 0.08) * (1 - ss(t, 0.42, 0.55));
      o.flip = -2 * Math.PI * ss(t, 0, 0.5);
      o.pivot = 0.6;
      o.hipsY = 0.92 - 0.3 * tuck;
      o.thighL = o.thighR = 1.9 * tuck; o.kneeL = o.kneeR = -0.06 - 2.3 * tuck;
      o.splayL = o.splayR = 0.06;
      o.hipsX = -0.3 * tuck; o.spineX = -0.75 * tuck; o.neckX = -0.55 * tuck;
      break;
    }
    case Move.Vault: {
      // speed vault: one hand plants on the obstacle, legs swing past the side, chest stays forward
      const plant = bell(t, 0, 0.36), p2 = plant * plant;
      o.lift = 0.3 * bell(t, 0, 0.38);
      o.hipsYaw = 0.95 * s * plant; o.spineY = -0.85 * s * plant;
      o.hipsZ = -0.55 * s * plant; o.roll = 0.3 * s * plant;
      o.thighL = o.thighR = 1.55 * plant; o.kneeL = -0.06 - 1.25 * plant; o.kneeR = -0.06 - 0.9 * plant;
      o.splayL = o.splayR = 0.02 + 0.12 * plant;
      o.hipsX = -0.1 * plant; o.spineX = -0.5 * plant; o.neckX = 0.25 * plant;
      // the hand on the side away from the legs takes the weight
      if (s > 0) { o.hL.set(-0.16, -0.14, -0.4); o.pL.set(-0.7, 0.4, 0.2); MOVE_ARMS.l = p2 > 0.05 ? Math.min(1, plant * 1.6) : 0; }
      else { o.hR.set(0.16, -0.14, -0.4); o.pR.set(0.7, 0.4, 0.2); MOVE_ARMS.r = p2 > 0.05 ? Math.min(1, plant * 1.6) : 0; }
      break;
    }
    case Move.Climb: {
      // reach the ledge, haul up, knee onto the top, push down to stand
      const reach = 1 - ss(t, 0.06, 0.2);
      const x = 0.21, y = mix(0.12, 1.02, reach), z = mix(-0.3, -0.34, reach);
      o.hR.set(x, y, z); o.hL.set(-x, y, z);
      o.pR.set(0.6, mix(0.7, 0.4, reach), 0.35); o.pL.set(-0.6, mix(0.7, 0.4, reach), 0.35);
      MOVE_ARMS.r = MOVE_ARMS.l = 1 - ss(t, 0.28, 0.42);
      const knee = bell(t, 0.04, 0.4);
      o.thighL = 1.55 * knee; o.kneeL = -0.06 - 1.9 * knee;
      o.thighR = 0.35 * bell(t, 0, 0.3) - 0.2 * seg(t, 0.2, 0.42); o.kneeR = -0.06 - 1.1 * bell(t, 0, 0.32);
      o.hipsY = 0.92 - 0.1 * knee;
      o.spineX = -0.55 * bell(t, 0.08, 0.42); o.hipsX = -0.2 * knee;
      o.neckX = 0.4 * reach;
      break;
    }
  }
  return o;
}
