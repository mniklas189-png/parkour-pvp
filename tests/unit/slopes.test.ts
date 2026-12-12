import { expect, it } from 'vitest';
import { MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { BTN, MAPS, World, movePlayer, newPlayerMove } from '@vr/shared';
import { buildMapMeshes } from '../../apps/client/src/render/mapMesh';

it('every authored slope has a visible top at its collision height', () => {
  const mat = new MeshBasicMaterial();
  const materials = { get: () => mat, def: () => ({ tex: 'plain' as const, color: '#ffffff', scale: 1 }), dispose() {} };
  const ray = new Raycaster();
  for (const map of Object.values(MAPS)) {
    const ramps = map.brushes.filter(b => b.shape === 'ramp');
    for (const [i, ramp] of ramps.entries()) {
      const single = { ...map, id: map.id + '-test-' + i, brushes: [ramp] };
      const mesh = buildMapMeshes(single, new World(single.brushes), materials, false);
      const [x,y,z] = ramp.p, h = ramp.s[1], yaw = (ramp.yaw ?? 0) * Math.PI / 180;
      for (const u of [.25, .75]) {
        const d = (u - .5) * ramp.s[2];
        ray.set(new Vector3(x + d*Math.sin(yaw), y+h+1, z + d*Math.cos(yaw)), new Vector3(0,-1,0));
        const hit = ray.intersectObject(mesh)[0];
        expect(hit?.point.y, single.id).toBeCloseTo(y + u*h, 4);
        expect(hit.face!.normal.y).toBeGreaterThan(0);
      }
    }
  }
});

const world = new World(MAPS.afterglow.brushes);
function run(z: number, y: number, yaw: number, ticks: number, jump = false) {
  const player = newPlayerMove();
  Object.assign(player.pos, { x: 14, y: y+.01, z });
  for (let i=0; i<ticks; i++) {
    const jumping = jump && i === ticks-1;
    movePlayer(world, player, { fwd: 1, right: 0, yaw, pitch: 0, buttons: BTN.SPRINT | (jumping ? BTN.JUMP : 0) }, 1/60);
    if (!jumping) expect(player.grounded, 'tick ' + i).toBe(true);
  }
  return player;
}

it('keeps runners on the Afterglow ramps through the crest and descent', () => {
  const up = run(21.6, 0, 0, 72);
  expect(up.pos.z).toBeLessThan(14);
  expect(up.pos.y).toBeCloseTo(4, 2);
  expect(up.vel.y).toBeCloseTo(0);
  const down = run(13, 4, Math.PI, 72);
  expect(down.pos.z).toBeGreaterThan(21);
  expect(down.pos.y).toBeCloseTo(0, 2);
});

it('still allows a deliberate jump on a ramp', () => {
  const jump = run(21.6, 0, 0, 30, true);
  expect(jump.grounded).toBe(false);
  expect(jump.vel.y).toBeGreaterThan(5);
});

it('each Event Horizon pad carries a stationary runner onto its destination', () => {
  const map = MAPS.orbit;
  const orbit = new World(map.brushes, map.gravityScale);
  const pads = map.brushes.filter(b => b.pad);
  expect(pads).toHaveLength(8);
  for (const pad of pads) {
    const [x,y,z] = pad.p;
    const player = newPlayerMove();
    Object.assign(player.pos, { x, y: y + pad.s[1] + .01, z });
    for (let tick = 0; tick < 240; tick++) {
      movePlayer(orbit, player, { fwd: 0, right: 0, yaw: 0, pitch: 0, buttons: 0 }, 1/60);
      if (tick > 3 && player.grounded) break;
    }
    expect(player.grounded).toBe(true);
    expect(player.pos.y, 'pad at ' + pad.p).toBeCloseTo(z === 0 ? 8.6 : 6, 2);
  }
});
