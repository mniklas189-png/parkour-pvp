import { BF } from '../physics/brush';
import { MapDef, SpawnDef } from './types';
import { B, box, ramp, decor, clip, pad, stairs, wall, strip, crate, catwalk, container, tower, dumpster, acUnit } from './kit';

/**
 * KILN WORKS — Industrial Complex.
 * Two warehouses facing off across a container yard under a gantry crane.
 * Routes: rack-top running and catwalk loops inside, a crawl-height vent duct (slide it),
 * a hanging container, the gantry high road, loading-dock trailers and a silo ring.
 */
const b: B = [];

// ------------------------------------------------------------ ground & boundary
b.push(box(0, -1, 0, 160, 1, 140, 'yard', BF.NO_WALLRUN));
for (let x = -56; x <= 56; x += 8) b.push(decor(x, 0.005, 0, 0.15, 0.01, 54, 'paint_yellow'));
b.push(decor(0, 0.006, -31.5, 112, 0.01, 0.3, 'hazard'), decor(0, 0.006, 31.5, 112, 0.01, 0.3, 'hazard'));
// perimeter: factory walls & stacks
for (const [x, z, w, d, h, m] of [
  [-68, 0, 12, 130, 18, 'cladding'], [68, 0, 12, 130, 18, 'cladding'], [0, -62, 124, 12, 16, 'concrete'], [0, 62, 124, 12, 14, 'concrete'],
] as [number, number, number, number, number, string][]) b.push(...tower(x, z, w, d, h, m, { windows: 'window_dark', parapet: 0, bands: 2 }));
for (const [x, z] of [[-50, -62], [-20, -62], [30, -62], [62, -40], [62, 30], [-62, 40]]) b.push(box(x, 16, z, 3, 20, 3, 'brick_dark'), strip(x, 34, z, 3.1, 0.4, 3.1, 'neon_c'));
b.push(clip(0, 0, -56, 124, 60, 1), clip(0, 0, 56, 124, 60, 1), clip(-62, 0, 0, 1, 60, 112), clip(62, 0, 0, 1, 60, 112));
// sodium lamps on the perimeter walls
for (let x = -48; x <= 48; x += 16) { b.push(decor(x, 9, -55.9, 1.2, 0.3, 0.2, 'neon_d'), decor(x, 9, 55.9, 1.2, 0.3, 0.2, 'neon_d')); }

// ------------------------------------------------------------ WEST WAREHOUSE (x -50..-14, z -30..10, h 12)
{
  const H = 12, T = 0.6;
  b.push(...wall('x', -50, -14, -29.7, 0, H, T, 'cladding_blue', [{ at: -40, w: 4, y1: 4 }, { at: -24, w: 3, y0: 6.5, y1: 8 }, { at: -32, w: 3, y0: 6.5, y1: 8 }]));
  b.push(...wall('x', -50, -14, 9.7, 0, H, T, 'cladding_blue', [{ at: -20, w: 6, y1: 5 }, { at: -38, w: 3, y0: 6.5, y1: 8 }]));
  b.push(...wall('z', -29.4, 9.4, -49.7, 0, H, T, 'cladding_blue'));
  b.push(...wall('z', -29.4, 9.4, -14.3, 0, H, T, 'cladding_blue', [{ at: -10, w: 8, y1: 6 }, { at: 4, w: 4, y1: 4 }, { at: -22, w: 3, y0: 6.5, y1: 8 }]));
  // roof with a skylight slot you can drop through
  b.push(box(-44, H, -10, 12, 0.5, 40, 'panel_grey'), box(-21, H, -10, 14, 0.5, 40, 'panel_grey'));
  b.push(box(-33, H, -27, 10, 0.5, 6, 'metal_dark'), box(-33, H, 7, 10, 0.5, 6, 'metal_dark'));
  b.push(box(-33, H + 0.5, -10, 10.4, 0.3, 0.3, 'metal_dark'), strip(-33, H + .8, -10, 10, .05, .2, 'neon_b'));
  // exterior stairs to the roof along the south face
  b.push(...stairs(-48.5, 0, 10.8, 1.6, 12.5 / 42, 0.5, 42, 90, 'concrete'));
  b.push(box(-26.5, 0, 10.8, 2, 12.5, 1.6, 'concrete'));
  b.push(...acUnit(-44, H + 0.5, -22), ...acUnit(-20, H + 0.5, 2, 90), box(-22, H + 0.5, -24, 3, 2.6, 3, 'metal'));
  // interior catwalk loop at 5 m (stairs in the NW corner)
  const C = 5;
  b.push(...catwalk('x', -49.4, -14.6, -28.4, C, 2, { railSides: ['b'], legs: 5 }));
  b.push(...catwalk('x', -49.4, -14.6, 8.4, C, 2, { railSides: ['a'], legs: 5 }));
  b.push(...catwalk('z', -27.4, 7.4, -48.4, C, 2, { rail: false, legs: 4 }));
  b.push(...catwalk('z', -27.4, 7.4, -15.6, C, 2, { railSides: ['a'], legs: 4 }));
  b.push(...wall('z', -27.4, 7.4, -47.45, C, 1, .1, 'rail', [{ at: -21.5, w: 2, y1: 1 }], BF.BULLET_PASS),
    box(-46.4, 0, -21.5, 2, C, 2, 'metal_dark'));
  b.push(...stairs(-46.4, 0, -12, 2, C / 17, 0.5, 17, 180, 'metal_yellow'));
  // storage racks you can climb and run along (3.2 m)
  for (const x of [-40, -32, -24]) {
    b.push(box(x, 0, -10, 1.6, 3.2, 18, 'metal_yellow'));
    b.push(crate(x, 3.2, -16, 1.2), crate(x, 3.2, -3, 1.2, 'crate_green'));
    b.push(strip(x, 3.2, -10, 1.62, 0.05, 0.1, 'hazard'));
  }
  // forklift + pallets + low cover
  b.push(box(-36, 0, 4, 2.2, 1.4, 1.2, 'metal_yellow', 0, 30), box(-36, 1.4, 4, 1.2, 1.2, 1.1, 'metal_dark', 0, 30));
  b.push(crate(-20, 0, -24, 1.4), crate(-21.4, 0, -24, 1.4), crate(-20.7, 1.4, -24, 1.4), crate(-44, 0, -25, 1.2), crate(-26, 0, 5, 1.2, 'crate_green'));
  b.push(box(-28, 0, -22, 4, 1.1, 1.2, 'concrete'), box(-44, 0, 2, 1.2, 1.1, 4, 'concrete'));
  for (const x of [-42, -32, -22]) b.push(decor(x, H - 0.3, -10, 0.4, 0.3, 30, 'lamp'));
}

