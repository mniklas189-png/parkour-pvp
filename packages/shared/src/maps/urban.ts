import { BF } from '../physics/brush';
import { MapDef, SpawnDef } from './types';
import {
  B, box, ramp, decor, clip, pad, stairs, wall, strip, crate, tower, catwalk, container, lamp, car, tree, acUnit, waterTank, dumpster,
} from './kit';

/**
 * MERIDIAN — Urban District.
 * A 3x3 city grid at dusk. Every block is a different vertical playground:
 * parking deck ramps, a stepped office, an alley wall-run corridor, balconies,
 * an elevated rail viaduct and a construction site, all connected over a central plaza.
 *
 * Grid: block centres at -38 / 0 / 38, blocks are 28 m wide, streets 10 m.
 */
const S = 0.15; // sidewalk height
const b: B = [];

// ------------------------------------------------------------ ground, streets, boundary
b.push(box(0, -1, 0, 150, 1, 150, 'asphalt', BF.NO_WALLRUN));
for (const cx of [-38, 0, 38]) for (const cz of [-38, 0, 38]) {
  b.push(box(cx, 0, cz, 28, S, 28, cx === 0 && cz === 0 ? 'sidewalk' : 'sidewalk', BF.NO_WALLRUN));
}
// lane markings
for (const c of [-19, 19]) {
  for (let t = -56; t < 56; t += 6) {
    b.push(decor(c, 0.005, t, 0.18, 0.01, 3, 'paint_yellow'));
    b.push(decor(t, 0.005, c, 3, 0.01, 0.18, 'paint_yellow'));
  }
}
// crosswalks at plaza corners
for (const [x, z, alongX] of [[0, -19, false], [0, 19, false], [-19, 0, true], [19, 0, true]] as [number, number, boolean][]) {
  for (let i = -3; i <= 3; i++) b.push(alongX ? decor(x, 0.006, z + i * 1.2, 7, 0.01, 0.6, 'paint_white') : decor(x + i * 1.2, 0.006, z, 0.6, 0.01, 7, 'paint_white'));
}
// boundary skyline (solid, out of reach); edge blocks stop at ±54 where the corner towers begin
const edge: [number, number, number, number, number, string][] = [
  // x, z, w, d, h, material
  [-62, -39.5, 16, 29, 26, 'brick_dark'], [-62, -8, 16, 26, 34, 'concrete_dark'], [-62, 22, 16, 22, 22, 'plaster_teal'], [-62, 43.5, 16, 21, 30, 'brick'],
  [62, -42.5, 16, 23, 30, 'plaster'], [62, -14, 16, 26, 24, 'brick_tan'], [62, 16, 16, 26, 36, 'concrete'], [62, 43, 16, 22, 26, 'brick_dark'],
  [-36, -62, 36, 16, 28, 'concrete'], [0, -62, 28, 16, 38, 'brick_tan'], [34, -62, 32, 16, 24, 'plaster_rust'],
  [-36, 62, 36, 16, 24, 'plaster'], [0, 62, 28, 16, 30, 'concrete_dark'], [34, 62, 32, 16, 34, 'brick'],
];
for (const [x, z, w, d, h, m] of edge) b.push(...tower(x, z, w, d, h, m, { windows: Math.abs(x + z) % 3 ? 'window_warm' : 'window_cool', parapet: 0 }));
for (const [x, z] of [[-62, -62], [62, -62], [-62, 62], [62, 62]]) b.push(...tower(x, z, 16, 16, 30, 'concrete_dark', { windows: 'window_dark', parapet: 0 }));
b.push(clip(0, 0, -55, 112, 60, 1), clip(0, 0, 55, 112, 60, 1), clip(-55, 0, 0, 1, 60, 112), clip(55, 0, 0, 1, 60, 112));

