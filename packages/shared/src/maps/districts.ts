import { BF, BrushDef } from '../physics/brush';
import { World } from '../physics/world';
import { HULL_MINS, HULL_STAND } from '../movement/controller';
import { v3 } from '../math/vec3';
import { ROYALE_HALF } from '../game/royale';
import { B, box, container, crate, pad, ramp, tower, wall, waterTank } from './kit';
import { ChestDef, SpawnDef } from './types';

/**
 * Battle Royale arenas are a hand-built 196 m core wrapped in a ring of districts. The ring is
 * assembled from the templates below, themed with a palette, so every map grows to ROYALE_HALF * 2
 * without stretching its existing layout. Everything here is deterministic: server and clients
 * must derive the same brushes.
 */
export interface Palette {
  wall: string; wall2: string; trim: string; roof: string; windows: string;
  rock: string; deck: string; accent: string; containers: string[];
}

type V3 = [number, number, number];
interface Poi { b: B; chests: V3[]; gold: V3[] }
type Template = (p: Palette) => Poi;

/**
 * Low parapet on the chosen sides of a flat roof (n = +z, s = -z, e = +x, w = -x). The side a ramp
 * arrives on stays open so runners and bots can step straight onto the roof.
 */
function rails(P: Palette, x: number, y: number, z: number, w: number, d: number, sides: string): B {
  const out: B = [];
  if (sides.includes('s')) out.push(box(x, y, z - d / 2 + .15, w, .9, .3, P.trim));
  if (sides.includes('n')) out.push(box(x, y, z + d / 2 - .15, w, .9, .3, P.trim));
  if (sides.includes('w')) out.push(box(x - w / 2 + .15, y, z, .3, .9, d - .6, P.trim));
  if (sides.includes('e')) out.push(box(x + w / 2 - .15, y, z, .3, .9, d - .6, P.trim));
  return out;
}

const rot = (x: number, z: number, deg: number): [number, number] => {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [x * c + z * s, -x * s + z * c];
};

/** Move and turn a template into place. Rotations must be multiples of 90 degrees. */
function place(poi: Poi, cx: number, cz: number, deg: number) {
  const at = ([x, y, z]: V3): V3 => { const [rx, rz] = rot(x, z, deg); return [cx + rx, y, cz + rz]; };
  const b = poi.b.map((d): BrushDef => {
    const [x, y, z] = d.p, [rx, rz] = rot(x, z, deg);
    const out: BrushDef = { ...d, p: [cx + rx, y, cz + rz] };
    if (deg) out.yaw = ((d.yaw ?? 0) + deg) % 360 || undefined;
    if (d.padDir) out.padDir = rot(d.padDir[0], d.padDir[1], deg);
    return out;
  });
  return { b, chests: poi.chests.map(at), gold: poi.gold.map(at) };
}

const fort: Template = (P) => ({
  b: [
    ...wall('x', -26, 26, -26, 0, 4, .8, P.wall, [{ at: -8, w: 6 }]),
    ...wall('x', -26, 26, 26, 0, 4, .8, P.wall, [{ at: 10, w: 6 }]),
    ...wall('z', -26, 26, -26, 0, 4, .8, P.wall, [{ at: 6, w: 6 }]),
    ...wall('z', -26, 26, 26, 0, 4, .8, P.wall, [{ at: -10, w: 6 }]),
    ...tower(-26, -26, 8, 8, 7, P.wall2, { windows: P.windows, roof: P.roof }),
    ...tower(26, 26, 8, 8, 7, P.wall2, { windows: P.windows, roof: P.roof }),
    ...tower(0, 0, 16, 14, 9, P.wall, { parapet: 0, windows: P.windows, roof: P.roof }), ...rails(P, 0, 9.1, 0, 16, 14, 'nwe'),
    ramp(0, 0, -14, 6, 9, 14, 0, P.deck),
    crate(14, 0, -14, 2), crate(-16, 0, 14, 2), crate(18, 0, 12, 1.6), crate(-18, 0, -16, 1.6),
  ],
  chests: [[-20, 0, 0], [20, 0, -4], [0, 0, 20]], gold: [[0, 9.1, 0]],
});

