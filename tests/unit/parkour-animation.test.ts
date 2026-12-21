import { describe, expect, it } from 'vitest';
import { Object3D, Vector3 } from 'three';
import { FORE_LEN, FREE_REST, moveFreeHand, poseArms } from '../../apps/client/src/render/arms';
import { airPose, contactPhase, groundPose, newGait, SHIN, strideLength } from '../../apps/client/src/render/locomotion';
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

  it.each([30, 60, 144])('plants each sprint step and rolls off the toe at %i fps', fps => {
    const pose = newGait();
    for (const speed of [MOVE.sprintSpeed, MOVE.sprintSpeed * MOVE.knifeSpeed]) {
      const rate = 2 * Math.PI * speed / strideLength(speed);
      const offsets: number[] = [];
      let lift = 0, back = 0, front = 0;
      for (let i = 0; i < fps; i++) {
        const phase = i * rate / fps;
        groundPose(pose, phase, speed, speed, 0);
        const leg = pose.right;
        const thigh = leg.thigh - pose.lean * .35, shin = thigh + leg.knee;
        const pitch = shin + leg.ankle;
        const ankleY = pose.height - .05 + .1 * pose.roll - .43 * Math.cos(thigh) - SHIN * Math.cos(shin);
        const sole = ankleY - .07 * Math.cos(pitch) + Math.min(-.08 * Math.sin(pitch), .15 * Math.sin(pitch));
        expect(sole).toBeGreaterThan(-.003);
        lift = Math.max(lift, sole);
        back = Math.min(back, thigh); front = Math.max(front, thigh);
        if (phase < .36 || phase > 2 * Math.PI - .36 && phase < 2 * Math.PI) {
          const t = (phase < .36 ? phase : phase - 2 * Math.PI) / rate;
          offsets.push(speed * t + .43 * Math.sin(thigh) + SHIN * Math.sin(shin));
        }
      }
      expect(offsets.length).toBeGreaterThan(1);
      expect(Math.max(...offsets) - Math.min(...offsets)).toBeLessThan(.015);
      expect(back).toBeLessThan(-.32);
      expect(front).toBeGreaterThan(1);
      expect(lift).toBeGreaterThan(.15);
    }
  });

  it.each([1, -1])('drives the free knee and lands on the same foot for lead %i', side => {
    const speed = MOVE.sprintSpeed * MOVE.knifeSpeed;
    for (const local of [undefined, { events: MEV.JUMP, landSpeed: 0, mantlePhase: 0 }]) {
      const a: MoveHistory = { phase: side > 0 ? 0 : Math.PI, prevState: MoveState.Ground };
      trackMove(a, air(MOVE.jumpSpeed), dt, speed, 0, local);
      expect(a.lead).toBe(side);
      const pose = newGait(), landing = newGait();
      airPose(pose, a.lead!, speed, 3.2, .17, speed, 1, true);
      expect((pose.left.thigh - pose.right.thigh) * side).toBeGreaterThan(1);
      expect(pose.pump * side).toBeGreaterThan(.8);
      airPose(pose, side, speed, -6.2, .64, speed, 1, true);
      groundPose(landing, contactPhase(side, 1), speed, speed, 0);
      for (const leg of ['left', 'right'] as const) {
        expect(pose[leg].thigh).toBeCloseTo(landing[leg].thigh);
        expect(pose[leg].knee).toBeCloseTo(landing[leg].knee);
        expect(pose[leg].ankle).toBeCloseTo(landing[leg].ankle);
      }
    }
  });

  it('absorbs a standing landing and keeps the feet at floor level', () => {
    const pose = newGait();
    const m = { kind: Move.Land, t: 0, side: 1, amt: .5 };
    const heights = [0, .065, MOVE_DUR[Move.Land]].map(t => {
      groundPose(pose, .7, 0, 0, moveWeight({ ...m, t }));
      const { thigh, knee, ankle } = pose.left;
      const hip = thigh - .35 * pose.lean;
      expect(hip + knee + ankle).toBeCloseTo(0, 2);
      expect(pose.height - .05 - .43 * Math.cos(hip) - SHIN * Math.cos(hip + knee)).toBeCloseTo(.07, 3);
      return pose.height;
    });
    expect(heights[0] - heights[1]).toBeGreaterThan(.08);
    expect(heights[2]).toBeCloseTo(heights[0]);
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

  it('keeps high climbs synchronized to the ledge', () => {
    const a: MoveHistory = {};
    for (const phase of [0, .5, .95]) {
      trackMove(a, { ...ground, state: MoveState.Mantle }, dt, 0, 0,
        { events: phase === 0 ? MEV.MANTLE : 0, landSpeed: 0, mantlePhase: phase });
      expect(a.move?.kind).toBe(Move.Climb);
      expect(a.move?.t).toBeCloseTo(MOVE_DUR[Move.Climb] * phase);
      if (phase === .5) expect(moveWeight(a.move!)).toBe(1);
    }
    for (let i = 0; i < 9; i++) trackMove(a, ground, dt, 6, 0);
    expect(a.move).toBeUndefined();
  });

  it.each([30, 60, 144])('finishes the vault sweep after a 190 ms crossing at %i fps', fps => {
    const step = 1 / fps, pose = newPose();
    for (const local of [true, false]) {
      const a: MoveHistory = { prevState: MoveState.Ground };
      let previous = 0, thigh = 0, tuck = 0;
      for (let i = 0; i <= .6 * fps; i++) {
        const time = i / fps, crossing = time < .19;
        trackMove(a, crossing ? { ...ground, state: MoveState.Mantle } : ground, step, 8, 0,
          local ? { events: i === 0 ? MEV.VAULT : 0, landSpeed: 0, mantlePhase: crossing ? time / .19 : 0 } : undefined);
        if (time < .5) expect(a.move?.kind).toBe(Move.Vault);
        if (!a.move) continue;
        expect(a.move.t).toBeGreaterThanOrEqual(previous);
        expect(a.move.t - previous).toBeLessThanOrEqual(step + 1e-8);
        previous = a.move.t;
        movePose(a.move, pose);
        expect(Math.abs(pose.thighL - thigh)).toBeLessThan(20 * step);
        thigh = pose.thighL;
        if (thigh > 1.8 && moveWeight(a.move) > .9) tuck += step;
        if (i === Math.round(.28 * fps)) expect(thigh).toBeGreaterThan(1.8);
      }
      expect(tuck).toBeGreaterThan(.11);
      expect(a.move).toBeUndefined();
    }
  });

  it('yields the vault recovery to a jump, crouch or slide but follows a drop off a crate', () => {
    const recovery = () => {
      const a: MoveHistory = { prevState: MoveState.Ground };
      for (let i = 0; i < 12; i++) trackMove(a, { ...ground, state: MoveState.Mantle }, dt, 8, 0);
      trackMove(a, ground, dt, 8, 0);
      expect(a.move?.kind).toBe(Move.Vault);
      return a;
    };
    const jump = recovery();
    trackMove(jump, air(MOVE.jumpSpeed), dt, 8, 0, { events: MEV.JUMP, landSpeed: 0, mantlePhase: 0 });
    expect(jump.move?.kind).toBe(Move.Jump);
    for (const state of [MoveState.Ground, MoveState.Slide]) {
      const crouch = recovery();
      trackMove(crouch, { ...ground, state, flags: 3 }, dt, 8, 0);
      expect(crouch.move).toBeUndefined();
    }
    const drop = recovery();
    for (let i = 0; i < 21; i++) trackMove(drop, air(-i / 3), dt, 8, 0);
    expect(drop.move?.kind).toBe(Move.Vault);
    expect(moveWeight(drop.move!)).toBe(1);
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
    for (let i = 0; i < 18; i++) {
      trackMove(a, { ...ground, state: MoveState.Mantle }, dt, 8, 0,
        { events: i === 0 ? MEV.VAULT : 0, landSpeed: 0, mantlePhase: i / 18 });
    }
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