// street lamps & parked cars
for (const t of [-44, -30, 30, 44]) {
  b.push(...lamp(-14.6, S, t, 'x'), ...lamp(14.6, S, t, '-x'), ...lamp(t, S, -14.6, 'z'), ...lamp(t, S, 14.6, '-z'));
}
b.push(...car(-21.5, 0, -44, 90, 'car_red'), ...car(-16.5, 0, 30, 90, 'car_white'), ...car(16.6, 0, -30, 90, 'car_blue'), ...car(21.4, 0, 44, 90, 'car_dark'));
b.push(...car(-44, 0, 16.6, 0, 'car_blue'), ...car(30, 0, -21.5, 0, 'car_white'), ...car(44, 0, 21.4, 0, 'car_red'), ...car(-30, 0, -16.5, 0, 'car_dark'));

// ------------------------------------------------------------ CENTRE: plaza
b.push(box(0, S, 0, 10, 1.2, 10, 'concrete_warm'));
b.push(ramp(0, S, 7, 4, 1.2, 4, 180, 'concrete_warm'), ramp(0, S, -7, 4, 1.2, 4, 0, 'concrete_warm'));
b.push(strip(0, S + 1.2, 4.95, 10, 0.04, 0.1, 'neon_d'), strip(0, S + 1.2, -4.95, 10, 0.04, 0.1, 'neon_d'));
// monument: three leaning blades (cover + wall-run fins)
b.push(box(-1.6, S + 1.2, 0, 0.6, 6, 3.2, 'metal', 0, 20), box(1.6, S + 1.2, 0.5, 0.6, 4.5, 3.2, 'metal', 0, -25), box(0, S + 1.2, -1.8, 2.6, 3.2, 0.6, 'metal_dark'));
b.push(strip(-1.6, S + 7.2, 0, 0.62, 0.08, 3.22, 'neon_a'));
// planters with trees (cover)
for (const [x, z] of [[-9, -9], [9, -9], [-9, 9], [9, 9]]) {
  b.push(box(x, S, z, 4, 0.9, 4, 'concrete'), box(x, S + 0.9, z, 3.6, 0.05, 3.6, 'foliage', BF.NO_WALLRUN));
  b.push(...tree(x, S + 0.95, z, 3.4));
}
// bus shelter & kiosk
b.push(box(10.5, S, -1.8, 0.15, 2.6, 0.15, 'metal_dark'), box(10.5, S, 1.8, 0.15, 2.6, 0.15, 'metal_dark'), box(10.5, S + 2.6, 0, 1.8, 0.15, 4.2, 'metal_dark'));
b.push(decor(10.55, S + 0.4, 0, 0.05, 2, 3.4, 'glass'), box(10.1, S, 0, 0.5, 0.45, 3, 'wood'));
b.push(box(-10.5, S, 3, 3, 2.8, 3, 'plaster_rust'), box(-10.5, S + 2.8, 3, 3.8, 0.15, 3.8, 'trim_dark'), strip(-12.05, S + 2.2, 3, 0.05, 0.3, 2.4, 'neon_c'));
// low benches / barriers
b.push(box(-4, S, 11.5, 3, 0.5, 0.8, 'wood'), box(4, S, -11.5, 3, 0.5, 0.8, 'wood'), box(11.5, S, 6, 0.8, 0.5, 3, 'wood'), box(-11.5, S, -6, 0.8, 0.5, 3, 'wood'));
b.push(box(-5, S, -12.5, 2, 1.1, 0.6, 'concrete'), box(6, S, 12.5, 2, 1.1, 0.6, 'concrete'));

