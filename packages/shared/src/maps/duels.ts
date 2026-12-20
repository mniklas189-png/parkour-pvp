import { MapDef, SpawnDef } from './types';
import { B, box, catwalk, clip, container, crate, mirrorXZ, pad, ramp, strip, tower, tree, wall } from './kit';
import { ARENA } from './arena';
import { INDUSTRIAL } from './industrial';
import { SUNFALL } from './sunfall';
import { CRUCIBLE } from './crucible';

// Build opposite rotations of the same approach, including every boost vector.
// X and Z measure from centre to the inside face of each boundary.
function court(id: string, name: string, tagline: string, theme: MapDef['theme'],
  X: number, Z: number, floor: string, edge: string, height: number, half: B, centre: B): MapDef {
  const b: B = [box(0, -1, 0, X*2+2, 1, Z*2+2, floor), ...half, ...mirrorXZ(half), ...centre];
  for (const s of [-1, 1]) {
    const light = s < 0 ? 'neon_b' : 'neon_c';
    b.push(box(s*(X+.5), 0, 0, 1, 7, Z*2, edge), box(0, 0, s*(Z+.5), X*2+2, 7, 1, edge),
      clip(s*(X+.5), 7, 0, 1, 40, Z*2), clip(0, 7, s*(Z+.5), X*2+2, 40, 1),
      strip(s*(X+.5), 7, 0, 1, .12, Z*2, light), strip(0, 7, s*(Z+.5), X*2+2, .12, 1, light));
    for (let x = 4; x < X; x += 8) {
      for (const d of [-1,1]) b.push(strip(x*d, 1, s*(Z-.04), .18, 5, .08, d < 0 ? 'neon_b' : 'neon_c'));
    }
  }
  const spawns: [SpawnDef, SpawnDef] = [
    { p: [4-X, height, 0], yaw: -90, team: 0 }, { p: [X-4, height, 0], yaw: 90, team: 1 },
  ];
  return { id, name, tagline, theme, court: [X, Z], brushes: b, modes: ['duel'], spawns, duelSpawns: spawns, killY: -10,
    menuCam: [[4-X, 10, Z-2, 2, 2, 0], [X-5, 12, Z-3, 0, 2, 0], [X-4, 9, 2-Z, 0, 2, 0]] };
}

export const PULSE = court('pulse', 'Pulse', 'Close quarters. Vault the fins or slide around the core.',
  ARENA.theme, 16, 11, 'arena_floor', 'arena_dark', 0, [
    box(-8, 0, 3, 1, 3.8, 6, 'arena_white'), strip(-8, 3.8, 3, 1, .1, 6),
    box(-8, 0, -4, 5, 1.15, 1, 'arena_accent'),
    box(-3, 0, -8, 6, 1.8, 3, 'arena_grey'), ramp(-8, 0, -8, 3, 1.8, 4, 90, 'arena_white'),
    strip(-3, 1.7, -6.47, 6, .1, .06, 'neon_b'),
  ], [
    box(0, 0, 0, 3, 3.15, 5, 'arena_dark'), strip(0, 3, 0, 3.04, .15, 5.04, 'neon_c'),
    box(0, 3.15, 0, 3.4, .25, 5.4, 'arena_white'),
  ]);

export const HOIST = court('hoist', 'Hoist', 'Race up the freight bridge or ambush from beneath.',
  INDUSTRIAL.theme, 23, 16, 'yard', 'cladding_blue', 0, [
    ...container(-13, 0, -2, 90, 'container_red'), ...container(-15, 0, 9, 0, 'container_blue'),
    ...container(-8, 0, 6, 90, 'container_yellow'), crate(-11, 0, 4, 1.3),
    ...rampToBridge(), box(-5, 0, -3, 2, 1.2, 3, 'concrete'),
    ...container(-17, 0, -11, 0, 'container_white'), crate(-12, 0, -14, 1.6),
  ], [
    ...catwalk('z', -10, 10, 0, 4, 4, { rail: false, legs: 3, legMat: 'metal_yellow' }),
    box(0, 0, 0, 3, 3.8, 3, 'metal_dark'),
    ...container(0, 4, 0, 90, 'container_green'),
  ]);

function rampToBridge(): B {
  return [box(0, 0, -11.5, 4, 4, 3, 'metal_dark'), ramp(-6, 0, -11.5, 3, 4, 8, 90, 'metal_yellow')];
}

export const SOLSTICE = court('solstice', 'Solstice', 'A walled garden with twin galleries and a bell tower.',
  SUNFALL.theme, 30, 21, 'sidewalk', 'brick_tan', 2, [
    box(-26, 0, 0, 8, 2, 14, 'plaster'), ramp(-19, 0, 0, 5, 2, 6, -90, 'brick_tan'),
    box(-23, 2, 4, 1, 1.2, 4, 'plaster_teal'), ...tree(-26, 0, 14, 6),
    ...wall('x', -18, 6, -10, 0, 4, 1, 'plaster', [-14,-6,2].map(at => ({at, w: 4, y1: 3}))),
    box(-6, 4, -12, 24, .4, 6, 'plaster_teal'),
    ...[-17,-9,-1,5].map(x => box(x, 0, -14, 1, 4, 1, 'brick_tan')),
    ramp(-22, 0, -12, 5, 4.4, 8, 90, 'plaster_rust'),
    ...tree(12, 0, -16, 6), box(-12, 0, 4, 3, 3, 6, 'plaster_rust'),
    box(-9, 0, -4, 6, 1.2, 1, 'plaster_teal'), ...pad(-5, 0, 0, 17, [4, 0]),
  ], [
    ...tower(0, 0, 6, 6, 6, 'plaster', { windows: 'window_warm', parapet: 0, roof: 'plaster_teal' }),
    ...[-2,2].flatMap(x => [-2,2].map(z => box(x, 6.1, z, .6, 3, .6, 'timber'))),
    box(0, 9.1, 0, 6, .4, 6, 'plaster_rust'), box(0, 8, 0, 1, 1.1, 1, 'metal_yellow'),
  ]);

export const OVERPASS = court('overpass', 'Overpass', 'Long rooftop angles above a covered express lane.',
  CRUCIBLE.theme, 39, 24, 'asphalt', 'concrete_dark', 4.1, [
    ...tower(-33, 0, 12, 16, 4, 'brick', { windows: 'window_warm', parapet: 0 }),
    ramp(-23, 0, 0, 5, 4, 8, -90, 'concrete'), box(-29, 4.1, -3, 1, 1.2, 5, 'metal'),
    ...tower(-20, -16, 18, 10, 7, 'brick_tan', { windows: 'window_cool', parapet: 0 }),
    ramp(-33, 0, -16, 5, 7, 8, 90, 'concrete_dark'),
    ...catwalk('x', -11, 11, -16, 7, 4, { railSides: ['a'] }),
    ...tower(15, -16, 8, 8, 7, 'brick', { parapet: 0, windows: 'window_warm' }),
    ...pad(22, 0, -16, 19, [-6,0]), ...container(-15, 0, 5, 90, 'container_blue'),
    box(-12, 0, -4, 8, 5, 1, 'concrete'), ...pad(-6, 0, 6, 17, [4,0]),
    ...container(-31, 0, 16, 0, 'container_yellow'),
  ], [
    ...catwalk('z', -14, 14, 0, 7, 4, { rail: false, legs: 4 }),
    box(0, 0, 0, 4, 6.8, 5, 'concrete'), box(0, 7, 0, 3, 1.1, 3, 'metal'),
  ]);