// ------------------------------------------------------------ EAST WAREHOUSE (x 14..50, z -10..30, h 10)
{
  const H = 10, T = 0.6;
  b.push(...wall('z', -9.4, 29.4, 14.3, 0, H, T, 'cladding', [{ at: 0, w: 8, y1: 6 }, { at: 20, w: 4, y1: 4 }, { at: 12, w: 3, y0: 5.5, y1: 7 }]));
  b.push(...wall('z', -9.4, 29.4, 49.7, 0, H, T, 'cladding'));
  b.push(...wall('x', 14, 50, -9.7, 0, H, T, 'cladding', [{ at: 24, w: 4, y1: 4 }, { at: 40, w: 6, y1: 5 }]));
  b.push(...wall('x', 14, 50, 29.7, 0, H, T, 'cladding', [{ at: 32, w: 8, y1: 6 }, { at: 20, w: 3, y0: 5.5, y1: 7 }]));
  b.push(box(32, H, 10, 36, 0.5, 40, 'panel_grey'));
  b.push(box(32, H + 0.5, 10, 35.4, 0.05, 39.4, 'roof', BF.NO_WALLRUN));
  b.push(...acUnit(22, H + 0.55, -4), ...acUnit(40, H + 0.55, 24, 90), box(44, H + 0.55, 2, 3, 2.6, 3, 'metal'));
  // mezzanine office (y 4) along the east wall
  b.push(box(44.7, 3.7, 10, 9.4, 0.3, 38.8, 'grate', BF.NO_WALLRUN));
  for (const z of [-8.5, 0, 10, 20, 28.5]) b.push(box(40.3, 0, z, 0.4, 3.7, 0.4, 'metal_dark'));
  b.push(...wall('z', -9.4, 29.4, 40.1, 4, 1, .1, 'rail', [{ at: 18.5, w: 2, y1: 1 }], BF.BULLET_PASS));
  b.push(...stairs(37, 0, 26, 2, 0.31, 0.5, 13, 180, 'metal_yellow'));
  b.push(box(38, 3.7, 18.5, 4, .3, 2, 'metal_dark'));
  b.push(...wall('x', 41, 49.4, -2, 4, 3, 0.3, 'panel_grey', [{ at: 44, w: 1.4, y1: 2.4 }]), box(45, 4, 2, 9, 3, 0.3, 'panel_grey'));
  b.push(decor(41.05, 5, 0, 0.06, 1.4, 3.6, 'window_cool'), box(45.2, 7, 0, 8.4, 0.2, 4.3, 'panel_grey'));
  // container rows inside (2-high, with a gap to slide through)
  b.push(...container(22, 0, -2, 90, 'container_blue'), ...container(22, 2.6, -2, 90, 'container_red'));
  b.push(...container(22, 0, 12, 90, 'container_green'));
  b.push(...container(30, 0, 22, 0, 'container_yellow'), ...container(30, 2.6, 22, 0, 'container_white'));
  b.push(...container(32, 0, 4, 0, 'container_red'));
  b.push(crate(28, 0, 12, 1.4), crate(29.4, 0, 12, 1.4), crate(28.7, 1.4, 12, 1.4), crate(34, 0, -6, 1.2));
  for (const z of [0, 20]) b.push(decor(28, H - 0.3, z, 20, 0.3, 0.4, 'lamp'));
  // overhead crane rail (decor) + hanging hook
  b.push(decor(32, H - 1.2, -8.9, 35, 0.8, 0.6, 'metal_yellow'), decor(32, H - 1.2, 28.9, 35, 0.8, 0.6, 'metal_yellow'), decor(28, H - 1.2, 10, 1.2, 0.8, 37.2, 'metal_yellow'));
}