// ------------------------------------------------------------ N: market hall (enterable, roof access)
{
  const y = S, H = 5;
  b.push(...wall('x', -12, 12, -26.25, y, H, 0.5, 'brick', [{ at: -7, w: 3, y1: 3 }, { at: 0, w: 4, y1: 3.4 }, { at: 7, w: 3, y1: 3 }, { at: -3.5, w: 1.6, y0: 1.3, y1: 2.6 }, { at: 3.5, w: 1.6, y0: 1.3, y1: 2.6 }]));
  b.push(...wall('x', -12, 12, -49.75, y, H, 0.5, 'brick', [{ at: 0, w: 3, y1: 3 }, { at: -7, w: 2, y0: 1.2, y1: 2.6 }, { at: 7, w: 2, y0: 1.2, y1: 2.6 }]));
  b.push(...wall('z', -49.5, -26.5, -11.75, y, H, 0.5, 'brick', [{ at: -38, w: 3, y1: 3 }, { at: -31, w: 2, y0: 1.2, y1: 2.6 }, { at: -45, w: 2, y0: 1.2, y1: 2.6 }]));
  b.push(...wall('z', -49.5, -26.5, 11.75, y, H, 0.5, 'brick', [{ at: -42, w: 3, y1: 3 }, { at: -33, w: 2, y0: 1.2, y1: 2.6 }]));
  b.push(box(0, y + H, -38, 24, 0.4, 24, 'concrete_dark'));
  b.push(box(0, y + H + 0.4, -38, 23.4, 0.05, 23.4, 'roof', BF.NO_WALLRUN));
  // parapet with gaps
  b.push(...wall('x', -12, 12, -26.15, y + H + 0.4, 0.9, 0.3, 'trim', [{ at: 9, w: 3, y1: 0.9 }]));
  b.push(...wall('x', -12, 12, -49.85, y + H + 0.4, 0.9, 0.3, 'trim'));
  b.push(...wall('z', -49.7, -26.3, -11.85, y + H + 0.4, 0.9, 0.3, 'trim', [{ at: -38, w: 3, y1: 0.9 }]));
  b.push(...wall('z', -49.7, -26.3, 11.85, y + H + 0.4, 0.9, 0.3, 'trim', [{ at: -37.5, w: 2.4, y1: 0.9 }]));
  // interior: columns + market counters
  for (const x of [-6, 6]) for (const z of [-32, -44]) b.push(box(x, y, z, 0.8, H, 0.8, 'concrete'));
  b.push(box(-6, y, -38, 6, 1.0, 1.2, 'wood'), box(6, y, -38, 6, 1.0, 1.2, 'wood'), box(0, y, -32, 1.2, 1.0, 4, 'wood'), box(0, y, -45, 4, 1.0, 1.2, 'wood'));
  b.push(...[-8, -2, 4].map((x) => crate(x, y, -47.5, 1.2)), crate(-8, y + 1.2, -47.5, 1.2));
  for (const x of [-6, 6]) b.push(decor(x, y + H - 0.08, -38, 8, 0.08, 0.3, 'lamp'));
  // roof: hut, AC units, skylight frame
  b.push(box(-6, y + H + 0.4, -44, 3.4, 2.6, 3.4, 'plaster'), box(-6, y + H + 3.0, -44, 3.8, 0.2, 3.8, 'trim_dark'));
  b.push(...acUnit(5, y + H + 0.4, -45), ...acUnit(5, y + H + 0.4, -31, 90), ...acUnit(-4, y + H + 0.4, -30));
  b.push(box(2, y + H + 0.4, -38, 6, 0.6, 4, 'metal_dark'), decor(2, y + H + 1.0, -38, 5.4, 0.05, 3.4, 'glass'));
  // exterior stairs up the east side
  b.push(...stairs(13, y, -29, 2, 0.3, 0.5, 18, 180, 'metal'));
  b.push(box(13, y, -39, 2, 5.4, 1.2, 'metal_dark'));
  // signage
  b.push(strip(0, y + 3.7, -26.0, 8, 0.6, 0.05, 'neon_d'));
}

