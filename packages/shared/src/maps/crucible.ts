import { BF } from '../physics/brush';
import { MapDef, SpawnDef } from './types';
import { B, box, ramp, clip, pad, strip, mirrorX } from './kit';

/**
 * CRUCIBLE — compact 1v1 arena (60 x 34 m).
 * Mirror-symmetric: raised spawn decks at each end, wall-run fins flanking a central tower
 * (jump pads on both sides), side ledges with ramps, and floating platforms that let a duelist
 * rotate high without ever losing sight lines for long.
 */
const half: B = [];

// spawn deck + ramp + deck cover
half.push(box(-25, 0, 0, 8, 2, 12, 'arena_grey'));
half.push(strip(-21.02, 1.6, 0, 0.05, 0.15, 12, 'neon_b'));
half.push(ramp(-19, 0, 0, 4, 2, 4, -90, 'arena_white'));
half.push(box(-21.6, 2, -4.6, 0.6, 1.1, 2.8, 'arena_white'), box(-21.6, 2, 4.6, 0.6, 1.1, 2.8, 'arena_white'));
half.push(box(-28.4, 2, 0, 1.2, 3.2, 6, 'arena_dark'));

// side ledges (wall-runnable inner faces) with ramps up from the deck corners
for (const sz of [-1, 1]) {
  half.push(box(-14, 0, sz * 13, 16, 3, 4, 'arena_dark'));
  half.push(strip(-14, 2.9, sz * 10.98, 16, 0.06, 0.04, 'neon_a'));
  half.push(ramp(-25, 0, sz * 13, 4, 3, 6, 90, 'arena_grey'));
  half.push(box(-12, 3, sz * 14.4, 3, 1.1, 0.6, 'arena_white'));
  // wall-run fin along the mid lane
  half.push(box(-9, 0, sz * 6.5, 8, 4.5, 0.6, 'arena_white'));
  half.push(strip(-9, 4.4, sz * 6.18, 8, 0.06, 0.04, 'neon_b'), strip(-9, 4.4, sz * 6.82, 8, 0.06, 0.04, 'neon_b'));
  // floating platform on a pylon between ledge and tower
  half.push(box(-6, 0, sz * 8.5, 0.6, 3.4, 0.6, 'arena_dark'));
  half.push(box(-6, 3.4, sz * 8.5, 3, 0.4, 3, 'arena_accent', BF.NO_WALLRUN));
  half.push(strip(-6, 3.38, sz * 8.5, 3.02, 0.04, 3.02, 'neon_b'));
  // low cover in the lane
  half.push(box(-15, 0, sz * 3.2, 1, 1.2, 2.4, 'arena_white'));
}
half.push(box(-11, 0, 0, 1, 1.3, 2.6, 'arena_grey'));
half.push(...pad(-4.6, 0, 0, 13.5, [1.6, 0]));

const b: B = [...half, ...mirrorX(half)];
// central tower
b.push(box(0, 0, 0, 5, 4, 5, 'arena_grey'), strip(0, 4, 0, 5.04, 0.05, 5.04, 'neon_a'));
b.push(box(0, 4, 2.2, 2.4, 1.1, 0.6, 'arena_white'), box(0, 4, -2.2, 2.4, 1.1, 0.6, 'arena_white'));
// floor & boundary
b.push(box(0, -1, 0, 64, 1, 38, 'arena_floor', BF.NO_WALLRUN));
b.push(box(-31, 0, 0, 2, 12, 34, 'arena_dark'), box(31, 0, 0, 2, 12, 34, 'arena_dark'));
b.push(box(0, 0, -18, 64, 12, 2, 'arena_dark'), box(0, 0, 18, 64, 12, 2, 'arena_dark'));
for (const x of [-20, 0, 20]) b.push(strip(x, 9, -16.95, 10, 0.2, 0.1, 'neon_b'), strip(x, 9, 16.95, 10, 0.2, 0.1, 'neon_b'));
b.push(strip(-29.95, 9, 0, 0.1, 0.2, 20, 'neon_b'), strip(29.95, 9, 0, 0.1, 0.2, 20, 'neon_c'));
b.push(clip(0, 12, -18, 64, 30, 2), clip(0, 12, 18, 64, 30, 2), clip(-31, 12, 0, 2, 30, 34), clip(31, 12, 0, 2, 30, 34));

const duelA: SpawnDef = { p: [-25, 2, 0], yaw: -90, team: 0 };
const duelB: SpawnDef = { p: [25, 2, 0], yaw: 90, team: 1 };
const spawns: SpawnDef[] = [
  duelA, { p: [-26, 2, -4], yaw: -90, team: 0 }, { p: [-26, 2, 4], yaw: -90, team: 0 }, { p: [-16, 3, -13], yaw: -90, team: 0 }, { p: [-16, 3, 13], yaw: -90, team: 0 },
  duelB, { p: [26, 2, -4], yaw: 90, team: 1 }, { p: [26, 2, 4], yaw: 90, team: 1 }, { p: [16, 3, -13], yaw: 90, team: 1 }, { p: [16, 3, 13], yaw: 90, team: 1 },
];

export const CRUCIBLE: MapDef = {
  id: 'crucible',
  name: 'Crucible',
  tagline: 'Compact 1v1 arena. Fins, ledges and a tower to fight over.',
  theme: {
    skyTop: '#46597a', skyHorizon: '#e6c9a8', skyBottom: '#8f8a86', fog: '#c9b9a8', fogNear: 60, fogFar: 240,
    sun: '#ffd9ae', sunIntensity: 2.8, sunDir: [-0.5, 0.55, 0.45], hemiSky: '#c8d6ea', hemiGround: '#6f665e', hemiIntensity: 1.0, exposure: 1.0,
    clouds: 0.5, cloudTint: '#ffe9d4', envIntensity: 0.7,
  },
  brushes: b,
  spawns,
  duelSpawns: [duelA, duelB],
  killY: -15,
  modes: ['duel', 'ffa'],
  menuCam: [[-22, 12, 14, 0, 3, 0], [22, 13, 14, 0, 3, 0], [22, 11, -14, 0, 3, 0], [-22, 14, -14, 0, 3, 0]],
};