const depot: Template = (P) => {
  const b: B = [];
  for (const [i, x] of [-21, -7, 7, 21].entries()) for (const [j, z] of [-22, -13, 13, 22].entries()) {
    const yaw = (i + j) % 2 ? 90 : 0, mat = P.containers[(i + j * 2) % P.containers.length];
    b.push(...container(x, 0, z, yaw, mat));
    if ((i * 3 + j * 5) % 4 === 1) b.push(...container(x, 2.6, z, yaw, P.containers[(i + j + 1) % P.containers.length]));
  }
  b.push(box(-23, 0, 0, 2, 9, 2, P.accent), box(23, 0, 0, 2, 9, 2, P.accent), box(0, 9, 0, 50, .8, 5, P.deck),
    ramp(-31, 0, 0, 5, 9, 12, 90, P.deck), ramp(31, 0, 0, 5, 9, 12, -90, P.deck), crate(-12, 0, 5, 1.6), crate(12, 0, -5, 1.6));
  return { b, chests: [[-4, 0, 6], [6, 0, -3], [0, 0, -31]], gold: [[0, 9.8, 0]] };
};

const terrace: Template = (P) => ({
  b: [
    box(0, 0, 0, 46, 3, 46, P.rock), box(0, 3, 0, 32, 3, 32, P.rock), box(0, 6, 0, 18, 3, 18, P.rock),
    ramp(0, 0, -30, 8, 3, 14, 0, P.rock), ramp(0, 3, -19, 6, 3, 6, 0, P.rock), ramp(0, 6, -12, 6, 3, 6, 0, P.rock),
    ramp(30, 0, 0, 8, 3, 14, -90, P.rock), ramp(-30, 0, 0, 8, 3, 14, 90, P.rock),
    ...tower(0, 0, 10, 10, 5, P.wall, { y: 9, windows: P.windows, roof: P.roof }),
    ...pad(-30, 0, 30, 19, [6, -6]), crate(18, 3, -10, 2), crate(-18, 3, 12, 2),
  ],
  chests: [[20, 3, 6], [-20, 3, -6], [24, 0, -30]], gold: [[-7.2, 9, 0]],
});

const span: Template = (P) => ({
  b: [
    ...tower(-20, 0, 10, 10, 12, P.wall, { parapet: 0, windows: P.windows, roof: P.roof }),
    ...tower(20, 0, 10, 10, 12, P.wall2, { parapet: 0, windows: P.windows, roof: P.roof }),
    box(0, 11.2, 0, 30, .8, 5, P.deck),
    ramp(33, 0, 0, 6, 12, 16, -90, P.deck), ramp(-33, 0, 0, 6, 12, 16, 90, P.deck),
    ...pad(0, 0, -24, 18, [0, 7]), ...pad(0, 0, 24, 18, [0, -7]), crate(-8, 0, 10, 2), crate(9, 0, -9, 2),
  ],
  chests: [[20, 12.1, 0], [0, 0, 0], [-20, 0, 24]], gold: [[0, 12, 0]],
});

const ruins: Template = (P) => ({
  b: [
    ...wall('x', -30, 0, -12, 0, 4.5, .7, P.wall, [{ at: -22, w: 5 }, { at: -6, w: 3.5 }]),
    ...wall('z', -12, 24, -30, 0, 4.5, .7, P.wall, [{ at: 6, w: 5 }]),
    ...wall('x', -30, 10, 24, 0, 4.5, .7, P.wall, [{ at: -8, w: 5 }]),
    ...wall('z', -12, 24, 0, 0, 3, .7, P.wall2, [{ at: 12, w: 4 }]),
    ...wall('x', 0, 30, 0, 0, 3.5, .7, P.wall2, [{ at: 14, w: 5 }]),
    ...wall('z', -24, 0, 30, 0, 4, .7, P.wall2, [{ at: -10, w: 4 }]),
    ...[[14, 14], [22, 14], [14, 24], [22, 24]].map(([x, z]) => box(x, 0, z, 1.4, 6, 1.4, P.trim)),
    box(15, 0, -14, 4, 1.4, 1.2, P.wall), crate(-20, 0, -4, 1.6), crate(-5, 0, 18, 1.6), crate(10, 0, 20, 2),
  ],
  chests: [[-24, 0, 6], [20, 0, -8], [8, 0, 8]], gold: [[-15, 0, 12]],
});