// ------------------------------------------------------------ NW: tower + annex with jump pad
{
  b.push(...tower(-43, -43, 18, 18, 16, 'concrete', { windows: 'window_cool', y: S }));
  b.push(...waterTank(-47, S + 16, -47), ...acUnit(-38, S + 16, -40), box(-40, S + 16, -48, 2.4, 2.6, 2.4, 'plaster'));
  // annex (5 m) with fire-escape stairs and a jump pad aimed at the tower roof
  b.push(...tower(-31, -31, 8, 8, 5, 'brick_tan', { windows: 'window_warm', y: S, parapet: 0.6 }));
  b.push(...stairs(-26, S, -25.5, 2, 0.3, 0.5, 17, 180, 'metal'));
  b.push(...pad(-32.5, S + 5, -32.5, 18.5, [-3.4, -3.4]));
  // parking lot strip with cars & dumpsters south of tower
  b.push(...car(-46, S, -28.5, 0, 'car_white'), ...car(-46, S, -25.6, 0, 'car_red'), dumpster(-37, S, -27, 0), crate(-37, S + 1.4, -27, 1.0));
  b.push(box(-51.5, S, -29, 1, 1.2, 9, 'concrete'));
}

// ------------------------------------------------------------ NE: twin buildings + wall-run alley
{
  b.push(...tower(29, -38, 10, 28, 8, 'plaster_rust', { windows: 'window_warm', y: S }));
  b.push(...tower(45, -38, 14, 28, 11, 'brick', { windows: 'window_cool', y: S }));
  // mantle ladder on A's street face: dumpster -> ledge -> ledge -> roof
  b.push(dumpster(22.9, S, -30, 90));
  b.push(box(23.4, S + 4.05, -32.5, 1.2, 0.15, 4, 'metal_dark'), box(23.4, S + 6.45, -35.5, 1.2, 0.15, 3.5, 'metal_dark'));
  b.push(strip(23.95, S + 4.05, -32.5, 0.1, 0.06, 4, 'neon_b'), strip(23.95, S + 6.45, -35.5, 0.1, 0.06, 3.5, 'neon_b'));
  // alley: ledge on B's alley wall + lighting
  b.push(box(38.6, S + 9.1, -38, 1.2, 0.15, 20, 'metal_dark'));
  for (const z of [-48, -40, -32]) b.push(strip(37.95, S + 3, z, 0.06, 0.2, 4, 'neon_e'), strip(34.05, S + 3.5, z + 3, 0.06, 0.2, 4, 'neon_e'));
  b.push(dumpster(36, S, -50.5, 0, 'container_blue'), crate(35, S, -26, 1.1));
  // rooftops
  b.push(...acUnit(29, S + 8, -44), ...acUnit(28, S + 8, -30, 90), box(31, S + 8, -37, 2.6, 2.6, 2.6, 'plaster'));
  // billboard on B roof (wall-run panel)
  for (const z of [-46, -38, -30]) b.push(box(50, S + 11, z, 0.3, 3.2, 0.3, 'metal_dark'));
  b.push(box(50, S + 14.2, -38, 0.4, 4, 18, 'panel_white'), strip(49.78, S + 14.6, -38, 0.05, 3.2, 17, 'neon_c'));
  b.push(...waterTank(44, S + 11, -47));
  // exterior stair along the north edge up to B's roof
  b.push(...stairs(31.5, S, -53, 1.6, 0.3, 0.5, 40, 90, 'concrete_dark'));
}

