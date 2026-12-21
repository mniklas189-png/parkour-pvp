import { expect, it } from 'vitest';
import { Group, InstancedMesh, Matrix4, Vector3 } from 'three';
import { chestField } from '../../apps/client/src/render/chests';
import { supplyAngles } from '../../apps/client/src/render/environment/supplies';
import { BF, HULL_MINS, HULL_STAND, MAPS, World, nearbyChest, newTrace, v3 } from '@vr/shared';

for (const map of Object.values(MAPS)) {
  if (!map.royale) continue;
  const { chests } = map.royale;
  it(map.name + ' has compact cover, spaced loot and room to open every lid', () => {
    const world = new World(map.brushes),
      tr = newTrace();
    const angles = supplyAngles(map, world);
    for (const b of map.brushes.filter(b => b.mat.startsWith('crate'))) {
      expect(Math.max(...b.s)).toBeLessThanOrEqual(1.35);
      // Freight is only staged around a structure, landing, or another supply point.
      expect(
        chests.some(c => Math.hypot(c.x - b.p[0], c.z - b.p[2]) < 12) ||
          world.brushes.some(
            p =>
              p.def !== b &&
              !p.def.mat.startsWith('crate') &&
              p.max.y > 0.7 &&
              !(p.flags & (BF.INVISIBLE | BF.DECOR)) &&
              p.min.x < b.p[0] + 5 &&
              p.max.x > b.p[0] - 5 &&
              p.min.z < b.p[2] + 5 &&
              p.max.z > b.p[2] - 5
          ),
        b.p.join(',')
      ).toBe(true);
    }
    for (const [i, spawn] of map.spawns.entries()) {
      const [x, y, z] = spawn.p,
        yaw = (spawn.yaw * Math.PI) / 180;
      const starter = chests[i];
      expect(starter.x).toBeCloseTo(x - 4 * Math.sin(yaw));
      expect(starter.z).toBeCloseTo(z - 4 * Math.cos(yaw));
      expect(starter.y).toBeCloseTo(y);
      const from = v3(x, y + 0.05, z),
        to = v3(starter.x, starter.y + 0.05, starter.z);
      world.trace(tr, from, to, HULL_MINS, HULL_STAND);
      expect(tr.startSolid || tr.fraction < 1, map.name + ' approach ' + i).toBe(false);
      world.trace(tr, v3(x, y + 1.6, z), v3(starter.x, starter.y + 0.45, starter.z), v3(), v3());
      expect(tr.fraction, map.name + ' view ' + i).toBe(1);
    }
    for (const [i, c] of chests.entries()) {
      const label = map.id + ' chest ' + i;
      expect(world.testBox(v3(c.x, c.y + 0.1, c.z), v3(-0.72, 0, -0.72), v3(0.72, 1.5, 0.72)), label).toBe(false);
      // Check the corners as well as the centre to catch unsupported
      // cases hanging off a rooftop, a bank, or the end of a bridge.
      for (const dx of [-0.54, 0.54])
        for (const dz of [-0.32, 0.32]) {
          world.trace(tr, v3(c.x + dx, c.y + 0.06, c.z + dz), v3(c.x + dx, c.y - 0.12, c.z + dz), v3(), v3());
          expect(!tr.startSolid && tr.fraction < 1 && Math.abs(tr.end.y - c.y) < 0.085, label).toBe(true);
        }
      expect(
        chests.slice(i + 1).every(b => Math.hypot(c.x - b.x, c.y - b.y, c.z - b.z) >= 6),
        label
      ).toBe(true);
      // Try the same line-of-sight and reach query as the interaction prompt,
      // from standing positions with actual ground under the player's feet.
      const yaw = angles[i];
      const front = v3(c.x + 1.75 * Math.sin(yaw), c.y + 0.12, c.z + 1.75 * Math.cos(yaw));
      world.trace(tr, front, v3(front.x, front.y - 0.5, front.z), HULL_MINS, HULL_STAND);
      expect(!tr.startSolid && tr.fraction < 1 && nearbyChest(world, tr.end, chests, []) === i, label + ' latch').toBe(true);
      let approaches = 0;
      for (let k = 0; k < 16; k++) {
        const a = (k * Math.PI) / 8,
          p = v3(c.x + 1.75 * Math.cos(a), c.y + 0.12, c.z + 1.75 * Math.sin(a));
        world.trace(tr, p, v3(p.x, p.y - 0.5, p.z), HULL_MINS, HULL_STAND);
        if (!tr.startSolid && tr.fraction < 1 && nearbyChest(world, tr.end, chests, []) === i) approaches++;
      }
      expect(approaches, label).toBeGreaterThanOrEqual(3);
    }
  });
}

it('keeps cases, animated lids and gold markers on the matching network slots', () => {
  const map = MAPS.caldera,
    slots = map.royale!.chests;
  const group = new Group();
  const angles = supplyAngles(map, new World(map.brushes));
  const update = chestField(group, map, angles);
  const mesh = (name: string) => group.getObjectByName(name) as InstancedMesh;
  const matrix = (name: string, i = 0) => {
    const m = new Matrix4();
    mesh(name).getMatrixAt(i, m);
    return m;
  };
  const beam = 'Gold beacons';
  const gold = slots.findIndex(c => c.gold);
  expect(gold).toBeGreaterThan(0);
  for (const [label, id] of [
    ['Common', 0],
    ['Gold', gold],
  ] as const) {
    const m = matrix(label + ' caches'),
      p = slots[id];
    const center = new Vector3().setFromMatrixPosition(m);
    expect(center.x).toBeCloseTo(p.x);
    expect(center.z).toBeCloseTo(p.z);
    const scale = new Vector3().setFromMatrixScale(m);
    expect(scale.x).toBeCloseTo(label === 'Common' ? 0.7 : 0.8);
    expect(scale.y).toBeCloseTo(scale.x);
    const front = new Vector3(0, 0, 1).transformDirection(m);
    expect(front.x).toBeCloseTo(Math.sin(angles[id]));
    expect(front.z).toBeCloseTo(Math.cos(angles[id]));
    const hinge = new Vector3(0, 0.73, -0.5).applyMatrix4(m);
    expect(new Vector3().setFromMatrixPosition(matrix(label + ' lids')).distanceTo(hinge)).toBeLessThan(0.001);
  }
  const pos = new Vector3().setFromMatrixPosition(matrix(beam));
  expect(pos.x).toBeCloseTo(slots[gold].x);
  expect(pos.z).toBeCloseTo(slots[gold].z);
  expect(pos.y).toBeCloseTo(slots[gold].y + 0.02);
  const opened = new Array(slots.length).fill(0);
  const before = matrix('Gold lids'),
    other = matrix('Common lids');
  opened[gold] = 7;
  update(opened, 0.09, 0.09, false);
  const moving = matrix('Gold lids');
  expect(moving.equals(before)).toBe(false);
  expect(matrix('Common lids').equals(other)).toBe(true);
  expect(matrix(beam).getMaxScaleOnAxis()).toBe(0);
  expect(matrix('Gold markers').getMaxScaleOnAxis()).toBe(0);
  update(opened, 0, 0.1, true);
  expect(matrix('Gold lids').equals(moving)).toBe(false);
  const version = mesh('Gold lids').instanceMatrix.version;
  update(opened, 0.1, 0.2, false);
  expect(mesh('Gold lids').instanceMatrix.version).toBe(version);
  opened[gold] = 0;
  update(opened, 0, 0, true);
  expect(matrix('Gold lids').equals(before)).toBe(true);
  expect(matrix(beam).getMaxScaleOnAxis()).toBe(1);
});