// ------------------------------------------------------------ CENTRAL YARD: gantry crane, hanging container, stacks
{
  const top = 14;
  for (const z of [-22, 22]) {
    for (const x of [-11, 11]) b.push(box(x, 0, z, 1.4, top, 1.4, 'metal_yellow'), strip(x, 2, z, 1.42, 0.3, 1.42, 'hazard'));
    b.push(box(0, top, z, 24, 1.4, 1.4, 'metal_yellow'));
  }
  b.push(box(0, top + 1.4, 0, 5, 0.3, 45.4, 'grate', BF.NO_WALLRUN));
  b.push(box(-2.4, top + 1.7, 0, 0.1, 1.0, 45, 'rail', BF.BULLET_PASS), box(2.4, top + 1.7, 0, 0.1, 1.0, 45, 'rail', BF.BULLET_PASS));
  b.push(box(0, top - 1.2, 4, 3, 2.6, 3, 'metal_dark'));
  // trolley cables and a hanging container (intentionally suspended)
  b.push(box(-0.8, 6.9, 4, 0.08, 5.9, 0.08, 'metal_dark', BF.HANGING | BF.DECOR), box(0.8, 6.9, 4, 0.08, 5.9, 0.08, 'metal_dark', BF.HANGING | BF.DECOR));
  b.push({ p: [0, 4.3, 4], s: [6, 2.6, 2.4], mat: 'container_red', flags: BF.HANGING });
  // jump pads up to the gantry and between areas
  b.push(...pad(0, 0, -27, 26, [0, 4.5]));
  b.push(...pad(0, 0, 27, 26, [0, -4.5]));
  // container stacks forming lanes
  b.push(...container(-7, 0, -12, 0, 'container_blue'), ...container(-7, 2.6, -12, 0, 'container_green'));
  b.push(...container(7, 0, -6, 0, 'container_yellow'));
  b.push(...container(-6, 0, 14, 90, 'container_white'), ...container(-6, 2.6, 14, 90, 'container_red'));
  b.push(...container(8, 0, 13, 0, 'container_green'));
  // raised container on blocks: slide under it
  b.push(box(-4.5, 0, -24, 1.2, 1.35, 2.4, 'concrete'), box(4.5, 0, -24, 1.2, 1.35, 2.4, 'concrete'));
  b.push(box(0, 1.35, -24, 10, 2.6, 2.4, 'container_blue'));
  b.push(crate(9, 0, 0, 1.2), crate(-10, 0, 3, 1.2, 'crate_green'), dumpster(7.4, 0, 22, 0, 'container_blue'));
  b.push(box(-2, 0, -2, 1.2, 1.1, 4, 'concrete'), box(2, 0, 9, 4, 1.1, 1.2, 'concrete'));
}