// ------------------------------------------------------------ W: parking structure (ramps, two decks)
{
  const D2 = S + 4, D3 = S + 8, T = 0.3;
  // deck 2 (excluding the ramp lane on the west side except for its landing)
  b.push(box(-35, D2 - T, 0, 22, T, 24, 'concrete'));
  b.push(box(-49, D2 - T, -9, 6, T, 6, 'concrete'));
  b.push(ramp(-49, S, 3, 6, 4, 18, 180, 'concrete_dark'));
  // deck 3 (excluding east ramp lane)
  b.push(box(-41, D3 - T, 0, 22, T, 24, 'concrete'));
  b.push(box(-27, D3 - T, -9, 6, T, 6, 'concrete'));
  b.push(ramp(-27, D2, 2, 6, 4, 16, 180, 'concrete_dark'));
  // columns
  for (const x of [-51.5, -46, -40, -34, -30]) for (const z of [-11.5, -3, 5, 11.5]) {
    if (x === -51.5 && z > -6) continue; // ramp lane
    b.push(box(x, S, z, 0.7, D2 - T - S, 0.7, 'concrete_dark'));
  }
  for (const x of [-51.5, -45, -38, -32]) for (const z of [-11.5, -3, 5, 11.5]) b.push(box(x, D2, z, 0.7, D3 - T - D2, 0.7, 'concrete_dark'));
  b.push(box(-24.4, D2, -11.5, 0.7, D3 - T - D2, 0.7, 'concrete_dark'), box(-24.4, D2, -6.4, 0.7, D3 - T - D2, 0.7, 'concrete_dark'));
  // parapets
  b.push(...wall('x', -46, -30, 11.85, D2, 1, 0.3, 'concrete', [{ at: -38, w: 3, y1: 1 }]));
  b.push(...wall('x', -52, -24, -11.85, D2, 1, 0.3, 'concrete', [{ at: -30, w: 3, y1: 1 }]));
  b.push(...wall('z', -12, 12, -24.15, D2, 1, 0.3, 'concrete', [{ at: 0, w: 4, y1: 1 }]));
  b.push(...wall('x', -52, -30, 11.85, D3, 1, 0.3, 'concrete'));
  b.push(...wall('x', -52, -24, -11.85, D3, 1, 0.3, 'concrete', [{ at: -40, w: 3, y1: 1 }]));
  b.push(...wall('z', -12, 12, -51.85, D3, 1, 0.3, 'concrete'));
  b.push(...wall('z', -12, -6, -24.15, D3, 1, 0.3, 'concrete'));
  b.push(strip(-24.0, D2 - 0.25, 0, 0.05, 0.15, 24, 'neon_d'), strip(-24.0, D3 - 0.25, -9, 0.05, 0.15, 6, 'neon_d'));
  // cars & cover on decks
  b.push(...car(-40, D2, 7, 90, 'car_blue'), ...car(-36, D2, -6, 90, 'car_white'), ...car(-44, D3, 6, 90, 'car_red'), ...car(-34, D3, -7, 0, 'car_dark'));
  b.push(...car(-40, S, -7, 90, 'car_white'), ...car(-32, S, 6, 90, 'car_red'));
  // street-side access: crates up to deck 2
  b.push(dumpster(-22.6, 0, -8.5, 90), crate(-22.6, 1.4, -9, 1.2));
}