const outpost: Template = (P) => ({
  b: [
    ...tower(-14, -10, 12, 10, 7, P.wall, { parapet: 0, windows: P.windows, roof: P.roof }), ...rails(P, -14, 7.1, -10, 12, 10, 'nwe'),
    ...tower(14, -4, 10, 12, 11, P.wall2, { parapet: 0, windows: P.windows, roof: P.roof }), ...rails(P, 14, 11.1, -4, 10, 12, 'nsw'),
    ...tower(0, 18, 16, 8, 5, P.wall, { parapet: 0, windows: P.windows, roof: P.roof }), ...rails(P, 0, 5.1, 18, 16, 8, 'swe'),
    ramp(-14, 0, -20, 5, 7, 10, 0, P.deck), ramp(26, 0, -4, 5, 11, 14, -90, P.deck), ramp(0, 0, 26, 5, 5, 8, 180, P.deck),
    ...waterTank(16, 11.1, -8), ...pad(-30, 0, 4, 20, [7, 0]), crate(2, 0, -10, 2), crate(-4, 0, 2, 1.6),
  ],
  chests: [[0, 0, -4], [-14, 7.1, -10], [0, 5.1, 18]], gold: [[12, 11.1, 0]],
});

export const TEMPLATES = { fort, depot, terrace, span, ruins, outpost } satisfies Record<string, Template>;
export type TemplateId = keyof typeof TEMPLATES;

/** Ring cells, clockwise from the north-west corner. Each is 98 m across. */
const CELL = ROYALE_HALF / 2, NEAR = CELL / 2, FAR = CELL * 1.5;
export const RING_CELLS: [number, number][] = [
  [-FAR, -FAR], [-NEAR, -FAR], [NEAR, -FAR], [FAR, -FAR], [FAR, -NEAR], [FAR, NEAR],
  [FAR, FAR], [NEAR, FAR], [-NEAR, FAR], [-FAR, FAR], [-FAR, NEAR], [-FAR, -NEAR],
];

export interface RingPlan { template: TemplateId; turn: 0 | 90 | 180 | 270; name: string }

/** Small deterministic generator (a different stream for each map). */
export function stream(seed: number) {
  return () => (seed = seed * 16807 % 2147483647) / 2147483647;
}

export interface Ring {
  brushes: B;
  chests: V3[];
  gold: V3[];
  spawns: SpawnDef[];
  landmarks: [string, number, number][];
  /** Circles (x, z, radius) kept free of scattered cover. */
  keepOut: V3[];
  rand: () => number;
  /** True if a circle of radius r at (x, z) is clear of districts, spawns, chests and scattered cover. */
  free: (x: number, z: number, r: number) => boolean;
}

/**
 * Build the twelve outer districts, one spawn per district at the arena edge, and scattered rock
 * and crate cover in the gaps between them.
 */
