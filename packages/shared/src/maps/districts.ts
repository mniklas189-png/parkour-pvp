import { BF, BrushDef } from '../physics/brush';
import { World } from '../physics/world';
import { HULL_MINS, HULL_STAND } from '../movement/controller';
import { v3 } from '../math/vec3';
import { ROYALE_HALF, ROYALE_MAX } from '../game/royale';
import { B, box, clip, container, crate, pad, ramp, tower, wall, waterTank } from './kit';
import { ChestDef, SpawnDef } from './types';

/**
 * Battle Royale arenas are a hand-built core wrapped in districts. Districts are assembled from the
 * templates below, themed with a palette, on a grid of 98 m cells, so an arena of any size keeps
 * the same density. Everything here is deterministic: server and clients must derive the same
 * brushes.
 */
export interface Palette {
  wall: string; wall2: string; trim: string; roof: string; windows: string;
  rock: string; deck: string; accent: string; containers: string[];
}

export type V3 = [number, number, number];
export interface Poi { b: B; chests: V3[]; gold: V3[] }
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
export function place(poi: Poi, cx: number, cz: number, deg: number) {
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
    crate(-23.8, 0, -4, 1.25), crate(23.8, 0, 1, 1.25), crate(6, 0, 23.8, 1.1), crate(-5, 0, 23.8, 1.1),
  ],
  chests: [[-23.8, 0, -2.35], [23.8, 0, -1], [4.25, 0, 23.8]], gold: [[0, 9.1, 0]],
});

const depot: Template = (P) => {
  const b: B = [];
  for (const [i, x] of [-21, -7, 7, 21].entries()) for (const [j, z] of [-22, -13, 13, 22].entries()) {
    const yaw = (i + j) % 2 ? 90 : 0, mat = P.containers[(i + j * 2) % P.containers.length];
    b.push(...container(x, 0, z, yaw, mat));
    if ((i * 3 + j * 5) % 4 === 1) b.push(...container(x, 2.6, z, yaw, P.containers[(i + j + 1) % P.containers.length]));
  }
  b.push(box(-23, 0, 0, 2, 9, 2, P.accent), box(23, 0, 0, 2, 9, 2, P.accent), box(0, 9, 0, 50, .8, 5, P.deck),
    ramp(-31, 0, 0, 5, 9.8, 12, 90, P.deck), ramp(31, 0, 0, 5, 9.8, 12, -90, P.deck), crate(-10, 0, 6, 1.15), crate(10, 0, -6, 1.15));
  return { b, chests: [[-8.3, 0, 6], [8.3, 0, -6], [-7, 0, -27.8]], gold: [[0, 9.8, 0]] };
};

const terrace: Template = (P) => ({
  b: [
    box(0, 0, 0, 46, 3, 46, P.rock), box(0, 3, 0, 32, 3, 32, P.rock), box(0, 6, 0, 18, 3, 18, P.rock),
    ramp(0, 0, -30, 8, 3, 14, 0, P.rock), ramp(0, 3, -19, 6, 3, 6, 0, P.rock), ramp(0, 6, -12, 6, 3, 6, 0, P.rock),
    ramp(30, 0, 0, 8, 3, 14, -90, P.rock), ramp(-30, 0, 0, 8, 3, 14, 90, P.rock),
    ...tower(0, 0, 10, 10, 5, P.wall, { y: 9, windows: P.windows, roof: P.roof }),
    ...pad(-30, 0, 30, 19, [6, -6]), crate(17.5, 3, -10, 1.3), crate(-17.5, 3, 12, 1.3),
  ],
  chests: [[17.5, 3, -8.1], [-17.5, 3, 10.1], [14, 0, -24.8]], gold: [[-7.2, 9, 0]],
});

const span: Template = (P) => ({
  b: [
    ...tower(-20, 0, 10, 10, 12, P.wall, { parapet: 0, windows: P.windows, roof: P.roof }),
    ...tower(20, 0, 10, 10, 12, P.wall2, { parapet: 0, windows: P.windows, roof: P.roof }),
    box(0, 11.2, 0, 30, .8, 5, P.deck),
    ramp(33, 0, 0, 6, 12, 16, -90, P.deck), ramp(-33, 0, 0, 6, 12, 16, 90, P.deck),
    ...pad(0, 0, -24, 18, [0, 7]), ...pad(0, 0, 24, 18, [0, -7]), crate(-17, 0, 6.7, 1.35), crate(17, 0, -6.7, 1.35),
  ],
  chests: [[21, 12.1, 2], [18.8, 0, -6.7], [-18.8, 0, 6.7]], gold: [[0, 12, 0]],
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
    box(15, 0, -14, 4, 1.4, 1.2, P.wall), crate(-28, 0, 1, 1.1), crate(16, 0, -16, 1.15), crate(12, 0, 14, 1.25),
  ],
  chests: [[-28, 0, -.7], [14.2, 0, -16], [14, 0, 16.3]], gold: [[-2, 0, 17]],
});