// ------------------------------------------------------------ NORTH: vent duct system (crawl/slide tunnel)
{
  const z0 = -44, W = 2.2, IN = 1.3, TH = 0.4;
  const duct = (x0: number, x1: number) => {
    const mid = (x0 + x1) / 2, len = x1 - x0;
    b.push(box(mid, 0, z0 - W / 2 - 0.25, len, IN + TH, 0.5, 'metal'), box(mid, 0, z0 + W / 2 + 0.25, len, IN + TH, 0.5, 'metal'));
    b.push(box(mid, IN, z0, len, TH, W, 'metal'));
  };
  duct(-46, -20); duct(-16, 16); duct(20, 46);
  // junction boxes (fans) between duct segments — duct openings face each other
  for (const x of [-18, 18]) { b.push(box(x, IN + TH, z0, 4, 3, 4, 'metal_dark'), strip(x, IN + TH + 3, z0, 4.02, 0.06, 4.02, 'neon_b')); b.push(box(x - 1.6, 0, z0 - 1.6, 0.8, IN + TH, 0.8, 'metal_dark'), box(x + 1.6, 0, z0 + 1.6, 0.8, IN + TH, 0.8, 'metal_dark'), box(x + 1.6, 0, z0 - 1.6, 0.8, IN + TH, 0.8, 'metal_dark'), box(x - 1.6, 0, z0 + 1.6, 0.8, IN + TH, 0.8, 'metal_dark')); }
  b.push(decor(0, 0.01, z0, 92, 0.02, W, 'neon_d'));
  // branch into the west warehouse north door
  b.push(box(-40, 0, -37.2, 0.5, IN + TH, 5.4, 'metal'), box(-40, 0, -32.6, 3.4, 0.4, 3, 'metal_dark'));
  // big exhaust stacks + blocks on top of the duct for vertical play
  for (const x of [-30, 0, 30]) { b.push(box(x, IN + TH, z0, 3, 1.4, 3, 'metal_dark'), box(x, IN + TH + 1.4, z0, 2, 14, 2, 'brick_dark'), strip(x, IN + TH + 15.2, z0, 2.02, 0.3, 2.02, 'neon_c')); }
  // a raised walkway north of the duct
  b.push(...catwalk('x', -47, 47, -51, 3.4, 3, { mat: 'grate', railSides: ['a'], legs: 10 }));
  b.push(ramp(-48.5, 0, -46, 3, 3.4, 4, 180, 'metal_yellow'), ramp(48.5, 0, -46, 3, 3.4, 4, 180, 'metal_yellow'));
  b.push(box(-48.5, 0, -50.5, 3, 3.4, 5, 'metal_dark'), box(48.5, 0, -50.5, 3, 3.4, 5, 'metal_dark'));
}

// ------------------------------------------------------------ SOUTH: loading docks & trailers
{
  b.push(box(10, 0, 36, 50, 1.4, 8, 'concrete'));
  b.push(strip(10, 1.4, 31.98, 50, 0.08, 0.06, 'hazard'));
  b.push(...stairs(-17.5, 0, 36, 4, 0.28, 0.5, 5, 90, 'concrete'));
  for (const x of [-6, 8, 22]) {
    b.push(box(x, 1.1, 46, 2.6, 2.8, 12, 'container_white'), box(x, 0, 42, 2.2, 1.1, 1.5, 'metal_dark'), box(x, 0, 50.5, 2.2, 1.1, 2, 'metal_dark'));
    b.push(strip(x, 3.9, 46, 2.62, 0.05, 12, 'neon_d'));
  }
  b.push(box(34, 1.4, 38, 3, 1.2, 1.2, 'crate'), crate(0, 1.4, 34, 1.2), crate(1.2, 1.4, 34, 1.2), crate(-10, 1.4, 38, 1.2, 'crate_green'));
  b.push(box(40, 0, 44, 2.2, 1.4, 1.2, 'metal_yellow', 0, -20), box(40, 1.4, 44, 1.2, 1.2, 1.1, 'metal_dark', 0, -20));
}

// ------------------------------------------------------------ SW: silo cluster with ring catwalk
{
  const silos: [number, number][] = [[-45, 30], [-35, 42], [-48, 44]];
  for (const [x, z] of silos) {
    b.push(box(x, 0, z, 5, 15, 5, 'tank'), box(x, 0, z, 5, 15, 5, 'tank', 0, 45));
    b.push(box(x, 15, z, 3, 1.2, 3, 'metal_dark', 0, 22.5));
    b.push(strip(x, 6.9, z, 5.4, 0.08, 5.4, 'neon_d'));
  }
  // Split the rails and the north/south deck at the crossing.
  b.push(...catwalk('x', -48, -32, 36, 7, 2.6, { rail: false, legs: 2 }),
    ...catwalk('z', 30, 34.7, -40, 7, 2.6),
    ...catwalk('z', 37.3, 46, -40, 7, 2.6));
  for (const z of [34.75, 37.25]) {
    b.push(...wall('x', -48, -32, z, 7, 1, .1, 'rail', [{ at: -40, w: 2.6, y1: 1 }], BF.BULLET_PASS));
  }
  b.push(...stairs(-30, 0, 49, 2, 7 / 24, 0.5, 24, 180, 'metal_yellow'));
  b.push(box(-30.5, 0, 36, 3, 7, 2, 'metal_dark'));
  b.push(...container(-24, 0, 50, 0, 'container_green'), crate(-26, 0, 28, 1.4), crate(-24.6, 0, 28, 1.4));
}