// ------------------------------------------------------------ E: stepped office terraces
{
  b.push(...tower(39, 0, 26, 24, 4, 'concrete_warm', { windows: 'window_warm', y: S, parapet: 0 }));
  b.push(...tower(37, 0, 10, 24, 8, 'concrete_warm', { windows: 'window_cool', y: S, parapet: 0 }));
  b.push(...tower(47, 0, 10, 24, 12, 'concrete_warm', { windows: 'window_cool', y: S }));
  // front glass band on tier 1
  b.push(decor(25.97, S + 0.8, 0, 0.06, 2.4, 20, 'glass'));
  // side stairs to tier 1
  b.push(...stairs(25, S, 12.5, 2, 0.3, 0.5, 13, 180, 'metal'));
  // terrace planters (mantle helpers) + railings
  b.push(box(30.5, S + 4, -6, 1.6, 1.0, 5, 'concrete'), box(30.5, S + 4, 6, 1.6, 1.0, 5, 'concrete'));
  b.push(box(30.5, S + 5, -6, 1.4, 0.05, 4.6, 'foliage', BF.NO_WALLRUN), box(30.5, S + 5, 6, 1.4, 0.05, 4.6, 'foliage', BF.NO_WALLRUN));
  b.push(box(40.6, S + 8, 0, 1.6, 1.0, 6, 'concrete'), box(40.6, S + 9, 0, 1.4, 0.05, 5.6, 'foliage', BF.NO_WALLRUN));
  b.push(box(26.2, S + 4, -10, 0.3, 1.0, 4, 'trim'), box(26.2, S + 4, 10, 0.3, 1.0, 4, 'trim'));
  b.push(...acUnit(35, S + 8, -9), ...acUnit(49, S + 12, 8, 90), box(48, S + 12, -7, 2.6, 2.6, 2.6, 'plaster'));
  b.push(strip(31.95, S + 7.4, 0, 0.05, 0.3, 18, 'neon_b'), strip(41.95, S + 11.4, 0, 0.05, 0.3, 18, 'neon_a'));
  // corporate sign on top tier
  b.push(box(47, S + 12, 11.4, 6, 2.4, 0.4, 'panel_dark'), strip(47, S + 12.5, 11.62, 5, 1.4, 0.05, 'neon_d'));
}

// ------------------------------------------------------------ SW: apartments with balconies (courtyard)
{
  b.push(...tower(-44, 38, 16, 28, 10, 'plaster_teal', { windows: 'window_warm', y: S }));
  b.push(...tower(-30, 46, 12, 12, 7, 'brick', { windows: 'window_warm', y: S }));
  // staggered balconies on the courtyard face (x = -36)
  for (const [y, z] of [[S + 3.0, 28], [S + 6.0, 33], [S + 3.0, 38], [S + 6.0, 43], [S + 8.6, 47.1]] as [number, number][]) {
    b.push(box(-35.3, y, z, 1.4, 0.2, 3.6, 'concrete'));
    b.push(decor(-34.62, y + 0.2, z, 0.06, 0.5, 3.6, 'rail'));
  }
  // courtyard: tree, benches, stacked crates to the low building
  b.push(...tree(-29, S, 31, 3.8), box(-26, S, 26, 3, 0.5, 0.8, 'wood'));
  b.push(crate(-25.5, S, 38.6, 1.4), crate(-27, S, 38.6, 1.4), crate(-25.5, S + 1.4, 38.6, 1.4), crate(-26.2, S, 37.2, 1.4));
  b.push(...acUnit(-46, S + 10, 30), ...acUnit(-41, S + 10, 46, 90), ...waterTank(-47, S + 10, 44));
  b.push(...acUnit(-28, S + 7, 49));
  b.push(strip(-36.05, S + 2.6, 38, 0.05, 0.1, 20, 'neon_d'));
}

// ------------------------------------------------------------ S: elevated rail viaduct (fast lane)
{
  const top = S + 7;
  b.push(box(1, top - 0.3, 38, 50, 0.3, 8, 'concrete_dark'));
  b.push(box(1, top, 34.15, 50, 0.6, 0.3, 'trim'), box(1, top, 41.85, 50, 0.6, 0.3, 'trim'));
  for (const x of [-18, -6, 6, 18]) b.push(box(x, S, 38, 1.4, top - 0.3 - S, 3, 'concrete'));
  for (const z of [36.4, 39.6]) b.push(decor(1, top, z, 50, 0.12, 0.14, 'metal'));
  // train car (cover + mantle-able roof)
  b.push(box(-4, top, 38, 14, 3.1, 3, 'metal'), decor(-4, top + 1.4, 36.47, 12, 0.9, 0.06, 'window_cool'), decor(-4, top + 1.4, 39.53, 12, 0.9, 0.06, 'window_cool'));
  b.push(strip(-4, top + 3.1, 38, 14, 0.05, 0.3, 'neon_c'));
  b.push(box(14, top, 38, 3, 1.2, 2.2, 'metal_dark'));
  // station stairs + landing from the street
  b.push(...stairs(-6, S, 31, 3, 0.29, 0.5, 24, 90, 'metal'));
  b.push(box(7, S, 32.2, 2.8, top - S, 3.6, 'metal_dark'));
  b.push(box(7, top - 0.3, 32.2, 3, 0.3, 3.6, 'metal'));
  // under-viaduct kiosk & cover
  b.push(box(-12, S, 38, 3, 2.6, 3, 'plaster_rust'), box(12, S, 46, 4, 1.1, 1, 'concrete'), box(-2, S, 46, 1, 1.1, 4, 'concrete'));
  b.push(...tree(8, S, 46, 3.6), ...tree(-8, S, 48, 3.6));
}

