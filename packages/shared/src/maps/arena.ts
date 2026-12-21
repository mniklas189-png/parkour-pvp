import { BF, BrushDef } from '../physics/brush';
import { MapDef, SpawnDef } from './types';
import { B, box, ramp, decor, clip, pad, wall, strip, mirrorX } from './kit';

/**
 * HALCYON — Futuristic Arena.
 * Mirror-symmetric competitive layout: raised team bases with sniper nests, a covered north lane
 * lined with wall-run fins, a south sky-bridge lane on pylons, curved wall-run arcs around an open mid,
 * floating platforms and a central tower with a jump pad to the sky disc.
 */
const half: B = [];

// ------------------------------------------------------------ team base (x -50..-38)
half.push(box(-44, 0, 0, 12, 2, 26, 'arena_grey'));
half.push(strip(-38.02, 1.6, 0, 0.05, 0.15, 26, 'neon_b'));
half.push(ramp(-35, 0, -9, 4, 2, 6, -90, 'arena_white'), ramp(-35, 0, 9, 4, 2, 6, -90, 'arena_white'));
half.push(box(-47.5, 2, 0, 5, 4.5, 10, 'arena_dark'));
half.push(box(-45.05, 6.5, 0, 0.1, 0.9, 10, 'rail', BF.BULLET_PASS));
half.push(strip(-45.02, 6.3, 0, 0.05, 0.12, 10, 'neon_b'));
half.push(...pad(-41.5, 2, 0, 14.5, [-3.2, 0]));
// base cover
half.push(box(-38.6, 2, -4, 0.6, 1.2, 4, 'arena_white'), box(-38.6, 2, 6.5, 0.6, 1.2, 3, 'arena_white'), box(-42, 2, -10, 3, 1.2, 0.6, 'arena_white'));
// spawn alcoves under the nest
half.push(box(-43, 2, 11.5, 2, 3.5, 0.5, 'arena_grey'), box(-43, 2, -11.5, 2, 3.5, 0.5, 'arena_grey'));

// ------------------------------------------------------------ north lane: covered corridor with fins
half.push(...wall('x', -36, 0, -24, 0, 7, 0.8, 'arena_white', [{ at: -30, w: 4, y1: 3.2 }, { at: -18, w: 3, y0: 1.2, y1: 2.8 }, { at: -8, w: 4, y1: 3.2 }]));
half.push(box(-18, 7, -32, 36, 0.5, 16.8, 'arena_dark'));
half.push(strip(-18, 6.9, -24.45, 36, 0.06, 0.06, 'neon_a'));
for (const x of [-30, -20, -10]) {
  half.push(box(x, 0, -32, 6, 5, 0.6, 'arena_grey'));
  half.push(strip(x, 4.9, -31.68, 6, 0.06, 0.04, 'neon_b'), strip(x, 4.9, -32.32, 6, 0.06, 0.04, 'neon_b'));
}
half.push(box(-25, 0, -37.5, 1.2, 1.1, 3, 'arena_white'), box(-15, 0, -27.5, 1.2, 1.1, 3, 'arena_white'), box(-5, 0, -37.5, 1.2, 1.1, 3, 'arena_white'));
// lane roof access from the base: stairs-ramp
half.push(ramp(-40, 0, -30, 4, 7.5, 14, 0, 'arena_grey'));
half.push(box(-40, 0, -21, 4, 7.5, 4, 'arena_dark'),
  box(-37, 7, -23, 2, .5, 4, 'arena_dark'));
half.push(strip(-40, 7.5, -19.02, 4, 0.06, 0.05, 'neon_a'));

// ------------------------------------------------------------ south lane: sky bridges on pylons
const BY = 6;
half.push(box(-21, BY - 0.4, 31, 26, 0.4, 4, 'arena_white', BF.NO_WALLRUN));
for (const x of [-32, -24, -16, -9]) half.push(box(x, 0, 31, 0.8, BY - 0.4, 0.8, 'arena_dark'));
half.push(box(-21, BY, 29.05, 26, 0.9, 0.1, 'rail', BF.BULLET_PASS));
half.push(strip(-21, BY - 0.42, 31, 26, 0.04, 0.3, 'neon_b'));
half.push(ramp(-39, 0, 31, 4, BY, 10, 90, 'arena_grey'));
// ground cover under the bridges
half.push(box(-26, 0, 36, 4, 1.3, 1, 'arena_white'), box(-14, 0, 26, 1, 1.3, 4, 'arena_white'), box(-6, 0, 36.5, 3, 2.4, 3, 'arena_grey'));

// ------------------------------------------------------------ mid: curved wall-run arcs + floating platforms
const R = 17;
for (const a of [125, 140, 155]) {
  const rad = (a * Math.PI) / 180;
  const x = Math.cos(rad) * R, z = -Math.sin(rad) * R;
  half.push(box(x, 0, z, 0.6, 5.5, 5.6, 'arena_white', 0, a));
  half.push(box(x, 0, -z, 0.6, 5.5, 5.6, 'arena_white', 0, -a));
}
half.push(strip(-12.5, 5.5, -11.4, 0.7, 0.06, 0.7, 'neon_a'));
for (const z of [-12, 12]) {
  half.push(box(-24, 0, z, 0.7, 6.6, 0.7, 'arena_dark'));
  half.push(box(-24, 6.6, z, 5, 0.4, 5, 'arena_accent', BF.NO_WALLRUN));
  half.push(strip(-24, 6.58, z, 5.02, 0.04, 5.02, 'neon_b'));
}
half.push(...pad(-30, 0, 0, 16, [0, 0]));
half.push(box(-16, 0, 0, 1, 1.2, 6, 'arena_white'), box(-28, 0, -16, 4, 1.2, 1, 'arena_white'), box(-28, 0, 16, 4, 1.2, 1, 'arena_white'));