// ------------------------------------------------------------ NE: cooling block
{
  b.push(...tower(40, -28, 16, 12, 6, 'concrete', { windows: 'window_dark', parapet: 0.9 }));
  b.push(box(36, 6.1, -28, 4, 3.5, 4, 'metal'), box(44, 6.1, -28, 4, 3.5, 4, 'metal'));
  b.push(strip(36, 9.6, -28, 3.2, 0.06, 3.2, 'neon_b'), strip(44, 9.6, -28, 3.2, 0.06, 3.2, 'neon_b'));
  b.push(...stairs(31, 0, -21, 2, .345, .5, 20, 180, 'metal'), box(31, 0, -32, 2, 6.9, 2, 'metal_dark'));
  b.push(dumpster(50, 0, -21, 0), crate(28, 0, -32, 1.2));
}

const spawns: SpawnDef[] = [
  { p: [-44, 0, -20], yaw: -90, team: 0 }, { p: [-28, 0, 0], yaw: -90, team: 0 }, { p: [-36, 0, -26], yaw: -45, team: 0 }, { p: [-48.4, 5.05, 0], yaw: -90, team: 0 },
  { p: [-40, 0, 24], yaw: -60, team: 0 }, { p: [-20, 0, 40], yaw: -120, team: 0 }, { p: [-30, 0, -50], yaw: -120, team: 0 },
  { p: [40, 0, 18], yaw: 90, team: 1 }, { p: [26, 0, 4], yaw: 90, team: 1 }, { p: [44.2, 0, -5.5], yaw: 90, team: 1 }, { p: [46, 0, -16], yaw: 120, team: 1 },
  { p: [20, 1.4, 36], yaw: 60, team: 1 }, { p: [30, 0, -50], yaw: 120, team: 1 }, { p: [24, 0, 52], yaw: 90, team: 1 },
  { p: [0, 0, -36], yaw: 180, team: 0 }, { p: [-4, 0, 29], yaw: 0, team: 1 },
];

export const INDUSTRIAL: MapDef = {
  id: 'industrial',
  name: 'Kiln Works',
  tagline: 'Industrial complex. Warehouses, vents, containers and a gantry.',
  theme: {
    skyTop: '#3a5a72', skyHorizon: '#b7c3c4', skyBottom: '#4a5258', fog: '#8d9a9e', fogNear: 45, fogFar: 230,
    sun: '#ffd6a0', sunIntensity: 2.9, sunDir: [0.45, 0.68, -0.5], hemiSky: '#a9c2cc', hemiGround: '#5a4b3c', hemiIntensity: 1.1, exposure: 1.1,
    clouds: 0.6, cloudTint: '#c9cfd0', envIntensity: 0.7,
    palette: { metal: '#7b8a8f', concrete: '#9a9890', concrete_dark: '#6d6b66' },
  },
  brushes: b,
  spawns,
  trial: {
    start: { p: [-44, 0, 5], yaw: 0 },
    checkpoints: [
      { p: [-32, 3.2, -10], s: [2, 3, 18], cue: 'Run the middle rack' },        // run the middle rack
      { p: [-31, 5, -28.4], s: [36, 3, 2.4], cue: 'Climb to the catwalk' },      // north catwalk
      { p: [0, 0, -44], s: [4, 1.3, 2.2], cue: 'Slide through the vent' },         // slide through the vent
      { p: [0, 4.3 + 2.6, 4], s: [6, 3, 2.4], cue: 'Land on the hanging container' },     // land on the hanging container
      { p: [0, 15.4, 12], s: [5, 3, 6], cue: 'Climb the gantry' },           // gantry high road
      { p: [32, 10.5, 10], s: [30, 4, 30], cue: 'Cross to the warehouse roof' },        // east warehouse roof
      { p: [8, 1.4, 36], s: [20, 3, 8], cue: 'Drop to the loading dock' },           // finish on the loading dock
    ],
    gold: 58, silver: 75, bronze: 100,
  },
  killY: -15,
  modes: ['ffa', 'tdm', 'duel', 'trial'],
  menuCam: [[-6, 18, 40, 0, 8, 0], [30, 16, 34, 0, 6, -10], [10, 20, -30, -20, 4, 0], [-30, 22, -10, 10, 10, 10]],
};
