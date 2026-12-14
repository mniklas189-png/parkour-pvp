import { BF } from '../physics/brush';
import { World } from '../physics/world';
import { v3 } from '../math/vec3';
import { B, box, container, crate, pad, ramp, strip, tower, wall, waterTank } from './kit';
import { buildDistricts, caches, field, gridCells, Palette, place, Poi, Ring, RingPlan, TemplateId, V3 } from './districts';
import { MapDef } from './types';

/**
 * The two large Battle Royale arenas: 588 m across (2.25 times the area of Caldera) on a six by six
 * grid of 98 m cells. The middle two by two is hand built; 24 of the remaining 32 cells hold
 * districts and 8 stay open ground. Matches run longer so the storm keeps the same pace.
 */
export const BIG_HALF = 294;
const BIG_SECONDS = 420;
const GRID = gridCells(6);

/** The same piece turned to face all four sides of the core. */
function fourWays(poi: Poi): Poi {
  const out: Poi = { b: [], chests: [], gold: [] };
  for (const deg of [0, 90, 180, 270]) {
    const p = place(poi, 0, 0, deg);
    out.b.push(...p.b); out.chests.push(...p.chests); out.gold.push(...p.gold);
  }
  return out;
}

/** Districts row by row from the north-west; '-' leaves a cell as open ground. */
function plan(rows: string, names: string[]): (RingPlan | null)[] {
  const ids: Record<string, TemplateId> = { F: 'fort', D: 'depot', T: 'terrace', S: 'span', R: 'ruins', O: 'outpost', P: 'plaza', Y: 'pylons' };
  let n = 0;
  const out = rows.split(/\s+/).filter(Boolean).map((cell) => {
    if (cell === '-') return null;
    const turn = Number(cell.slice(1) || 0) as RingPlan['turn'];
    return { template: ids[cell[0]], turn, name: names[n++] };
  });
  if (n !== names.length) throw new Error(`${n} districts but ${names.length} names`);
  return out;
}

/**
 * Props (trees, cacti) on open ground: clear of every brush, spawn and chest. Each gets an
 * invisible trunk so it blocks movement; the client draws the visible model at the same spot.
 */
function props(b: B, ring: Ring, core: V3[], count: number, seed: number, r: number, heights: [number, number],
  skip = (_x: number, _z: number) => false): V3[] {
  const world = new World(b), lo = v3(-r, 0, -r), hi = v3(r, 4, r), out: V3[] = [];
  let s = seed;
  const rand = () => (s = s * 16807 % 2147483647) / 2147483647;
  const taken = [...ring.spawns.map(sp => [sp.p[0], sp.p[2], 8] as V3), ...[...ring.chests, ...ring.gold].map(([x, , z]) => [x, z, 4] as V3), ...core];
  for (let tries = 0; out.length < count && tries < count * 30; tries++) {
    const x = (rand() * 2 - 1) * (BIG_HALF - 8), z = (rand() * 2 - 1) * (BIG_HALF - 8);
    if (skip(x, z) || world.testBox(v3(x, .05, z), lo, hi) || taken.some(([tx, tz, tr]) => Math.hypot(x - tx, z - tz) < tr + r)) continue;
    const height = Math.round((heights[0] + rand() * (heights[1] - heights[0])) * 10) / 10;
    out.push([x, z, height]);
    taken.push([x, z, r + 1.5]);
  }
  for (const [x, z, height] of out) b.push(box(x, 0, z, .85, height, .85, 'wood', BF.INVISIBLE | BF.NO_WALLRUN));
  return out;
}

// ---------------------------------------------------------------- Sunscar Expanse (desert)

