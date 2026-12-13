import { describe, expect, it } from 'vitest';
import { MEV, MoveState, World } from '@vr/shared';
import { Move, MOVE_DUR, MoveHistory, movePose, moveWeight, trackMove, vaultPlant } from '../../apps/client/src/render/moves';
import { box, floor } from '../../packages/shared/test/helpers';
import { newPose } from '../../apps/client/src/render/emotes';

const dt = 1 / 60;
const air = (vy: number) => ({ state: MoveState.Air, vy, flags: 1 });
const ground = { state: MoveState.Ground, vy: 0, flags: 1 };

describe('runner animation', () => {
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