// ------------------------------------------------------------ assemble mirrored halves + centre
const b: B = [...half, ...mirrorX(half)];
// floor & boundary
b.push(box(0, -1, 0, 112, 1, 92, 'arena_floor', BF.NO_WALLRUN));
b.push(box(-51, 0, 0, 2, 14, 82, 'arena_dark'), box(51, 0, 0, 2, 14, 82, 'arena_dark'));
b.push(box(0, 0, -41, 104, 14, 2, 'arena_dark'), box(0, 0, 41, 104, 14, 2, 'arena_dark'));
for (const x of [-36, -18, 0, 18, 36]) { b.push(strip(x, 10, -39.95, 10, 0.2, 0.1, 'neon_b'), strip(x, 10, 39.95, 10, 0.2, 0.1, 'neon_b')); }
b.push(strip(-49.95, 10, 0, 0.1, 0.2, 60, 'neon_b'), strip(49.95, 10, 0, 0.1, 0.2, 60, 'neon_c'));
b.push(clip(0, 14, -41, 104, 40, 2), clip(0, 14, 41, 104, 40, 2), clip(-51, 14, 0, 2, 40, 82), clip(51, 14, 0, 2, 40, 82));
// centre tower: octagon base, pillar, sky disc
b.push(box(0, 0, 0, 9, 3, 9, 'arena_grey'), box(0, 0, 0, 9, 3, 9, 'arena_grey', 0, 45));
b.push(strip(0, 3, 0, 9.05, 0.05, 9.05, 'neon_a'));
b.push(ramp(0, 0, 7.6, 3, 3, 4, 180, 'arena_white'), ramp(0, 0, -7.6, 3, 3, 4, 0, 'arena_white'));
b.push(box(0, 3, 0, 1.6, 8, 1.6, 'arena_dark'));
b.push(box(0, 11, 0, 7, 0.4, 7, 'arena_accent', BF.NO_WALLRUN), strip(0, 11.4, 0, 7.02, 0.04, 7.02, 'neon_a'));
b.push(...pad(0, 3, 3.2, 18.6, [0, -2.2]), ...pad(0, 3, -3.2, 18.6, [0, 2.2]));
// mid-lane connectors (centre of north lane roof and sky bridge)
b.push(box(0, BY - 0.4, 31, 16, 0.4, 4, 'arena_white', BF.NO_WALLRUN), box(0, BY, 29.05, 16, 0.9, 0.1, 'rail', BF.BULLET_PASS));
b.push(box(0, BY, 32.5, 3, 2.5, 1, 'arena_grey'));
// orange team-side accents
const accent = (bs: BrushDef[]) => bs;
void accent;

const spawns: SpawnDef[] = [
  { p: [-44, 2, -6], yaw: -90, team: 0 }, { p: [-44, 2, 6], yaw: -90, team: 0 }, { p: [-41, 2, 11.5], yaw: -90, team: 0 }, { p: [-41, 2, -11.5], yaw: -90, team: 0 },
  { p: [-30, 0, -36], yaw: -90, team: 0 }, { p: [-36, 0, 36], yaw: -90, team: 0 }, { p: [-47.5, 6.5, 0], yaw: -90, team: 0 },
  { p: [44, 2, -6], yaw: 90, team: 1 }, { p: [44, 2, 6], yaw: 90, team: 1 }, { p: [41, 2, 11.5], yaw: 90, team: 1 }, { p: [41, 2, -11.5], yaw: 90, team: 1 },
  { p: [30, 0, -36], yaw: 90, team: 1 }, { p: [36, 0, 36], yaw: 90, team: 1 }, { p: [47.5, 6.5, 0], yaw: 90, team: 1 },
];

export const ARENA: MapDef = {
  id: 'arena',
  name: 'Halcyon',
  tagline: 'Futuristic arena. Symmetric lanes, pads and sky bridges.',
  theme: {
    skyTop: '#5d8fc4', skyHorizon: '#d9e8f2', skyBottom: '#9fb3c2', fog: '#c6d6e2', fogNear: 70, fogFar: 300,
    sun: '#fff6e8', sunIntensity: 3.0, sunDir: [0.3, 0.85, 0.42], hemiSky: '#d9ecff', hemiGround: '#6d7480', hemiIntensity: 1.0, exposure: 0.95, clouds: 0.35, cloudTint: '#ffffff', envIntensity: 0.65,
  },
  brushes: b,
  spawns,
  trial: {
    start: { p: [-44, 2, 0], yaw: -90 },
    checkpoints: [
      { p: [-47.5, 6.5, 0], s: [5, 3, 10], cue: 'Launch up to the nest' },        // own sniper nest (pad)
      { p: [-18, 7.5, -32], s: [36, 3, 16], cue: 'Reach the north roof' },       // north lane roof
      { p: [0, 11.4, 0], s: [7, 3, 7], cue: 'Land on the sky disc' },            // sky disc
      { p: [24, 7, 12], s: [5, 3, 5], cue: 'Jump to the floating deck' },             // far floating platform
      { p: [0, BY, 31], s: [16, 3, 4], cue: 'Cross the sky bridge' },            // sky bridge
      { p: [44, 2, 0], s: [12, 3, 26], cue: 'Drop into the far base' },            // enemy base
    ],
    gold: 34, silver: 44, bronze: 58,
  },
  killY: -15,
  modes: ['ffa', 'tdm', 'duel', 'trial'],
  menuCam: [[-30, 16, 30, 0, 4, 0], [30, 18, 30, 0, 6, 0], [30, 14, -30, 0, 4, 0], [-30, 20, -30, 0, 8, 0]],
};