// ------------------------------------------------------------ SE: construction site
{
  // scaffold tower (three grated levels) with ramps between them
  b.push(...catwalk('x', 38, 51, 30, S + 3.2, 6, { mat: 'grate', rail: false }));
  b.push(...catwalk('x', 38, 51, 30, S + 6.4, 6, { mat: 'grate', rail: false }));
  b.push(...catwalk('x', 38, 51, 30, S + 9.6, 6, { mat: 'grate', railSides: ['b'] }));
  b.push(ramp(46, S, 36, 4, 3.0, 6, 180, 'metal_yellow'));
  b.push(box(46, S, 34.0, 4, 3.0, 2, 'metal_dark', BF.NO_WALLRUN));
  b.push(box(36.6, S + 3.2, 30, 2.8, 0.2, 6, 'grate', BF.NO_WALLRUN), box(36.6, S, 27.5, 0.25, 3.2, 0.25, 'metal_dark'), box(36.6, S, 32.5, 0.25, 3.2, 0.25, 'metal_dark'));
  b.push(...stairs(36.6, S + 3.4, 33, 2.6, 0.3, 0.5, 10, 0, 'metal_yellow'));
  b.push(box(36.6, S + 3.2, 38.5, 2.6, 3.2, 1.0, 'metal_dark'));
  b.push(ramp(42, S + 6.4, 33.5, 3, 3.2, 1, 0, 'metal_yellow'));
  b.push(box(42, S + 6.4, 34.6, 3, 3.2, 1.2, 'metal_dark'));
  // container stacks
  b.push(...container(30, S, 46, 0, 'container_red'), ...container(30, S + 2.6, 46, 0, 'container_blue'), ...container(30, S, 43.4, 0, 'container_yellow'));
  b.push(...container(46, S, 48, 90, 'container_green'));
  // sand piles (ramps)
  b.push(ramp(28, S, 33, 5, 1.6, 5, 180, 'sand'), ramp(28, S, 28, 5, 1.6, 5, 0, 'sand'));
  // crane: mast + jib + counterweight
  b.push(box(50, S, 50, 1.6, 22, 1.6, 'metal_yellow'), box(40, S + 22, 50, 26, 1.2, 1.2, 'metal_yellow'), box(52, S + 20.5, 50, 3, 1.5, 2, 'concrete_dark'));
  b.push(decor(50, S + 23.2, 50, 0.3, 3, 0.3, 'metal_yellow'), decor(32, S + 21.2, 50, 0.08, 0.8, 0.08, 'metal_dark'));
  // site fence (low, mantle-able) with gaps
  b.push(...wall('x', 24, 52, 24.3, S, 1.4, 0.15, 'metal_dark', [{ at: 30, w: 4, y1: 1.4 }, { at: 44, w: 4, y1: 1.4 }]));
  b.push(...wall('z', 24, 52, 24.3, S, 1.4, 0.15, 'metal_dark', [{ at: 30, w: 4, y1: 1.4 }, { at: 42, w: 4, y1: 1.4 }]));
  b.push(strip(38, S + 1.4, 24.3, 28, 0.06, 0.17, 'hazard'));
}