const outpost: Template = (P) => ({
  b: [
    ...tower(-14, -10, 12, 10, 7, P.wall, { parapet: 0, windows: P.windows, roof: P.roof }), ...rails(P, -14, 7.1, -10, 12, 10, 'nwe'),
    ...tower(14, -4, 10, 12, 11, P.wall2, { parapet: 0, windows: P.windows, roof: P.roof }), ...rails(P, 14, 11.1, -4, 10, 12, 'nsw'),
    ...tower(0, 18, 16, 8, 5, P.wall, { parapet: 0, windows: P.windows, roof: P.roof }), ...rails(P, 0, 5.1, 18, 16, 8, 'swe'),
    ramp(-14, 0, -20, 5, 7, 10, 0, P.deck), ramp(26, 0, -4, 5, 11, 14, -90, P.deck), ramp(0, 0, 26, 5, 5, 8, 180, P.deck),
    ...waterTank(16, 11.1, -8), ...pad(-30, 0, 4, 20, [7, 0]), crate(7, 0, -6, 1.35), crate(-6.3, 0, -6, 1.05),
  ],
  chests: [[7, 0, -4.25], [-16, 7.1, -9], [4, 5.1, 18]], gold: [[12, 11.1, 0]],
});


/** A market square: four halls (two reached by ramps, two by jump pads) around a fountain. */
const plaza: Template = (P) => ({
  b: [
    ...tower(-20, -20, 14, 14, 6, P.wall, { parapet: 0, windows: P.windows, roof: P.roof }), ...rails(P, -20, 6.1, -20, 14, 14, 'swe'),
    ramp(-20, 0, -7, 5, 6, 12, 180, P.deck),
    ...tower(20, 20, 14, 14, 6, P.wall, { parapet: 0, windows: P.windows, roof: P.roof }), ...rails(P, 20, 6.1, 20, 14, 14, 'nwe'),
    ramp(20, 0, 7, 5, 6, 12, 0, P.deck),
    ...tower(20, -20, 14, 14, 9, P.wall2, { windows: P.windows, roof: P.roof }), ...pad(8, 0, -20, 18, [5, 0]),
    ...tower(-20, 20, 14, 14, 9, P.wall2, { windows: P.windows, roof: P.roof }), ...pad(-8, 0, 20, 18, [-5, 0]),
    box(0, 0, 0, 11, .8, 11, P.trim), box(0, .8, 0, 2.6, 6, 2.6, P.accent), box(0, 6.8, 0, 4, .6, 4, P.trim),
    box(-6, 0, -30, 5, 1.2, 2, P.deck), box(7, 0, 30, 5, 1.2, 2, P.deck), box(30, 0, 4, 2, 1.2, 5, P.deck), box(-30, 0, -5, 2, 1.2, 5, P.deck),
    crate(4, 0, -7, 1.1), crate(-4, 0, 7, 1.1), crate(-11, 0, -14, 1.3), crate(11, 0, 14, 1.3),
  ],
  chests: [[2.3, 0, -7], [11, 0, 15.8], [-22, 6.1, -19]], gold: [[20, 9.1, -20]],
});

