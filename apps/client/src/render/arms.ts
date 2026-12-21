import * as THREE from 'three';
import { MOVE, MoveState } from '@vr/shared';
import { ss } from './anim';
import type { EmotePose } from './emotes';

// Named pivots on the Blender runner. Distances are in metres, with -Z forward.
const UP_LEN = .28, DOWN = new THREE.Vector3(0, -1, 0);
export const FORE_LEN = .30;
export const GUN_POS = new THREE.Vector3(.1, .4, -.3);
export const HAND_R = new THREE.Vector3(.03, -.1, .1);
const HAND_L = new THREE.Vector3(-.01, -.05, -.17), HAND_LP = new THREE.Vector3(-.03, -.1, .06);
const POLE_R = new THREE.Vector3(.6, -.2, .2), POLE_L = new THREE.Vector3(-.6, -.5, 0), POLE_LP = new THREE.Vector3(-.5, -.4, .1);

// When the right hand carries the knife, the left elbow folds behind the shoulder.
const KNIFE_POLE = new THREE.Vector3(.44, .22, .64);
const FREE_POLE = new THREE.Vector3(-.44, .22, .64);
export const FREE_REST = new THREE.Vector3(-.30, -.065, -.075);
const goal = new THREE.Vector3();

/** Spine-space wrist arc fitted to the runner's back, passing and forward poses. */
export function moveFreeHand(hand: THREE.Vector3, state: MoveState, phase: number, speed: number, lateral: number, crouched: boolean, dt: number, pump?: number) {
  let follow = 14;
  if (state === MoveState.Ground) {
    // Match the right thigh. Shorten the stroke sideways and stay clear of a raised knee.
    const sideways = Math.abs(lateral) / Math.max(speed, 1);
    const drive = pump === undefined ? -Math.sin(phase) * (1 - .45 * sideways) : -pump;
    const pace = ss(speed, .4, MOVE.walkSpeed);
    // Settle gently at rest. At speed, match the thigh's easing across frame rates.
    follow = 12 + 8 * pace;
    if (crouched) {
      goal.set(-.35 + .025 * drive * pace, .045 + pace * (.075 * drive + .065 * drive * drive), -.16 - .24 * pace * drive);
    } else {
      const sprint = ss(speed, MOVE.walkSpeed * MOVE.knifeSpeed, MOVE.sprintSpeed * MOVE.knifeSpeed);
      // The wrist dips beside the belt and lifts towards the chest on the forward swing.
      goal.set(
        -.012 + .064 * drive - .046 * sideways,
        .075 + .115 * drive + .119 * drive * drive,
        -.053 - .307 * drive + .043 * drive * drive
      ).multiplyScalar(pace).add(FREE_REST);
      goal.y += sprint * (.065 + .066 * drive);
      goal.z -= .042 * sprint * drive;
    }
  } else if (state === MoveState.Slide) goal.set(-.5, .05, .12);
  else if (state === MoveState.WallRun) goal.set(-.42, .35, -.1);
  else if (state === MoveState.Air) {
    const d = pump ?? 0;
    goal.set(-.395 - .035 * d, .155 - .136 * d + .09 * d * d, -.135 + .38 * d);
    follow = 24;
  }
  else goal.copy(FREE_REST);
  hand.lerp(goal, pump === undefined ? Math.min(1, dt * follow) : 1 - Math.exp(-dt * follow * 1.65));
}

/** Use less travel on the knife side. Keep the blade outboard and move
 * its grip with the wrist so the runner can go directly into a slash. */
export function carryKnife(gun: THREE.Object3D, pump: number, weight: number) {
  gun.position.x += weight * (.075 - .037 * pump);
  gun.position.y += weight * (-.129 + .108 * pump + .089 * pump * pump);
  gun.position.z += weight * (.105 - .223 * pump);
  gun.rotation.x += weight * (.22 * pump - .16);
  gun.rotation.z -= weight * .19;
}

const d = new THREE.Vector3(), poleDir = new THREE.Vector3(), elbow = new THREE.Vector3(), inv = new THREE.Quaternion();
/** Solve the two rigid links in spine space, directing the elbow towards the pole. */
function solveArm(sh: THREE.Object3D, el: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3) {
  const shoulder = sh.position;
  d.subVectors(target, shoulder);
  const reach = THREE.MathUtils.clamp(d.length(), Math.abs(UP_LEN - FORE_LEN) + .005, UP_LEN + FORE_LEN - .005);
  d.normalize();
  const cosA = (UP_LEN * UP_LEN + reach * reach - FORE_LEN * FORE_LEN) / (2 * UP_LEN * reach);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  poleDir.subVectors(pole, shoulder);
  poleDir.addScaledVector(d, -poleDir.dot(d)).normalize();
  elbow.copy(shoulder).addScaledVector(d, UP_LEN * cosA).addScaledVector(poleDir, UP_LEN * sinA);
  sh.quaternion.setFromUnitVectors(DOWN, poleDir.subVectors(elbow, shoulder).normalize());
  inv.copy(sh.quaternion).invert();
  d.multiplyScalar(reach).add(shoulder).sub(elbow).normalize().applyQuaternion(inv);
  el.quaternion.setFromUnitVectors(DOWN, d);
}

const r = new THREE.Vector3(), l = new THREE.Vector3(), pr = new THREE.Vector3(), pl = new THREE.Vector3();
/** Follow the grip or free wrist, then blend in any authored parkour or emote targets. */
export function poseArms(P: Record<string, THREE.Object3D>, pistol: boolean, E: EmotePose | null = null, w = 0, wL = w, freeL: THREE.Vector3 | null = null, carry = 0) {
  const g = P.gun;
  r.copy(HAND_R).applyEuler(g.rotation).add(g.position);
  pr.copy(POLE_R).lerp(KNIFE_POLE, carry);
  if (freeL) {
    l.copy(freeL);
    pl.copy(FREE_POLE);
  } else {
    l.copy(pistol ? HAND_LP : HAND_L).applyEuler(g.rotation).add(g.position);
    pl.copy(pistol ? POLE_LP : POLE_L);
  }
  if (E && w > 0) { r.lerp(E.hR, w); pr.lerp(E.pR, w); }
  if (E && wL > 0) { l.lerp(E.hL, wL); pl.lerp(E.pL, wL); }
  solveArm(P.shR, P.elR, r, pr);
  solveArm(P.shL, P.elL, l, pl);
}
