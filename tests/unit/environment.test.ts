import { expect, it } from 'vitest';
import { Group, Mesh } from 'three';
import { MAPS } from '@vr/shared';
import { Batch } from '../../apps/client/src/render/environment/batch';
import { artDirection } from '../../apps/client/src/render/environment/direction';

it('keeps map lighting local when multiple maps share a theme', () => {
  const { timberfall, junction } = MAPS;
  const snapshot = JSON.stringify(timberfall.theme);
  const wood = artDirection(timberfall);
  const rail = artDirection(junction);
  expect(wood.palette!.yard).not.toEqual(rail.palette!.yard);
  expect(wood.palette).not.toBe(timberfall.theme.palette);
  expect(artDirection(timberfall)).toEqual(wood);
  expect(JSON.stringify(timberfall.theme)).toBe(snapshot);
  for (const map of Object.values(MAPS)) {
    const theme = artDirection(map);
    expect(theme.sunDir[1], map.name).toBeGreaterThan(0);
    expect(theme.fogNear, map.name).toBeLessThan(theme.fogFar);
    expect(theme.exposure, map.name).toBeGreaterThan(0);
  }
});

it('preserves flat normals for Ultra and all triangle fans crossing district boundaries', () => {
  const batch = new Batch(),
    group = new Group();
  for (let i = 0; i < 200; i++) {
    // Every box straddles the boundary, with independent face normals.
    batch.box(0, i, 0, 4, 0.88, 8, '#b35731');
  }
  batch.add(group, 'Sample', 'skyline', 144);
  expect(group.children.length).toBeGreaterThan(1);
  let faces = 0;
  for (const child of group.children) {
    const { geometry } = child as Mesh;
    const { normal, position, color } = geometry.attributes;
    expect(normal.count).toBe(position.count);
    expect(color.count).toBe(position.count);
    const indices = geometry.getIndex()!;
    expect(Math.max(...indices.array)).toBeLessThan(position.count);
    expect(Math.min(...indices.array)).toBeGreaterThanOrEqual(0);
    for (let i = 0; i < normal.count; i += 4) {
      expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeCloseTo(1);
    }
    faces += indices.count / 3;
  }
  expect(faces).toBe(200 * 12);
});