// ------------------------------------------------------------ cross-street bridges between rooftops
// NE roof (A) to the office's second tier
b.push(...catwalk('z', -24, -12, 33, S + 8, 2.4, { mat: 'grate', legs: 0 }));

const spawns: SpawnDef[] = [
  { p: [-8, S, -14], yaw: 135, team: 0 }, { p: [-14, S, 8], yaw: -45, team: 0 }, { p: [8, S, -14], yaw: -135, team: 1 }, { p: [14, S, 8], yaw: 45, team: 1 },
  { p: [-42, S, -31.5], yaw: 0, team: 0 }, { p: [-40, S, 2], yaw: -90, team: 0 }, { p: [-30, S, 34], yaw: 180, team: 0 }, { p: [-35.3, 6.35, 34.4], yaw: -90, team: 0 },
  { p: [-0, S, -40], yaw: 0, team: 0 }, { p: [8, S + 7, 38], yaw: -90, team: 1 },
  { p: [19.5, 0, -40], yaw: 180, team: 1 }, { p: [28.5, S + 4.1, -3], yaw: 90, team: 1 }, { p: [40, S, 40], yaw: 135, team: 1 }, { p: [46, S + 11.1, -32], yaw: 90, team: 1 },
  { p: [-36, S + 8, -2], yaw: -90, team: 0 }, { p: [8, S + 5.45, -28], yaw: 180, team: 1 },
];

export const URBAN: MapDef = {
  id: 'urban',
  name: 'Meridian',
  tagline: 'Urban district at dusk. Rooftops, ramps and a rail viaduct.',
  theme: {
    skyTop: '#232647', skyHorizon: '#e48a5c', skyBottom: '#2b2430', fog: '#8f6a66', fogNear: 45, fogFar: 230,
    sun: '#ffbd8a', sunIntensity: 2.8, sunDir: [-0.62, 0.34, 0.42], hemiSky: '#8f97c6', hemiGround: '#6a5448', hemiIntensity: 1.25, exposure: 1.1, clouds: 0.5, cloudTint: '#b57a6a', envIntensity: 0.6,
  },
  brushes: b,
  spawns,
  trial: {
    start: { p: [0, S + 1.2, 2.5], yaw: 90 },
    checkpoints: [
      { p: [-38, S + 8, -6], s: [12, 4, 10] },       // parking deck 3
      { p: [0, S + 5.4, -38], s: [20, 4, 20] },      // market hall roof
      { p: [36, S + 2, -38], s: [4, 6, 6] },         // through the alley
      { p: [47, S + 12, 0], s: [10, 4, 20] },        // office top tier
      { p: [-4, S + 10.1, 38], s: [14, 4, 3] },      // train roof
      { p: [0, S + 1.2, 0], s: [10, 4, 10] },        // finish on the stage
    ],
    gold: 62, silver: 80, bronze: 105,
  },
  // Breach: attackers push from the west street, defenders hold the east office terrace.
  // A sits on the street between the NE twin buildings and the office, B inside the construction site.
  breach: {
    attack: [[-21, -8], [-21, -4], [-21, 0], [-21, 4], [-21, 8]].map(([x, z]) => ({ p: [x, 0, z] as [number, number, number], yaw: -90 })),
    defend: [-8, -4, 0, 4, 8].map((z) => ({ p: [28.5, S + 4.1, z] as [number, number, number], yaw: 90 })),
    sites: [
      { name: 'A', p: [38, 0, -18], s: [12, 4, 9] },
      { name: 'B', p: [40, S, 40], s: [9, 4, 8] },
    ],
  },
  killY: -15,
  modes: ['ffa', 'tdm', 'duel', 'trial', 'breach'],
  menuCam: [[-20, 14, 22, 10, 4, -10], [22, 18, 10, -8, 6, -20], [10, 24, -40, -30, 6, 0], [-30, 12, 40, 10, 6, 0]],
};