const SUN_PALETTE: Palette = {
  wall: 'brick_tan', wall2: 'plaster_rust', trim: 'trim', roof: 'timber', windows: 'window_warm', rock: 'reef', deck: 'timber', accent: 'metal_yellow',
  containers: ['container_red', 'container_yellow', 'container_blue', 'container_white'],
};
const SUN_PLAN = plan(`
  T   D90  -    O   F90  R
  S90 -    Y    P90 -    T180
  F   O90            D    Y90
  R90 Y              -    S
  P   -    D180 T90  O180 F
  O90 F180 S    -    R180 P180`,
['DUNE FORT', 'DRYDOCK', 'SIGNAL', 'GARRISON', 'OLD TOWN', 'SALT SPAN', 'SPINES', 'BAZAAR', 'HIGH MESA',
  'SANDSTONE', 'LOOKOUT', 'RAILHEAD', 'NEEDLES', 'CLAYWORKS', 'CROSSING', 'SOUK', 'FREIGHT', 'TABLELAND', 'WAYPOST',
  'REDOUBT', 'NOMAD CAMP', 'CITADEL', 'GORGE SPAN', 'TOMBS', 'MARKET', 'CARAVAN']);

function sunscar(): MapDef {
  const b = field(BIG_HALF, 'sand');
  const ring = buildDistricts(SUN_PALETTE, GRID, SUN_PLAN, 6143, { half: BIG_HALF, core: 98, scatter: 230 });
  // The Spire: three tiers climbed by ramps on every side, and a jump pad to the lookout.
  b.push(box(0, 0, 0, 40, 4, 40, 'brick_tan'), box(0, 4, 0, 28, 4, 28, 'brick_tan'), box(0, 8, 0, 16, 4, 16, 'plaster_rust'),
    box(0, 12, 0, 5, 12, 5, 'brick_tan'), box(0, 24, 0, 7, .6, 7, 'metal_yellow'), strip(0, 24.6, 0, 1.2, .04, 1.2, 'neon_b'));
  // Each side of the core: spire ramps, a rail line of freight cars, and a table mesa with a hut.
  const side = fourWays({
    b: [
      ramp(0, 0, -27, 8, 4, 14, 0, 'timber'), ramp(0, 4, -17, 6, 4, 6, 0, 'timber'), ramp(0, 8, -11, 6, 4, 6, 0, 'timber'),
      ...pad(5, 12, -6, 19, [-1, 3]),
      strip(0, .01, -47.3, 100, .05, .35, 'metal'), strip(0, .01, -48.7, 100, .05, .35, 'metal'),
      ...container(-36, 0, -48, 0, 'container_red'), ...container(-24, 0, -48, 0, 'container_yellow'),
      ...container(-24, 2.6, -48, 0, 'container_blue'), ...container(12, 0, -48, 0, 'container_white'), ...container(30, 0, -48, 0, 'container_red'),
      box(62, 0, -62, 30, 7, 30, 'reef'), box(62, 7, -62, 30, .3, 30, 'sand'),
      ramp(62, 0, -40, 8, 7.3, 14, 180, 'reef'), ramp(40, 0, -62, 8, 7.3, 14, 90, 'reef'),
      ...tower(68, -68, 10, 10, 5, 'plaster', { y: 7.3, windows: 'window_warm', roof: 'timber' }), ...waterTank(55, 7.3, -71),
      box(-30, 0, -70, 6, 3, 5, 'reef', BF.NO_WALLRUN, 45), box(30, 0, -28, 5, 2.2, 4, 'reef', BF.NO_WALLRUN),
      crate(-6, 0, -56, 1.8), crate(18, 0, -40, 1.6), crate(-16, 0, -36, 1.4), crate(36, 0, -86, 2),
    ],
    chests: [[0, 0, -38], [-30, 0, -56], [12, 0, -58], [10, 4, -17], [62, 0, -28], [80, 0, -86]],
    gold: [[56, 7.3, -56]],
  });
  b.push(...side.b);
  const extra: V3[] = [...side.chests], rare: V3[] = [[0, 24.6, 0], ...side.gold];
  // Ruined gates on the north and south roads.
  for (const s of [-1, 1]) {
    b.push(box(-6, 0, 82 * s, 3, 9, 3, 'brick_tan'), box(6, 0, 82 * s, 3, 9, 3, 'brick_tan'), box(0, 9, 82 * s, 15, 1.5, 3, 'brick_tan'),
      box(-16, 0, 82 * s, 10, 2, 1.2, 'brick_tan'), box(16, 0, 82 * s, 10, 2, 1.2, 'brick_tan'));
  }
  // West oasis: a shallow pool ringed by palm stumps and a lookout hut.
  b.push(box(-76, 0, 0, 16, .06, 24, 'lagoon', BF.DECOR), box(-76, 0, -15, 18, .6, 4, 'sand'), box(-76, 0, 15, 18, .6, 4, 'sand'),
    ...tower(-90, 0, 6, 10, 4, 'timber', { parapet: 0, roof: 'timber' }), ...pad(-90, 0, 9, 15, [0, -3]));
  extra.push([-68, 0, 10], [-90, 4.1, -2]);
  // East solar farm: rows of tilted panels on posts to slide beneath.
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const x = 66 + i * 8, z = -14 + j * 14;
    b.push(box(x, 0, z, .4, 1.4, .4, 'metal'), box(x, 1.4, z, 5, .25, 9, 'panel_dark', BF.HANGING));
  }
  extra.push([78, 0, 21]);
  b.push(...ring.brushes);
  const cacti = props(b, ring, [...extra, ...rare].map(([x, , z]) => [x, z, 4] as V3), 170, 3191, 1.6, [2.6, 5],
    (x, z) => Math.abs(x + 76) < 12 && Math.abs(z) < 16 || Math.abs(Math.abs(x) - 48) < 3 && Math.abs(z) < 52 || Math.abs(Math.abs(z) - 48) < 3 && Math.abs(x) < 52);
  return {
    id: 'sunscar', name: 'Sunscar Expanse', tagline: 'A sunbaked desert twice the size of Caldera. Climb the Spire or run the rail.',
    modes: ['royale'], brushes: b, spawns: ring.spawns, killY: -18,
    royale: {
      half: BIG_HALF, seconds: BIG_SECONDS, chests: caches(ring.spawns, [...extra, ...ring.chests], [...rare, ...ring.gold]),
      landmarks: [['SPIRE', 0, 0], ['OASIS', -76, 0], ['SOLAR', 74, 0], ...ring.landmarks],
    },
    theme: {
      skyTop: '#2e6fd1', skyHorizon: '#ffe4b6', skyBottom: '#f0c78c', fog: '#f1dbb6', fogNear: 100, fogFar: 480,
      sun: '#fff0cc', sunIntensity: 3, sunDir: [.42, .78, .3], hemiSky: '#e2efff', hemiGround: '#d9a46b',
      hemiIntensity: 1.45, exposure: 1, clouds: .3, cloudTint: '#fff4e4', envIntensity: .65,
      palette: { sand: '#e6c189', reef: '#bf6f40', brick_tan: '#e8b57d', plaster_rust: '#cf5a2e', timber: '#74462e', metal_yellow: '#f2b93a' },
    },
    menuCam: [[64, 38, 74, 0, 12, 0], [-120, 30, -40, -20, 6, 0], [90, 26, -120, 50, 6, -60]],
    decor: { cacti },
  };
}

