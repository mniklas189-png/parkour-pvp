import { BF } from '../physics/brush';
import { MapDef, TargetDef } from './types';
import { B, box, ramp, decor, clip, pad, stairs, wall, strip, crate } from './kit';

/**
 * PROVING GROUNDS — practice range.
 * West half: firing lanes with static & strafing targets at marked distances.
 * East half: a movement course that teaches every mechanic in sequence.
 */
const b: B = [];

// ground & enclosure
b.push(box(0, -1, -35, 150, 1, 150, 'floor_grid', BF.NO_WALLRUN));
b.push(...wall('x', -75, 75, -110, 0, 14, 2, 'panel_grey'));
b.push(...wall('x', -75, 75, 40, 0, 14, 2, 'panel_grey'));
b.push(...wall('z', -110, 40, -75, 0, 14, 2, 'panel_grey'));
b.push(...wall('z', -110, 40, 75, 0, 14, 2, 'panel_grey'));
b.push(clip(0, 14, -110, 150, 30, 2));
b.push(clip(0, 14, 40, 150, 30, 2), clip(-75, 14, -35, 2, 30, 150), clip(75, 14, -35, 2, 30, 150));
// light strips on enclosure walls
for (const z of [-100, -70, -40, -10, 20]) { b.push(strip(-73.95, 6, z, 0.1, 0.3, 12, 'neon_a'), strip(73.95, 6, z, 0.1, 0.3, 12, 'neon_a')); }

// ---------- firing line ----------
// raised firing deck with counter
b.push(box(-20, 0, 6, 46, 0.4, 14, 'panel_grey', BF.NO_WALLRUN));
b.push(ramp(-20, 0, 15, 10, 0.4, 4, 180, 'panel_grey'));
b.push(...wall('x', -43, 3, -1.2, 0.4, 1.1, 0.6, 'trim', [{ at: -20, w: 3, y0: 0, y1: 1.1 }]));
for (let i = 0; i < 8; i++) b.push(decor(-40 + i * 5.7, 1.5, -1.2, 0.08, 0.02, 0.6, 'neon_b'));
// lane dividers & distance markers
const dists = [10, 20, 35, 60, 90];
for (const d of dists) {
  b.push(decor(-20, 0.01, -1.5 - d, 44, 0.02, 0.25, 'paint_white'));
  b.push(box(-44, 0, -1.5 - d, 1.2, 2.2, 0.4, 'panel_grey'), strip(-44, 2.2, -1.5 - d, 1.2, 0.15, 0.42, d >= 60 ? 'neon_c' : 'neon_b'));
}
// cover pieces in the field (practice peeking)
b.push(box(-30, 0, -18, 4, 1.2, 1, 'concrete'), box(-10, 0, -28, 1, 2.6, 4, 'concrete'), box(-22, 0, -45, 6, 1.6, 1, 'concrete'));
// back berm
b.push(ramp(-20, 0, -102, 50, 6, 10, 180, 'concrete_dark'));

const targets: TargetDef[] = [];
const lanes = [-36, -28, -20, -12, -4];
dists.forEach((d, i) => {
  targets.push({ p: [lanes[i], 0, -1.5 - d], yaw: 0, label: `${d}m` });
});
targets.push({ p: [-30, 0, -26], yaw: 0, strafe: { dist: 8, speed: 5.5 }, label: 'Strafe 25m' });
targets.push({ p: [-14, 0, -52], yaw: 0, strafe: { dist: 12, speed: 7.5 }, label: 'Strafe 50m' });
targets.push({ p: [-22, 0, -12], yaw: 0, strafe: { dist: 5, speed: 4 }, label: 'Strafe 10m' });
// elevated target
b.push(box(-36, 0, -70, 6, 5, 6, 'concrete'));
targets.push({ p: [-36, 5, -70], yaw: 0, label: 'High 70m' });

// ---------- movement course (east) ----------
// 1) sprint lane with slide tunnel
b.push(decor(20, 0.01, -2, 2, 0.02, 30, 'paint_lime'));
b.push(box(14, 1.3, -14, 0.6, 1.2, 10, 'metal_dark'), box(26, 1.3, -14, 0.6, 1.2, 10, 'metal_dark'));
b.push(box(20, 1.3, -14, 12.6, 0.4, 10, 'panel_grey'));
b.push(box(14, 0, -14, 0.6, 1.3, 10, 'metal_dark'), box(26, 0, -14, 0.6, 1.3, 10, 'metal_dark'));
b.push(strip(20, 1.25, -9.05, 11, 0.05, 0.05, 'neon_b'));
// 2) vault rail & mantle steps
b.push(box(20, 0, -26, 10, 1.0, 0.8, 'trim'));
b.push(box(20, 0, -34, 10, 1.5, 3, 'concrete'), box(20, 0, -38, 10, 2.4, 5, 'concrete'));
// 3) wall-run corridor (two long walls) leading to a raised platform
b.push(box(34, 0, -40, 1, 7, 34, 'panel_white'), box(46, 0, -40, 1, 7, 34, 'panel_white'));
b.push(strip(33.45, 3.2, -40, 0.05, 0.12, 32, 'neon_a'), strip(46.55, 3.2, -40, 0.05, 0.12, 32, 'neon_a'));
b.push(box(40, 0, -61, 14, 3, 8, 'concrete'));
b.push(...stairs(40, 0, -52, 4, 0.3, 0.5, 10, 180, 'panel_grey'));
// 4) gap jumps at height 3 (3m, 4.5m, 6m gaps)
let z = -65;
for (const gap of [3, 4.5, 6]) { z -= gap; b.push(box(40, 0, z - 2, 6, 3, 4, 'concrete')); z -= 4; }
// 5) double-jump tower + jump pad to the high perch
b.push(box(56, 0, -96, 8, 2.4, 8, 'concrete'), box(56, 0, -86, 8, 4.4, 4, 'concrete_dark'));
b.push(...pad(56, 2.4, -96, 18, [1.5, 17]));
b.push(box(62, 0, -70, 10, 9, 10, 'panel_dark'));
b.push(box(62, 9, -70, 10, 0.9, 0.3, 'trim'));
// long wall for wall-run back down
b.push(box(68, 0, -30, 1, 9, 40, 'panel_white'));
b.push(strip(67.45, 6, -30, 0.05, 0.12, 38, 'neon_c'));
// return ramp
b.push(ramp(56, 0, -8, 12, 3, 12, 0, 'panel_grey'));
b.push(box(56, 0, 4, 12, 3, 12, 'panel_grey'));
// crates
b.push(crate(30, 0, -4), crate(31.2, 0, -4), crate(30.6, 1.2, -4), crate(48, 0, 6, 1.6));

export const RANGE: MapDef = {
  id: 'range',
  name: 'Proving Grounds',
  tagline: 'Zero your sights. Learn every move.',
  theme: {
    skyTop: '#1b2433', skyHorizon: '#6b7a8f', skyBottom: '#2a3038', fog: '#5f6b7b', fogNear: 60, fogFar: 260,
    sun: '#fff1dc', sunIntensity: 2.2, sunDir: [0.4, 0.8, 0.35], hemiSky: '#b9c7dc', hemiGround: '#4a4f57', hemiIntensity: 1.0, exposure: 1.05, clouds: 0.55, cloudTint: '#c3ccd8', envIntensity: 0.65,
  },
  brushes: b,
  spawns: [{ p: [-20, 0.4, 8], yaw: 0 }],
  targets,
  killY: -20,
  modes: ['range'],
  menuCam: [[-50, 8, 30, -20, 2, -30], [70, 12, 20, 40, 3, -40]],
};
