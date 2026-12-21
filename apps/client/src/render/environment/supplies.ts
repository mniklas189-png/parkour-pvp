import { HULL_MINS, HULL_STAND, MapDef, World, newTrace, v3 } from '@vr/shared';

export const CHEST_SCALE = { common: 0.7, gold: 0.8 } as const;

/**
 * Orient the clasp and the landing marks together, once at map load.
 * The look of a cache must never change its position, ID or pickup radius.
 * A clear approach with floor underfoot wins over facing the nearest plaza.
 */
export function supplyAngles(map: MapDef, world: World): number[] {
  if (!map.royale) return [];
  const { chests, landmarks } = map.royale;
  const tr = newTrace();
  return chests.map(({ x, y, z }, id) => {
    const start = map.spawns[id];
    if (start) return (start.yaw * Math.PI) / 180;
    let nearest = Infinity,
      plaza = 0;
    for (const [, lx, lz] of landmarks) {
      const d = (lx - x) ** 2 + (lz - z) ** 2;
      if (d < nearest) {
        nearest = d;
        plaza = Math.atan2(lx - x, lz - z);
      }
    }
    const from = v3(x, y + 0.12, z);
    let best = -Infinity,
      facing = plaza;
    // Square to the building unless only an angled approach is open.
    for (const k of [0, 4, 8, 12, 2, 6, 10, 14, 1, 3, 5, 7, 9, 11, 13, 15]) {
      if (k % 4 && best > -Infinity) break;
      const yaw = (k * Math.PI) / 8;
      const dx = Math.sin(yaw),
        dz = Math.cos(yaw);
      const approach = v3(x + 1.75 * dx, y + 0.12, z + 1.75 * dz);
      world.trace(tr, from, approach, HULL_MINS, HULL_STAND);
      if (tr.startSolid || tr.fraction < 1) continue;
      world.trace(tr, approach, v3(approach.x, y - 0.38, approach.z), HULL_MINS, HULL_STAND);
      if (tr.startSolid || tr.fraction === 1) continue;
      // Give a nearby wall or adjoining crate the back of the case.
      world.trace(tr, from, v3(x - dx * 2.8, from.y, z - dz * 2.8), HULL_MINS, HULL_STAND);
      const score = Math.cos(plaza - yaw) + 4 * (1 - tr.fraction);
      if (score > best) {
        best = score;
        facing = yaw;
      }
    }
    return facing;
  });
}
