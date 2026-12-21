import { describe, expect, it } from 'vitest';
import { Object3D, Vector3 } from 'three';
import { FORE_LEN, FREE_REST, moveFreeHand, poseArms } from '../../apps/client/src/render/arms';
import { MEV, MOVE, MoveState, World } from '@vr/shared';
import { Move, MOVE_DUR, MoveHistory, movePose, moveWeight, trackMove, vaultPlant } from '../../apps/client/src/render/moves';
import { box, floor } from '../../packages/shared/test/helpers';
import { newPose } from '../../apps/client/src/render/emotes';

const dt = 1 / 60;
const air = (vy: number) => ({ state: MoveState.Air, vy, flags: 1 });
const ground = { state: MoveState.Ground, vy: 0, flags: 1 };

describe('runner animation', () => {
  it.each([30, 60, 144])('keeps the knife hand opposite the left knee and the elbow tucked at %i fps', fps => {
    // Match the spine-local pivot offsets of runner.glb.
    const shL = new Object3D(), elL = new Object3D();
    shL.position.set(-.245, .47, 0);
    elL.position.y = -.28;
    shL.add(elL);
    const parts = { shL, elL, shR: new Object3D(), elR: new Object3D(), gun: new Object3D() };
    parts.shR.position.set(.245, .47, 0);
    const step = 1 / fps;
    for (const speed of [MOVE.walkSpeed, MOVE.sprintSpeed].map(v => v * MOVE.knifeSpeed)) {
      const hand = FREE_REST.clone();
      let leg = 0, back = 0, front = 0, flare = 0, miss = 0;
      for (let i = 0; i < fps * 2; i++) {
        const phase = i * step * 2 * Math.PI * (.9 + speed * .18);
        leg += (Math.sin(phase) - leg) * Math.min(1, step * 20);
        moveFreeHand(hand, MoveState.Ground, phase, speed, 0, false, step);
        poseArms(parts, false, null, 0, 0, hand);
        const elbow = elL.getWorldPosition(new Vector3());
        const wrist = elL.localToWorld(new Vector3(0, -FORE_LEN, 0));
        miss = Math.max(miss, wrist.distanceTo(hand));
        flare = Math.max(flare, Math.abs(elbow.x - shL.position.x));
        if (leg > .65) back = Math.max(back, wrist.z);
        if (leg < -.65) front = Math.min(front, wrist.z);
      }
      expect(miss).toBeLessThan(1e-5);
      expect(flare).toBeLessThan(.12);
      expect(back).toBeGreaterThan(.1);
      expect(front).toBeLessThan(-.3);
    }
  });

  it('shortens the swing when strafing and settles beside the hip on stopping', () => {
    const hand = FREE_REST.clone(), side = FREE_REST.clone();
    for (let i = 0; i < 30; i++) {
      moveFreeHand(hand, MoveState.Ground, -Math.PI / 2, MOVE.walkSpeed, 0, false, dt);
      moveFreeHand(side, MoveState.Ground, -Math.PI / 2, MOVE.walkSpeed, MOVE.walkSpeed, false, dt);
    }
    expect(side.z).toBeGreaterThan(hand.z + .08);
    expect(side.x).toBeLessThan(hand.x);
    const start = hand.clone();
    moveFreeHand(hand, MoveState.Ground, 1, 0, 0, false, dt);
    expect(hand.distanceTo(start)).toBeLessThan(.1);
    for (let i = 1; i < 30; i++) moveFreeHand(hand, MoveState.Ground, 1, 0, 0, false, dt);
    expect(hand.distanceTo(FREE_REST)).toBeLessThan(.001);
  });

  it('uses the local double jump event even when the runner is still rising', () => {
    const a: MoveHistory = {};
    trackMove(a, air(5.8), dt, 6, 0);
    trackMove(a, air(6), dt, -4, 0, { events: MEV.DOUBLE_JUMP, landSpeed: 0, mantlePhase: 0 });
    expect(a.move).toMatchObject({ kind: Move.Flip, side: -1 });
    trackMove(a, { ...ground, state: MoveState.WallRun }, dt, 6, 0);
    expect(a.move).toBeUndefined();
  });

  it('preserves remote fall speed through a zero-velocity collision without starting a flip', () => {
    const a: MoveHistory = {};
    trackMove(a, air(-19), dt, 7, 0);
    trackMove(a, air(0), dt, 7, 0);
    expect(a.move).toBeUndefined();
    trackMove(a, { ...ground, state: MoveState.Slide, flags: 3 }, dt, 7, 0);
    expect(a.move?.kind).toBe(Move.Roll);
  });

  it('uses actual landing speed and rolls only on a predicted roll event', () => {
    const a: MoveHistory = {};
    trackMove(a, air(-19), dt, 0, 0);
    trackMove(a, { ...ground, flags: 3 }, dt, 0, 0, { events: MEV.LAND, landSpeed: 9, mantlePhase: 0 });
    expect(a.move).toMatchObject({ kind: Move.Land, amt: .5 });
  });

  it.each([[MEV.VAULT, Move.Vault], [MEV.MANTLE, Move.Climb]])('matches ledge progress for event %i', (event, kind) => {
    const a: MoveHistory = {};
    for (const phase of [0, .5, .95]) {
      trackMove(a, { ...ground, state: MoveState.Mantle }, dt, 0, 0,
        { events: phase === 0 ? event : 0, landSpeed: 0, mantlePhase: phase });
      expect(a.move?.kind).toBe(kind);
      expect(a.move?.t).toBeCloseTo(MOVE_DUR[kind] * phase);
      if (phase === .5) expect(moveWeight(a.move!)).toBe(1);
    }
    for (let i = 0; i < 9; i++) trackMove(a, ground, dt, 6, 0);
    expect(a.move).toBeUndefined();
  });

  it('plants the left hand just inside the top edge, including on a rotated approach', () => {
    const world = new World([floor(), box(0, 0, -2, 4, 1, .8), box(-2, 0, 0, .8, .8, 3)]);
    const from = { x: 0, y: 0, z: 0, yaw: 0 };
    const forward = vaultPlant(world, from)!;
    expect(forward.x).toBeLessThan(0);
    expect(forward.y).toBeCloseTo(1.05);
    expect(forward.z).toBeCloseTo(-1.7);
    const left = vaultPlant(world, { ...from, yaw: Math.PI / 2 })!;
    expect(left.x).toBeCloseTo(-1.7);
    expect(left.z).toBeGreaterThan(0);
    expect(left.y).toBeCloseTo(.85);
    expect(vaultPlant(world, { ...from, yaw: Math.PI })).toBeUndefined();
  });

  it('sweeps the outside leg before driving the inside knee through and extending to land', () => {
    const pose = (u: number) => movePose({ kind: Move.Vault, side: 1, amt: 1, t: u * MOVE_DUR[Move.Vault] }, newPose());
    const reach = pose(.3), cross = pose(.58), exit = pose(.95);
    expect(reach.hR.z).toBeGreaterThan(0);
    expect(cross.hR.z).toBeLessThan(0);
    expect(cross.hipsX + cross.spineX).toBeLessThan(-1.3);
    expect(cross.splayR).toBeGreaterThan(.45);
    expect(cross.thighL - cross.thighR).toBeGreaterThan(1.8);
    expect(cross.kneeL).toBeLessThan(-2);
    expect(exit.kneeL).toBeGreaterThan(-.6);
    expect(exit.kneeR).toBeLessThan(-1.4);
  });

  it('carries the left foot through the drop after a rail, then yields to the landing', () => {
    const a: MoveHistory = { prevState: MoveState.Ground };
    trackMove(a, { ...ground, state: MoveState.Mantle }, dt, 0, 0,
      { events: MEV.VAULT, landSpeed: 0, mantlePhase: .98 });
    for (let i = 0; i < 16; i++) trackMove(a, air(-i / 3), dt, 8, 0);
    expect(a.move?.kind).toBe(Move.Vault);
    expect(moveWeight(a.move!)).toBe(1);
    const drop = movePose(a.move!, newPose());
    expect(drop.thighL).toBeGreaterThan(drop.thighR);
    expect(drop.kneeL).toBeGreaterThan(drop.kneeR);
    trackMove(a, ground, dt, 8, 0);
    expect(a.move?.kind).toBe(Move.Land);
  });

  it('mirrors the push leg and spin when kicking off opposite walls', () => {
    const kick = (wallSide: number) => {
      const a: MoveHistory = { prevState: MoveState.WallRun, wallSide };
      trackMove(a, air(6), .09, 8, 0);
      expect(a.move?.kind).toBe(Move.WallKick);
      return movePose(a.move!, newPose());
    };
    const left = kick(-1), right = kick(1);
    expect(left.thighL).toBeLessThan(left.thighR);
    expect(left.thighL).toBe(right.thighR);
    expect(left.turn).toBe(-right.turn);
  });
});