export function buildRing(palette: Palette, plan: RingPlan[], seed: number, scatter = 90): Ring {
  const rand = stream(seed);
  const out: Ring = { brushes: [], chests: [], gold: [], spawns: [], landmarks: [], keepOut: [], rand, free: () => true };
  RING_CELLS.forEach(([cx, cz], i) => {
    const { template, turn, name } = plan[i];
    const poi = place(TEMPLATES[template](palette), cx, cz, turn);
    out.brushes.push(...poi.b);
    out.chests.push(...poi.chests);
    out.gold.push(...poi.gold);
    out.landmarks.push([name, cx, cz]);
    out.keepOut.push([cx, cz, 40]);
  });
  // Each district gets one spawn at the arena edge, facing the middle. Slide it along the edge until
  // neither the runner nor the chest four metres ahead touches a district.
  const world = new World(out.brushes), chestMin = v3(-.5, 0, -.5), chestMax = v3(.5, .94, .5);
  const clear = (x: number, z: number, yaw: number) => {
    const a = yaw * Math.PI / 180, ahead = v3(x - 4 * Math.sin(a), .1, z - 4 * Math.cos(a));
    return !world.testBox(v3(x, .05, z), HULL_MINS, HULL_STAND) && !world.testBox(ahead, chestMin, chestMax) &&
      !world.testBox(v3(x - 2 * Math.sin(a), .05, z - 2 * Math.cos(a)), HULL_MINS, HULL_STAND);
  };
  RING_CELLS.forEach(([cx, cz]) => {
    const corner = Math.abs(cx) > CELL * 1.2 && Math.abs(cz) > CELL * 1.2;
    const edge = ROYALE_HALF - (corner ? 14 : 12), alongX = Math.abs(cz) > CELL;
    const base: [number, number] = corner ? [Math.sign(cx) * edge, Math.sign(cz) * edge] : alongX ? [cx, Math.sign(cz) * edge] : [Math.sign(cx) * edge, cz];
    const shifts = corner ? [0, 22, 34, 46] : [0, 28, -28, 38, -38, 20, -20];
    let spawn: SpawnDef | undefined;
    for (const shift of shifts) {
      // Corners slide toward the middle of the edge; sides slide along the edge.
      const x = corner ? base[0] - Math.sign(cx) * shift : alongX ? base[0] + shift : base[0];
      const z = corner ? base[1] : alongX ? base[1] : base[1] + shift;
      const yaw = Math.round(Math.atan2(x, z) * 180 / Math.PI);
      if (clear(x, z, yaw)) { spawn = { p: [x, 0, z], yaw }; break; }
    }
    if (!spawn) throw new Error(`No clear spawn for the district at ${cx}, ${cz}`);
    out.spawns.push(spawn);
    out.keepOut.push([spawn.p[0], spawn.p[2], 12]);
  });
  // Rocks and crate stacks break up the open ground between districts.
  const free = (x: number, z: number, r: number) => {
    if (Math.abs(x) < ROYALE_HALF * .5 + 4 && Math.abs(z) < ROYALE_HALF * .5 + 4) return false;
    if (Math.abs(x) > ROYALE_HALF - 6 || Math.abs(z) > ROYALE_HALF - 6) return false;
    for (const [kx, kz, kr] of out.keepOut) if (Math.hypot(x - kx, z - kz) < kr + r) return false;
    for (const c of [...out.chests, ...out.gold]) if (Math.hypot(x - c[0], z - c[2]) < r + 4) return false;
    return true;
  };
  out.free = free;
  for (let n = 0, tries = 0; n < scatter && tries < scatter * 20; tries++) {
    const x = (rand() * 2 - 1) * (ROYALE_HALF - 8), z = (rand() * 2 - 1) * (ROYALE_HALF - 8);
    const kind = rand();
    const r = kind < .65 ? 4 : 3;
    if (!free(x, z, r)) continue;
    n++;
    out.keepOut.push([x, z, r]);
    if (kind < .65) {
      const w = 2.5 + rand() * 4, h = 1.3 + rand() * 2.6, d = 2.5 + rand() * 4;
      out.brushes.push(box(x, 0, z, w, h, d, palette.rock, BF.NO_WALLRUN, Math.floor(rand() * 4) * 45));
    } else {
      out.brushes.push(crate(x, 0, z, 1.8 + rand()), crate(x + 1.9, 0, z + .4, 1.4), crate(x + .7, 1.4, z + .2, 1.2));
    }
  }
  return out;
}

export const gold = (spots: V3[]): ChestDef[] => spots.map(([x, y, z]) => ({ x, y, z, gold: true }));