/** Rock pillars that climb in steps to a high bridge, with jump pads for a quick way up. */
const pylons: Template = (P) => {
  const b: B = [];
  [-24, -15, -6, 3].forEach((x, i) => b.push(box(x, 0, -16, 7, 2.2 * (i + 1), 7, P.rock, BF.NO_WALLRUN)));
  b.push(box(14, 0, -16, 10, 11, 10, P.rock),
    box(14, 10.6, 0, 3, .4, 22, P.deck, BF.HANGING),
    ...tower(14, 16, 10, 10, 11, P.wall2, { parapet: 0, windows: P.windows, roof: P.roof }), ...rails(P, 14, 11.1, 16, 10, 10, 'nwe'),
    box(-18, 0, 16, 4, 14, 4, P.accent), box(-18, 14, 16, 6, .5, 6, P.trim),
    ...pad(-24, 0, 16, 22, [5, 0]), ...pad(-4, 0, 4, 20, [12, -12]),
    box(-8, 0, 14, 6, 2, 4, P.rock, BF.NO_WALLRUN), box(2, 0, 22, 4, 1.4, 8, P.rock, BF.NO_WALLRUN, 45),
    crate(20.7, 0, 15, 1.3), crate(-18, 0, 6.5, 1.2));
  return { b, chests: [[-15, 4.4, -16], [-18, 0, 8.3], [20.7, 0, 16.8]], gold: [[14, 11.1, 16], [-18, 14.5, 16]] };
};

export const TEMPLATES = { fort, depot, terrace, span, ruins, outpost, plaza, pylons } satisfies Record<string, Template>;
export type TemplateId = keyof typeof TEMPLATES;

/** Width of one district cell in metres. */
export const CELL = ROYALE_HALF / 2;

/** Ring cells of the standard arena, clockwise from the north-west corner. Each is 98 m across. */
const NEAR = CELL / 2, FAR = CELL * 1.5;
export const RING_CELLS: [number, number][] = [
  [-FAR, -FAR], [-NEAR, -FAR], [NEAR, -FAR], [FAR, -FAR], [FAR, -NEAR], [FAR, NEAR],
  [FAR, FAR], [NEAR, FAR], [-NEAR, FAR], [-FAR, FAR], [-FAR, NEAR], [-FAR, -NEAR],
];

/**
 * Cells of an n by n grid (n even), row by row from the north-west, leaving out the middle two by two
 * for the hand-built core. With n = 6 that is 32 cells on a 588 m arena.
 */
export function gridCells(n: number): [number, number][] {
  const out: [number, number][] = [], mid = n / 2;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (Math.abs(i + .5 - mid) < 1 && Math.abs(j + .5 - mid) < 1) continue;
    out.push([(i + .5 - mid) * CELL, (j + .5 - mid) * CELL]);
  }
  return out;
}

/** One district: which template, how it is turned and its minimap label. */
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
  /** True if a circle of radius r at (x, z) is clear of the core, districts, spawns, chests and scattered cover. */
  free: (x: number, z: number, r: number) => boolean;
}

/** Spawns around the arena edge: enough for a full lobby, with a few spare. */
export const ROYALE_SPAWNS = ROYALE_MAX + 3;

export interface DistrictOpts {
  /** Half the width of the arena. */
  half: number;
  /** Half the width of the hand-built core, which gets no districts or scattered cover. */
  core: number;
  /** Natural cover between districts. Supply crates belong to authored sites. */
  scatter: number;
}

/**
 * Place the districts, spawns evenly spaced around the arena edge facing the middle, and scattered
 * rocky cover in the gaps. Cells with a null plan stay open ground.
 */