// ---------------------------------------------------------------- Timberfall (forest valley)

const TIMBER_PALETTE: Palette = {
  wall: 'plaster', wall2: 'brick', trim: 'trim', roof: 'roof', windows: 'window_warm', rock: 'reef', deck: 'timber', accent: 'wood',
  containers: ['container_green', 'container_red', 'container_blue', 'container_yellow'],
};
const TIMBER_PLAN = plan(`
  O    -    R90  T    -    F90
  D90  Y    -    S90  P    O180
  T180 P90            R    -
  -    R180           Y90  D
  F    S    O90  -    T90  P180
  Y180 -    D180 F180 S    R`,
['RANGER POST', 'OLD CHAPEL', 'HIGHLANDS', 'HOLDFAST', 'LUMBER DEPOT', 'CRAGS', 'ROPE BRIDGE', 'VILLAGE', 'HUNTING LODGE',
  'STONE STEPS', 'HAMLET', 'ABBEY', 'FALLS', 'RAIL YARD', 'STOCKADE', 'HIGH SPAN', 'FIRE TOWER', 'TERRACES', 'MARKET',
  'TIMBER MILL', 'BASTION', 'SKYLINE', 'COVENANT', 'OLD QUARRY', 'WATCHPOINT']);

function timberfall(): MapDef {
  const b = field(BIG_HALF, 'yard');
  const ring = buildDistricts(TIMBER_PALETTE, GRID, TIMBER_PLAN, 7717, { half: BIG_HALF, core: 98, scatter: 160 });
  // The Keep: a castle on a two-step hill, a pad up to its tower roof.
  b.push(box(0, 0, 0, 48, 3, 48, 'reef'), box(0, 3, 0, 34, 3, 34, 'reef'),
    ...tower(0, 0, 10, 10, 10, 'concrete_warm', { y: 6, windows: 'window_warm', roof: 'roof' }));
  const keep = fourWays({
    b: [
      ramp(0, 0, -31, 8, 3, 14, 0, 'reef'), ramp(0, 3, -20, 6, 3, 6, 0, 'reef'),
      ...wall('x', -14, 14, -14, 6, 4, .8, 'brick_dark', [{ at: 0, w: 4, y1: 3.2 }]),
      ...tower(-14, -14, 5, 5, 7, 'brick_dark', { y: 6, roof: 'roof' }),
      crate(-8, 6, -10, 1.6), crate(9, 3, -20, 1.4),
    ],
    chests: [[8, 6, -8], [-14, 3, -20]], gold: [],
  });
  b.push(...keep.b, ...pad(0, 6, -9, 18, [0, 3]));
  const extra: V3[] = [...keep.chests], rare: V3[] = [[0, 16.1, 0]];
  // River to the east between raised banks, crossed by three timber bridges.
  b.push(box(52, 0, 0, 16, 2.5, 196, 'reef'), box(80, 0, 0, 16, 2.5, 196, 'reef'), box(66, 0, 0, 12, .05, 196, 'lagoon', BF.DECOR));
  for (const z of [-60, 0, 60]) b.push(box(66, 2.1, z, 16, .4, 5, 'timber', BF.HANGING));
  for (const z of [-80, -30, 30, 80]) {
    b.push(ramp(39.5, 0, z, 6, 2.5, 9, 90, 'reef'), ramp(91.5, 0, z, 6, 2.5, 7, -90, 'reef'), box(61.5, 0, z + 8, 3, 1.25, 4, 'reef'),
      box(70.5, 0, z - 8, 3, 1.25, 4, 'reef'));
  }
  extra.push([66, 0, -30], [66, 0, 30], [52, 2.5, -45], [80, 2.5, 45]);
  rare.push([66, 2.5, 0]);
  // Sawmill and its log piles.
  b.push(...tower(-60, -62, 20, 12, 6, 'timber', { parapet: 0, windows: 'window_warm', roof: 'roof' }),
    box(-60, 6.1, -56.15, 20, .9, .3, 'trim'), box(-60, 6.1, -67.85, 20, .9, .3, 'trim'), box(-69.85, 6.1, -62, .3, .9, 11.4, 'trim'),
    ramp(-45, 0, -62, 5, 6, 10, -90, 'timber'));
  for (const [x, z] of [[-70, -44], [-52, -42], [-78, -70]]) {
    for (let k = 0; k < 3; k++) b.push(box(x, k * 1.1, z, 9, 1.1, 3.3 - k * 1.1, 'wood', BF.NO_WALLRUN));
  }
  extra.push([-60, 6.1, -62], [-60, 0, -48], [-82, 0, -56]);
  // Log yard with a crane.
  b.push(box(-60, 0, 50, 2, 11, 2, 'metal_yellow'), box(-54, 11, 50, 14, .8, 2, 'metal_yellow', BF.HANGING), ...pad(-60, 0, 45, 18, [0, 4]),
    ...container(-72, 0, 62, 90, 'container_green'), ...container(-46, 0, 66, 0, 'container_red'), ...container(-46, 2.6, 66, 0, 'container_yellow'));
  for (const [x, z] of [[-74, 40], [-48, 46], [-62, 74]]) {
    for (let k = 0; k < 3; k++) b.push(box(x, k * 1.1, z, 3.3 - k * 1.1, 1.1, 9, 'wood', BF.NO_WALLRUN));
  }
  extra.push([-62, 0, 58], [-46, 5.2, 66]);
  rare.push([-60, 11.8, 50]);
  // Barn, silo and hay bales north of the keep.
  b.push(...tower(15, 70, 16, 12, 7, 'plaster_rust', { parapet: 0, windows: 'window_warm', roof: 'timber' }), ramp(15, 0, 56, 6, 7, 16, 0, 'timber'),
    box(-12, 0, 72, 6, 14, 6, 'metal'), box(-12, 14, 72, 7, .6, 7, 'metal_dark'), ...pad(-12, 0, 63, 21, [0, 3]),
    crate(2, 0, 58, 1.8, 'crate_green'), crate(30, 0, 62, 1.8, 'crate_green'), crate(4, 0, 84, 1.4, 'crate_green'));
  extra.push([15, 7.1, 72], [0, 0, 64], [28, 0, 82]);
  // Fire watchtower to the south.
  b.push(...tower(18, -70, 6, 6, 12, 'timber', { parapet: 0, roof: 'timber' }), box(18, 12.1, -72.85, 6, .9, .3, 'trim'), box(18, 12.1, -67.15, 6, .9, .3, 'trim'),
    box(20.85, 12.1, -70, .3, .9, 5.4, 'trim'), ...pad(11, 0, -70, 22, [3, 0]), box(30, 0, -60, 6, 2.4, 4, 'reef', BF.NO_WALLRUN, 45));
  extra.push([18, 0, -56], [-20, 0, -78]);
  rare.push([18, 12.1, -70]);
  b.push(...ring.brushes);
  const trees = props(b, ring, [...extra, ...rare].map(([x, , z]) => [x, z, 4] as V3), 420, 9001, 2.2, [7, 14],
    (x, z) => x > 40 && x < 96 && Math.abs(z) < 100);
  return {
    id: 'timberfall', name: 'Timberfall', tagline: 'A sprawling forest valley. Hold the Keep or lose them in the pines.',
    modes: ['royale'], brushes: b, spawns: ring.spawns, killY: -18,
    royale: {
      half: BIG_HALF, seconds: BIG_SECONDS, chests: caches(ring.spawns, [...extra, ...ring.chests], [...rare, ...ring.gold]),
      landmarks: [['KEEP', 0, 0], ['RIVER', 66, -86], ['SAWMILL', -60, -78], ['LOG YARD', -60, 84], ['BARN', 15, 90], ...ring.landmarks],
    },
    theme: {
      skyTop: '#3b79c7', skyHorizon: '#ffe8c2', skyBottom: '#a9c79b', fog: '#cfe0cf', fogNear: 95, fogFar: 460,
      sun: '#ffe1ae', sunIntensity: 2.8, sunDir: [-.5, .62, .4], hemiSky: '#d8ebff', hemiGround: '#6c9656',
      hemiIntensity: 1.35, exposure: .98, clouds: .5, cloudTint: '#ffffff', envIntensity: .6,
      palette: { yard: '#5f8b3d', reef: '#7c7869', lagoon: '#2a8ea3', plaster_rust: '#b8452a', brick_dark: '#5d4a46' },
    },
    menuCam: [[52, 34, 70, 0, 10, 0], [120, 26, -40, 66, 3, 0], [-110, 30, 90, -60, 6, 50]],
    decor: { trees },
  };
}

export const SUNSCAR = sunscar();
export const TIMBERFALL = timberfall();
