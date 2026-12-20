import { expect, it } from 'vitest';
import { MAPS, World, buildNavGraph, findPath, nearestNode, newTrace, v3, MASK_SHOT } from '@vr/shared';
import { spawn, run, inp } from '../../packages/shared/test/helpers';

for (const id of ['pulse', 'hoist', 'solstice', 'overpass']) {
  it(id + ' has screened starts and bot routes in both directions', () => {
    const map = MAPS[id], world = new World(map.brushes);
    const nav = buildNavGraph(world, map);
    const [a,b] = map.duelSpawns!.map(s => v3(...s.p));
    const i = nearestNode(nav, a), j = nearestNode(nav, b);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(j).toBeGreaterThanOrEqual(0);
    expect(findPath(nav, i, j)).toBeTruthy();
    expect(findPath(nav, j, i)).toBeTruthy();
    a.y += 1.62;
    b.y += 1.62;
    expect(world.trace(newTrace(), a, b, v3(), v3(), MASK_SHOT).fraction).toBeLessThan(1);
  });
}

// Walk to each landing without jumping or mantling, using the live movement controller.
it('connects the Meridian, Kiln Works and Halcyon access routes', () => {
  const urban = new World(MAPS.urban.brushes), kiln = new World(MAPS.industrial.brushes);
  function walk(world: World, x: number, y: number, z: number, yaw: number, distance: number, height: number) {
    const player = spawn(world, x, y + .02, z);
    const angle = yaw * Math.PI / 180;
    for (let tick = 0; tick < 300 && Math.hypot(player.pos.x-x, player.pos.z-z) < distance; tick++) {
      run(world, player, 1, () => inp(1, 0, 0, angle));
    }
    const label = [x, y, z].join(', ');
    expect(player.pos.y, label).toBeCloseTo(height, 1);
    expect(Math.hypot(player.pos.x-x, player.pos.z-z), label).toBeGreaterThanOrEqual(distance);
  }
  const arena = new World(MAPS.arena.brushes);
  walk(arena, -45, 0, 31, -90, 12, 6);
  walk(arena, 45, 0, 31, 90, 12, 6);
  walk(arena, -40, 0, -38, 180, 16, 7.5);
  walk(arena, -40, 7.5, -22, -90, 3, 7.5);
  walk(arena, -37, 7.5, -22, 0, 2.5, 7.5);
  walk(arena, -37, 7.5, -24.5, -90, 3, 7.5);
  walk(urban, 47, .15, 42, 0, 10, 3.35);
  walk(urban, 36.5, 3.35, 32, 180, 8.5, 6.55);
  walk(urban, 33.5, 6.55, 40.5, 0, 9, 9.75);
  walk(urban, 40.5, 6.55, 40.5, 0, 9, 6.55);
  walk(urban, -7, .15, 31, -90, 14.5, 7.15);
  walk(kiln, -46.4, 0, -11, 0, 10.5, 5);
  walk(kiln, 37, 0, 27, 0, 8.5, 4);
  walk(kiln, -30, 0, 50, 0, 14, 7);
  walk(kiln, -30, 7, 36, 90, 15, 7);
  walk(kiln, -40, 7, 31, 180, 14, 7);
  walk(kiln, 31, 0, -20, 0, 12, 6.9);
  walk(urban, 13, .15, -28, 0, 11, 5.55);
  walk(urban, 13, 5.55, -39, 90, 3, 5.6);
});