export function buildDistricts(palette: Palette, cells: [number, number][], plan: (RingPlan | null)[], seed: number, opts: DistrictOpts): Ring {
  const { half, core, scatter } = opts;
  const rand = stream(seed);
  const out: Ring = { brushes: [], chests: [], gold: [], spawns: [], landmarks: [], keepOut: [], rand, free: () => true };
  if (plan.length !== cells.length) throw new Error(`Expected ${cells.length} districts, got ${plan.length}`);
  cells.forEach(([cx, cz], i) => {
    const district = plan[i];
    if (!district) return;
    const poi = place(TEMPLATES[district.template](palette), cx, cz, district.turn);
    out.brushes.push(...poi.b);
    out.chests.push(...poi.chests);
    out.gold.push(...poi.gold);
    out.landmarks.push([district.name, cx, cz]);
    out.keepOut.push([cx, cz, 40]);
  });
  // Slide each spawn along the edge until neither the runner nor the chest four metres ahead touches
  // a district.
  const world = new World(out.brushes), chestMin = v3(-.5, 0, -.5), chestMax = v3(.5, .94, .5);
  const clear = (x: number, z: number, yaw: number) => {
    const a = yaw * Math.PI / 180, ahead = v3(x - 4 * Math.sin(a), .1, z - 4 * Math.cos(a));
    return !world.testBox(v3(x, .05, z), HULL_MINS, HULL_STAND) && !world.testBox(ahead, chestMin, chestMax) &&
      !world.testBox(v3(x - 2 * Math.sin(a), .05, z - 2 * Math.cos(a)), HULL_MINS, HULL_STAND);
  };
  const edge = half - 13, side = 2 * edge;
  for (let i = 0; i < ROYALE_SPAWNS; i++) {
    // Walk the perimeter clockwise from the north-west corner, half a step in so no spawn sits in a corner.
    let spawn: SpawnDef | undefined;
    for (const shift of [0, 6, -6, 12, -12, 18, -18, 24, -24]) {
      const t = (((i + .5) / ROYALE_SPAWNS) * 4 * side + shift + 4 * side) % (4 * side), k = Math.floor(t / side), u = t - k * side - edge;
      const [x, z] = [[u, -edge], [edge, u], [-u, edge], [-edge, -u]][k];
      const yaw = Math.round(Math.atan2(x, z) * 180 / Math.PI);
      if (clear(x, z, yaw)) { spawn = { p: [x, 0, z], yaw }; break; }
    }
    if (!spawn) throw new Error(`No clear spawn near perimeter slot ${i}`);
    out.spawns.push(spawn);
    out.keepOut.push([spawn.p[0], spawn.p[2], 12]);
  }
  const free = (x: number, z: number, r: number) => {
    if (Math.abs(x) < core + 4 && Math.abs(z) < core + 4) return false;
    if (Math.abs(x) > half - 6 || Math.abs(z) > half - 6) return false;
    for (const [kx, kz, kr] of out.keepOut) if (Math.hypot(x - kx, z - kz) < kr + r) return false;
    for (const c of [...out.chests, ...out.gold]) if (Math.hypot(x - c[0], z - c[2]) < r + 4) return false;
    return true;
  };
  out.free = free;
  for (let n = 0, tries = 0; n < scatter && tries < scatter * 20; tries++) {
    const x = (rand() * 2 - 1) * (half - 8), z = (rand() * 2 - 1) * (half - 8);
    const kind = rand();
    const r = kind < .65 ? 4 : 3;
    if (!free(x, z, r)) continue;
    n++;
    out.keepOut.push([x, z, r]);
    if (kind < .65) {
      const w = 2.5 + rand() * 4, h = 1.3 + rand() * 2.6, d = 2.5 + rand() * 4;
      out.brushes.push(box(x, 0, z, w, h, d, palette.rock, BF.NO_WALLRUN, Math.floor(rand() * 4) * 45));
    } else {
      // Use one low boulder here. One RNG draw keeps the stream aligned
      // with the former scattered stacks at equivalent free sites.
      const size = 1.9 + rand() * .85;
      out.brushes.push(box(x, 0, z, size + .65, size * .72, size, palette.rock, BF.NO_WALLRUN));
    }
  }
  return out;
}

/** The twelve districts around the 196 m core of the standard 392 m arena. */
export function buildRing(palette: Palette, plan: RingPlan[], seed: number, scatter = 90): Ring {
  return buildDistricts(palette, RING_CELLS, plan, seed, { half: ROYALE_HALF, core: ROYALE_HALF / 2, scatter });
}

export const gold = (spots: V3[]): ChestDef[] => spots.map(([x, y, z]) => ({ x, y, z, gold: true }));

/** Chests: one beside each spawn first, then the rest, then the gold ones last. */
export function caches(spawns: SpawnDef[], extra: V3[], rare: V3[] = []): ChestDef[] {
  return [
    ...spawns.map(({ p: [x, y, z], yaw }): ChestDef => ({ x: x - 4 * Math.sin(yaw * Math.PI / 180), y, z: z - 4 * Math.cos(yaw * Math.PI / 180) })),
    ...extra.map(([x, y, z]): ChestDef => ({ x, y, z })),
    ...gold(rare),
  ];
}

/** Floor and invisible boundary walls for an arena of the given half width. */
export function field(half: number, floor: string, y = -1, depth = 1): B {
  const b: B = [box(0, y, 0, 2 * half + 4, depth, 2 * half + 4, floor)];
  for (const s of [-1, 1]) b.push(clip((half + 1) * s, 0, 0, 2, 70, 2 * half + 4), clip(0, 0, (half + 1) * s, 2 * half + 4, 70, 2));
  return b;
}
