import { BF } from '@vr/shared';
import { offset, sides, tint } from './batch';
import { AQUA, CORAL, INK, MILK, randomStream } from './direction';
import { cluster, flowers } from './leaves';
import { express } from './skyline';
import type { SceneKit } from './kit';

const RED = '#dc472f',
  TEAL = '#139798',
  STEEL = '#42516a',
  PEARL = '#f7ddb3',
  GOLD = '#e8a336';
const halfPi = Math.PI / 2;

function awning({ solid: g }: SceneKit, x: number, y: number, z: number, yaw: number, w: number, d: number, colour: string) {
  const count = 2 * Math.ceil(w * 0.91) + 1;
  const p = (u: number, v: number, t: number) => offset(x, y, z, yaw, w * (u / count - 0.5), v, t);
  for (let i = 0; i < count; i++) {
    const ink = i % 2 ? PEARL : colour;
    g.face([p(i, 0.0, 0.0), p(i + 1, 0, 0), p(i + 1, -0.28, d), p(i, -0.28, d)], ink);
    g.face([p(i, -0.44, d), p(i + 1, -0.44, d), p(i + 1, -0.28, d), p(i, -0.28, d)], ink, 0.73);
  }
  g.rod(p(0, -0.415, d - 0.03), p(count, -0.415, d - 0.03), 0.033, STEEL, 0.033, 4);
  for (const s of [0, count]) g.rod(p(s, -0.68, 0), p(s, -0.34, d - 0.05), 0.036, STEEL, 0.04, 4);
}

/** Deep blue or honey-coloured panes with one unbroken display window.
 * Panes stay on solid walls. Recesses have frames on all four sides. */
function shopfront(kit: SceneKit, x: number, y: number, z: number, a: number, w: number, colour: string, warm: boolean) {
  const { detail: g, lit } = kit;
  const local = g.frame(x, y, z, a),
    p = (u: number, v: number, d: number) => offset(x, y, z, a, u, v, d);
  local(0, 1.58, 0.04, w, 3.06, 0.083, INK);
  const n = Math.max(2, Math.round(w / 1.53)),
    pane = (w - 0.21) / n;
  for (let j = 0; j < n; j++) {
    const u = (j + 0.5 - n * 0.5) * pane;
    const c = warm ? (j % 3 ? '#eba061' : '#fdbe65') : j % 3 ? '#487999' : '#87b1c2';
    lit.plane(...p(u, 1.5, 0.099), pane - 0.088, 2.52, a, c, 0.17);
    g.plane(...p(u, 2.44, 0.108), pane - 0.06, 0.063, a, INK);
    if (warm) lit.plane(...p(u, 2.583, 0.111), pane * 0.8, 0.057, a, '#fff7bd');
    if (!kit.low) {
      for (const k of [-0.21, -0.12]) {
        lit.face(
          [
            p(u + k * pane - 0.2, 0.61, 0.112),
            p(u + k * pane - 0.12, 0.61, 0.112),
            p(u + k * pane + 0.34, 2.31, 0.112),
            p(u + k * pane + 0.26, 2.31, 0.112),
          ],
          tint(c, 0.86),
          0.37
        );
      }
    }
  }
  local(0, 2.976, 0.095, w + 0.075, 0.256, 0.139, colour);
  local(0, 0.14, 0.088, w + 0.079, 0.28, 0.16, STEEL);
  for (const s of [-1, 1]) {
    local(s * (w / 2 - 0.051), 1.42, 0.09, 0.089, 2.58, 0.13, colour);
  }
}

function edgeDistrict(kit: SceneKit) {
  const { map, detail: g, gfx, lit, low } = kit;
  const rand = randomStream(963),
    palette = ['#3c5674', '#344261', '#995049', '#457478'];
  const names = ['ORBIT', 'HALCYON', 'NORTH LINE', 'MERIDIAN', 'RIPTIDE', 'SOUTH LINE'];
  let id = 0;
  for (const b of map.brushes) {
    const [x, y, z] = b.p,
      [w, h, d] = b.s;
    if ((b.flags ?? 0) & (BF.INVISIBLE | BF.DECOR) || h < 20 || Math.min(w, d) < 12 || y !== 0) continue;
    const col = [TEAL, RED, GOLD, '#275e81'][id % 4];
    const ink = palette[id % 4];
    const top = g.frame(x, h, z, 0);
    top(0, 0.42, 0, w + 0.12, 0.8, d + 0.12, ink);
    top(0.14 * w, 1.75, 0, w * 0.51, 2.27, d * 0.58, ink);
    top(0.14 * w, 2.86, 0, w * 0.51 + 0.22, 0.18, d * 0.58 + 0.22, PEARL);
    if (id % 2 === 0) {
      const px = x - 0.19 * w,
        pz = z - 0.12 * d;
      g.rod([px, h, pz], [px, h + 8, pz], 0.15, INK, 0.082, 6);
      g.rod([px - 1, h + 6, pz], [px + 1, h + 6, pz], 0.058, INK);
      lit.box(px, h + 8, pz, 0.19, 0.32, 0.19, CORAL);
    }
    for (const { angle, at, len } of sides(x, 0, z, w, d)) {
      if (Math.sin(angle) * x + Math.cos(angle) * z > -35) continue;
      const frame = g.frame(...at(0, 0, 0), angle);
      // Break up the old continuous strips of windows with differently
      // spaced reveals, bands, blinds and projecting fins.
      const m = Math.max(2, Math.round(len / (id % 3 === 0 ? 4.7 : 7.8)));
      for (let j = 0; j <= m; j++) {
        const u = (j / m - 0.5) * (len - 0.5);
        frame(u, h / 2 + 1.6, 0.137, j === 0 || j === m ? 0.44 : 0.37, h - 3.35, 0.265, ink);
        frame(u + 0.102, h / 2 + 1.6, 0.285, 0.092, h - 3.42, 0.064, '#9b8680');
      }
      frame(0, 3.86, 0.19, len, 0.51, 0.42, ink);
      frame(0, 4.19, 0.18, len, 0.14, 0.46, PEARL);
      for (let k = 2; k * 3.2 < h - 3; k += 3) {
        frame(0, k * 3.2 + 1.17, 0.142, len, 0.26, 0.38, ink);
      }
      const n = Math.floor(len / 6.4),
        width = len / n;
      for (let j = 0; j < n; j++) {
        const u = (j + 0.5 - n / 2) * width;
        if ((j + id) % 4 === 0) {
          frame(u, 1.846, 0.111, width - 0.56, 3.53, 0.21, STEEL);
          for (let k = 1; k <= 11; k++) frame(u, k * 0.258 + 0.16, 0.231, width - 0.81, 0.222, 0.073, '#788996');
          for (const s of [-1, 1]) frame(u + (width / 2 - 0.28) * s, 1.6, 0.222, 0.145, 3.17, 0.122, col);
          gfx.wall('number', '0' + (1 + (id % 4)), ...at(u, 1.71, 0.283), angle, 1.52, 1.5, MILK);
        } else {
          shopfront(kit, ...at(u, 0.12, 0.166), angle, width - 0.7, col, rand() > 0.42);
          awning(kit, ...at(u, 3.73, 0.284), angle, width - 0.68, 0.41, col);
        }
      }
      if (id % 3 === 1) {
        const width = Math.min(9, len * 0.72);
        frame(0, 7.23, 0.27, width + 0.32, 2.5, 0.235, INK);
        gfx.wall('title', names[id % names.length], ...at(0, 7.23, 0.399), angle, width, 2.26, col);
      } else {
        const u = (id % 2 ? 1 : -1) * len * 0.28;
        frame(u, 12.76, 0.29, 3.73, 15, 0.31, ink);
        for (let i = 0; i < 3; i++) {
          gfx.wall(
            i === 1 ? 'emblem' : 'poster',
            i === 1 ? '' : names[(i + id) % 6],
            ...at(u, 8.4 + i * 4.3, 0.46),
            angle,
            3.52,
            3.72,
            i === 1 ? MILK : i === 2 ? CORAL : AQUA
          );
        }
        lit.plane(...at(u, 20.33, 0.43), 3.7, 0.1, angle, col);
      }
      if (!low)
        for (let j = 0; j < m; j++) {
          const u = len * ((j + 0.5) / m - 0.5);
          const h1 = 6 + Math.floor(rand() * 3) * 3.2;
          frame(u, h1, 0.14, 2.28, 0.94, 0.33, '#697d90');
          gfx.wall('vent', '', ...at(u, h1, 0.326), angle, 2.19, 0.83);
        }
    }
    id++;
  }
}

/** Wheel-height scuff lines, crossing clearances and continuous kerbs. */
function streets({ detail: g, gfx }: SceneKit) {
  for (const yaw of [0, halfPi]) {
    const frame = g.frame(0, 0, 0, yaw);
    for (const s of [-1, 1]) {
      const x = s * 19;
      for (const t of [-1, 1]) {
        for (const z of [8, 13, 28, 34, 40, 46, 52]) frame(x, 0.012, z * t, 0.137, 0.016, z === 13 ? 1.69 : 2.61, GOLD);
        frame(x, 0.013, 4.7 * t, 8.42, 0.015, 0.172, PEARL);
        for (const q of [-1, 1]) {
          frame(x + q * 4.36, 0.009, t * 6.92, 0.1, 0.014, 13.85, PEARL);
          frame(x + q * 4.36, 0.012, t * 38, 0.1, 0.017, 27, PEARL);
          frame(x + q * 4.09, 0.013, t * 21.35, 0.098, 0.018, 2.72, PEARL);
        }
        const lane = offset(0, 0, 0, yaw, x - 1.6 * t, 0.023, 10.05 * t);
        gfx.floor('ascent', '', ...lane, yaw + (t < 0 ? Math.PI : 0), 1.43, 1.61, '#dcc893');
      }
    }
    for (const u of [-38, 0, 38])
      for (const v of [-38, 0, 38]) {
        for (const s of [-1, 1]) {
          frame(u + s * 13.9, 0.127, v, 0.204, 0.076, 27.56, '#9fa9ae');
          for (const t of [-1, 1]) {
            frame(u + s * 13.88, 0.159, v + t * 11.11, 0.22, 0.034, 5.15, GOLD);
            if (u === 0 && v === 0) frame(s * 13.837, 0.137, 3 * t, 0.327, 0.089, 1.31, STEEL);
          }
        }
      }
  }
}

/** Public square. Both monumental blades follow the exact yaw and width of
 * the surfaces a player wall-runs up. */
function plaza(kit: SceneKit) {
  const { detail: g, map, lit, gfx } = kit,
    rand = randomStream(325);
  for (const b of map.brushes) {
    const [x, y, z] = b.p,
      [w, h, d] = b.s;
    if (b.mat === 'metal' && w === 0.6 && d === 3.2) {
      const a = ((b.yaw ?? 0) * Math.PI) / 180,
        color = x < 0 ? RED : TEAL;
      for (const { at, angle, len } of sides(x, y, z, w, d, a)) {
        g.plane(...at(0, h / 2, 0.031), len - 0.046, h - 0.064, angle, color, 0.32);
        if (len < 1) {
          lit.plane(...at(0, h / 2, 0.042), 0.164, h - 0.27, angle, '#ffb946');
          continue;
        }
        g.face([at(-1.54, 0.12, 0.034), at(-0.68, 0.12, 0.034), at(1.47, h - 0.09, 0.034), at(0.77, h - 0.09, 0.034)], PEARL);
        for (let j = 0; j < 2; j++) {
          const v = -0.61 + j * 0.174;
          lit.face(
            [
              at(v, 0.1, 0.046),
              at(v + 0.092, 0.1, 0.046),
              at(1.5, h - 0.53 - j * 0.48, 0.046),
              at(1.5, h - 0.24 - j * 0.48, 0.046),
            ],
            '#ffb433'
          );
        }
        gfx.wall('emblem', '', ...at(-0.84, h * 0.75, 0.053), angle, 0.98, 1.04, MILK);
      }
      g.box(x, y + 0.13, z, w + 0.14, 0.26, d + 0.14, STEEL, a);
    }
    if (b.mat === 'wood' && h === 0.5 && Math.min(w, d) === 0.8) {
      const a = d > w ? halfPi : 0,
        frame = g.frame(x, y, z, a);
      for (const s of [-1, 1]) frame(s * 1.1, 0.24, 0, 0.125, 0.51, 0.837, INK);
      for (let j = -2; j <= 2; j++) frame(0, 0.505, j * 0.16, 3.017, 0.024, 0.139, '#b67342');
    }
    if (b.mat === 'concrete' && w === 4 && d === 4) {
      g.box(x, y + 0.128, z, 4.08, 0.245, 4.08, STEEL);
      g.box(x, y + 0.832, z, 4.12, 0.17, 4.12, PEARL);
      for (const { at, angle } of sides(x, y, z, 4, 4)) {
        g.plane(...at(0, 0.47, 0.045), 3.65, 0.42, angle, '#975639');
        for (let i = 1; i < 12; i++) g.plane(...at(i * 0.305 - 1.83, 0.47, 0.052), 0.017, 0.421, angle, '#493843');
        lit.plane(...at(0, 0.74, 0.042), 2.6, 0.047, angle, '#ffc469');
      }
      for (let j = 0; j < 32; j++) {
        const a = rand() * Math.PI * 2,
          t = 2.91 + rand() * 1.34;
        g.box(x + Math.sin(a) * t, 0.163, z + Math.cos(a) * t, 0.113, 0.008, 0.072, j % 2 ? GOLD : RED, a * 3.49);
      }
    }
  }
  g.box(0, 0.384, 0, 10.058, 0.42, 10.058, STEEL);
  g.box(0, 1.228, 0, 10.074, 0.167, 10.074, PEARL);
  g.ring(0, 1.368, 0, 3.42, 0.197, RED);
  g.ring(0, 1.369, 0, 3.77, 0.061, INK);
  for (const d of [-1, 1]) {
    gfx.wall('word', 'MERIDIAN', 5.04 * d, 0.876, 0, d * halfPi, 4.8, 0.58, INK);
    gfx.wall('emblem', '', 0, 3.312, -1.8 + d * 0.319, d > 0 ? 0 : Math.PI, 1.63, 1.63, PEARL);
  }
  for (const [x, z, h] of [
    [-10.5, 3, 2.8],
    [-12, 38, 2.6],
  ]) {
    for (const { at, angle, len } of sides(x, 0.15, z, 3, 3)) {
      g.box(...at(0, 0.342, 0.009), len, 0.64, 0.035, TEAL, angle);
      g.plane(...at(0, 1.42, 0.035), 2.54, 1.14, angle, INK);
      lit.plane(...at(0, 1.48, 0.052), 2.34, 0.885, angle, '#e4974b', 0.13);
      g.box(...at(0, 0.863, 0.057), 2.67, 0.08, 0.173, PEARL, angle);
      for (const s of [-1, 1]) g.box(...at(s * 0.49, 1.44, 0.075), 0.055, 1.05, 0.06, TEAL, angle);
      gfx.wall('word', z === 3 ? 'KIOSK' : 'TICKETS', ...at(0, h - 0.31, 0.045), angle, 2.3, 0.41, MILK);
    }
  }
  // Existing open-sided bus shelter, keeping the transparent centre clear.
  for (const z of [-1.33, 1.33]) {
    gfx.wall('poster', z < 0 ? 'HALCYON' : 'SUMMIT', 10.514, 1.53, z, -halfPi, 0.69, 0.97, z < 0 ? AQUA : CORAL);
  }
  gfx.wall('word', 'MERIDIAN', 10.395, 2.323, 0, -halfPi, 2.78, 0.52, MILK);
}

function market(kit: SceneKit) {
  const { detail: g, lit, gfx } = kit,
    rand = randomStream(903);
  g.box(0, 4.412, -25.937, 8.56, 1.31, 0.173, INK);
  gfx.wall('word', 'NORTH MARKET', 0, 4.42, -25.833, 0, 6.98, 1.06, PEARL);
  for (const s of [-1, 1]) {
    awning(kit, s * 7, 4.486, -25.966, 0, 5.058, 0.84, RED);
    g.box(s * 7, 3.911, -25.93, 4.4, 0.13, 0.087, INK);
    for (const t of [-1, 1]) {
      const px = 7 * s + t * 1.615;
      g.box(px, 1.724, -25.968, 0.17, 3.11, 0.121, PEARL);
      g.box(px, 0.36, -25.936, 0.32, 0.5, 0.186, STEEL);
      g.box(px, 2.95, -25.92, 0.17, 0.22, 0.21, INK);
      lit.box(px, 2.93, -25.82, 0.094, 0.153, 0.092, '#fed89c');
    }
    const x = s * 3.5;
    g.box(x, 1.36, -25.98, 1.95, 0.166, 0.212, PEARL);
    g.box(x, 2.825, -25.98, 1.91, 0.146, 0.203, PEARL);
    gfx.wall('poster', s < 0 ? 'SOLSTICE' : 'SUNFALL', s * 10.48, 2.16, -25.95, 0, 1.878, 2.28, s < 0 ? AQUA : CORAL);
    flowers(kit, rand, s * 6.7, 6.45, -25.842, 0, 4.4, 0.827);
    gfx.wall('poster', s < 0 ? 'ORBIT' : 'HALCYON', 10.34 * s, 2.15, -26.551, Math.PI, 1.86, 2.29, s < 0 ? CORAL : AQUA);
    for (const z of [-32, -44]) {
      g.box(s * 6, 0.45, z, 0.9, 0.61, 0.9, TEAL);
      g.box(s * 6, 4.89, z, 1.1, 0.42, 1.1, STEEL);
      g.box(s * 6, 3.456, z, 0.88, 0.18, 0.88, RED);
      gfx.wall('number', s < 0 ? '01' : '02', s * 6, 2.36, z + 0.426, 0, 0.68, 0.77, INK);
    }
    for (const z of [-30, -40, -46]) {
      g.box(s * 6, 5.04, z, 9.3, 0.16, 0.18, INK);
      lit.box(s * 6, 4.94, z, 8.23, 0.037, 0.14, tint('#ffd492', 1.8));
    }
    g.box(s * 6, 0.368, -38, 6.06, 0.412, 1.238, STEEL);
    g.box(s * 6, 1.087, -38, 6.086, 0.146, 1.29, PEARL);
    for (const t of [-1, 1]) {
      gfx.wall('word', s < 0 ? 'MARKET' : 'PRODUCE', s * 6, 0.81, -38 + t * 0.613, t < 0 ? Math.PI : 0, 2.86, 0.46, PEARL);
    }
    g.box(s * 11.985, 3.86, -38, 0.17, 0.42, 23.89, TEAL);
    g.box(s * 11.985, 4.922, -38, 0.21, 0.24, 23.92, PEARL);
  }
  g.box(0, 4.054, -49.993, 6.51, 0.91, 0.145, TEAL);
  gfx.wall('word', 'NORTH MARKET', 0, 4.055, -50.075, Math.PI, 5.76, 0.81, MILK);
}

/** A single carriage, distinct doors, dark wheel housings and platform
 * lettering. Keep both ends and the entire roof clear for a running vault. */
function station({ detail: g, lit, gfx }: SceneKit) {
  const base = 7.15;
  for (const z of [-1, 1]) {
    const a = z < 0 ? Math.PI : 0;
    const frame = g.frame(-4, base, 38 + z * 1.5, a);
    frame(0, 0.29, 0.034, 14, 0.536, 0.079, INK);
    frame(0, 0.69, 0.018, 14, 0.25, 0.068, RED);
    frame(0, 1.871, 0.013, 13.87, 1.83, 0.07, INK);
    frame(0, 2.923, 0.011, 14, 0.24, 0.079, RED);
    for (let i = -5; i <= 5; i++) {
      const u = i * 1.16;
      const door = Math.abs(i) === 3;
      if (door) {
        frame(u, 1.621, 0.058, 1.22, 2.4, 0.048, RED);
        frame(u, 0.975, 0.094, 0.058, 1.15, 0.019, INK);
      }
      lit.plane(
        ...offset(-4, base, 38 + z * 1.5, a, u, 1.98, 0.089),
        door ? 0.779 : 1.021,
        1.053,
        a,
        door ? '#507e9d' : i % 3 ? '#ffc078' : '#f6d990',
        0.32
      );
    }
    gfx.wall('word', 'MERIDIAN', -4, base + 1.116, 38 + z * 1.577, a, 3.83, 0.44, MILK);
    // Sleeper ends and the light strip under each platform lip.
    for (let i = -15; i <= 15; i++) g.box(1 + i * 1.569, base + 0.023, 38 + z * 1.71, 0.19, 0.052, 0.538, STEEL);
    g.box(1, 6.739, 38 + z * 3.6, 50, 0.239, 0.39, STEEL);
    lit.box(1, 6.643, 38 + z * 3.68, 49.94, 0.054, 0.31, '#ffb553');
    const x = -4 + z * 7.031;
    g.box(x, base + 1.921, 38, 0.079, 1.973, 2.988, INK);
    lit.plane(x + 0.051 * z, base + 1.987, 38, 2.63, 1.137, z * halfPi, '#4984ab', 0.32);
    for (const s of [-1, 1]) lit.box(x + 0.057 * z, base + 0.79, 38 + s, 0.047, 0.155, 0.387, z > 0 ? '#ffeaa1' : RED);
  }
  for (const x of [-18, -6, 6, 18]) {
    g.box(x, 0.48, 38, 1.55, 0.61, 3.15, INK);
    g.box(x, 4.33, 38, 1.51, 0.55, 3.12, TEAL);
    g.box(x, 6.59, 38, 2.02, 0.52, 3.57, STEEL);
    gfx.wall('poster', x > 0 ? 'TRANSIT' : 'RUSH', x, 2.27, 36.457, Math.PI, 1.235, 1.76, x > 0 ? AQUA : CORAL);
  }
  gfx.wall('route', '03 STATION', 7.5, 4.47, 29.442, Math.PI, 2.83, 0.794, TEAL);
}

function rooftops(kit: SceneKit) {
  const { map, detail: g, gfx, lit } = kit,
    rand = randomStream(225);
  for (const b of map.brushes) {
    if ((b.flags ?? 0) & (BF.INVISIBLE | BF.DECOR)) continue;
    const [x, y, z] = b.p,
      [w, h, d] = b.s,
      a = ((b.yaw ?? 0) * Math.PI) / 180;
    if (b.mat === 'metal' && w === 2 && h === 1.1) {
      for (const { at, angle, len } of sides(x, y, z, w, d, a)) {
        gfx.wall('vent', '', ...at(0, 0.58, 0.033), angle, len - 0.17, 0.78);
      }
      g.drum(x, y + 1.22, z, 0.512, 0.028, STEEL, 0.512, 12);
      g.ring(x, y + 1.258, z, 0.425, 0.046, PEARL, 0, 2 * Math.PI, 12);
      for (let j = 0; j < 4; j++) g.box(x, y + 1.263 + j * 0.003, z, 0.94, 0.005, 0.024, PEARL, (j * Math.PI) / 4);
    }
    if (b.mat === 'tank' && w === 2.8) {
      for (const v of [0.15, 0.51, 2.54, 2.88]) g.box(x, y + v, z, w + 0.077, 0.129, d + 0.077, STEEL, a);
      for (const { at, angle } of sides(x, y, z, w, d, a)) {
        gfx.wall('emblem', '', ...at(0, 1.56, 0.038), angle, 1.29, 1.29, PEARL);
        for (const s of [-1, 1]) g.box(...at(s * 1.1, 1.51, 0.016), 0.096, 2.77, 0.052, STEEL, angle);
      }
    }
    if (b.mat === 'metal_dark' && w === 0.18 && h >= 4.5) {
      g.drum(x, y, z, 0.17, 0.24, INK, 0.145, 8);
      g.drum(x, y + 0.24, z, 0.135, 1.06, STEEL, 0.124, 8);
      g.drum(x, y + 1.234, z, 0.138, 0.18, GOLD, 0.139, 8);
      g.drum(x, y + h - 0.38, z, 0.162, 0.148, PEARL, 0.16, 8);
    }
    if (b.mat === 'plaster' && h === 2.6 && w > 2) {
      g.plane(x, y + 1.1, z + d * 0.5 + 0.036, 1.317, 2.2, 0, TEAL);
      g.plane(x + 0.48, y + 1.02, z + d * 0.5 + 0.041, 0.221, 0.1, 0, PEARL);
      gfx.wall('vent', '', x, y + 1.823, z + d * 0.5 + 0.053, 0, 0.91, 0.312);
    }
    if (b.mat.startsWith('container_') && w === 2.2) {
      g.box(x, y + 1.325, z, 2.302, 0.152, 1.397, STEEL, a);
      g.box(x, y + 0.112, z, 2.242, 0.216, 1.334, INK, a);
      for (const { at, angle, len } of sides(x, y, z, w, d, a)) {
        if (len >= 2) gfx.wall('stripe', '', ...at(0, 0.731, 0.036), angle, 1.39, 0.31, GOLD);
      }
    }
    if (b.mat === 'concrete' && x === -35.3 && w === 1.4) {
      g.box(-34.612, y + 0.684, z, 0.097, 0.084, 3.66, INK);
      for (let i = -3; i <= 3; i++) g.box(-34.6, y + 0.432, z + i * 0.58, 0.063, 0.49, 0.063, INK);
      flowers(kit, rand, -34.54, y + 0.68, z + 1, halfPi, 1.36, 0.71);
    }
    if (b.mat === 'concrete_dark' && w === 0.7 && h === 3.7) {
      g.box(x, y + 0.35, z, 0.758, 0.69, 0.758, y > 1 ? TEAL : GOLD);
      g.box(x, y + 1.14, z, 0.749, 0.126, 0.749, PEARL);
      g.box(x, y + 3.516, z, 0.87, 0.357, 0.87, INK);
    }
    if (b.mat === 'metal_yellow' && h === 22) {
      for (const { at } of sides(x, y, z, w, d)) {
        for (let i = 0; i < 11; i++) {
          const dir = i % 2 === 0 ? 1 : -1;
          g.rod(at(-0.76 * dir, 2 * i + 0.07, 0.018), at(0.76 * dir, i * 2 + 1.97, 0.018), 0.068, INK, 0.065, 4);
        }
      }
      g.rod([50, 26.35, 50], [27.16, 23.37, 50], 0.039, INK);
      g.rod([50, 26.35, 50], [53.17, 23.37, 50], 0.041, INK);
      lit.box(50, 26.42, 50, 0.33, 0.2, 0.33, CORAL);
    }
  }
  gfx.wall('title', 'VECTOR RUSH', 49.738, 16.33, -38, -halfPi, 17.1, 3.7, CORAL);
  gfx.wall('title', 'MERIDIAN', 47, 13.34, 11.632, 0, 5.67, 1.51, TEAL);
  gfx.wall('word', 'PARKING', -23.964, 4.61, 6.58, halfPi, 4.71, 0.829, INK);
  gfx.wall('route', '02 GARAGE', -23.969, 4.61, -6.61, halfPi, 4.2, 0.92, TEAL);
  for (const s of [-1, 1]) {
    g.box(-24.028, 4.997, s * 7, 0.135, 0.141, 9.91, GOLD);
    g.box(-24.076, 4.283, s * 7, 0.212, 0.126, 9.91, STEEL);
    gfx.wall('poster', s > 0 ? 'RUSH' : 'HALCYON', 29 + s * 2.4, 2.128, -23.793, 0, 2.44, 2.91, s > 0 ? CORAL : AQUA);
    {
      g.box(-35.55, 3.777, s * 6.21, 17.24, 0.104, 0.53, STEEL);
      lit.box(-35.55, 3.661, s * 6.21, 13.084, 0.092, 0.183, '#ffe7b2');
      g.box(-36.84, 0.171, s * 9.731, 14.315, 0.026, 0.076, PEARL);
    }
  }
  shopfront(kit, 25.9, 0.186, 0, -halfPi, 16.72, TEAL, false);
  awning(kit, -30.5, 3.737, -26.828, 0, 5.47, 0.782, TEAL);
}

/** Tram stops and ticket halls on opposite platforms. The projecting
 * awnings stay below the ledge and clear of both launch points. */
function tramStops(kit: SceneKit) {
  const { detail: g, lit, gfx, low } = kit;
  const rand = randomStream(233);
  express(kit, -33, 10.36);
  express(kit, 34, 8.75);
  for (const s of [-1, 1]) {
    const a = s < 0 ? 0 : Math.PI;
    const colour = s < 0 ? RED : TEAL,
      accent = s < 0 ? CORAL : AQUA;
    const street = s < 0 ? 'SOUTH LINE' : 'NORTH LINE';
    for (const [x, z, w, d, h] of [
      [s * 20, s * 16, 18, 10, 7.1],
      [-s * 15, s * 16, 8, 8, 7.1],
      [s * 33, 0, 12, 16, 4.1],
    ]) {
      const large = w === 18;
      g.box(x, h - 0.313, z, w + 0.158, 0.164, d + 0.158, INK);
      g.box(x, h - 0.144, z, w + 0.224, 0.127, d + 0.224, PEARL);
      g.box(x, 0.201, z, w + 0.168, 0.383, d + 0.165, STEEL);
      g.box(x, 0.594, z, w + 0.105, 0.121, d + 0.105, colour);
      for (const { at, angle, len } of sides(x, 0, z, w, d)) {
        for (const t of [-1, 1]) {
          g.box(...at(t * (len * 0.5 - 0.171), h * 0.5, 0.047), 0.291, h - 0.04, 0.177, INK, angle);
          if (!low) g.box(...at(t * (len * 0.5 - 0.179), 1.18, 0.093), 0.31, 0.86, 0.213, colour, angle);
        }
        if (h < 6) continue;
        if (Math.cos(angle - a) > 0.998) {
          const n = large ? 3 : 1;
          for (let i = 0; i < n; i++) {
            const u = (i - (n - 1) / 2) * 5.438;
            shopfront(kit, ...at(u, 0.068, 0.071), angle, 4.781, colour, (i === 1) === large);
          }
          const sign = large ? street : s > 0 ? 'TICKETS' : 'COFFEE';
          const width = large ? 9.731 : 6.135;
          g.box(...at(0, 5.75, 0.063), width, 1.467, 0.18, INK, angle);
          gfx.wall(large ? 'title' : 'word', sign, ...at(0, 5.751, 0.179), angle, width - 0.11, 1.309, large ? accent : MILK);
          if (large)
            for (const t of [-1, 1]) {
              lit.plane(...at(t * 6.971, 5.74, 0.043), 2.72, 0.099, angle, accent);
              g.box(...at(t * 6.974, 5.462, 0.018), 2.722, 0.186, 0.146, PEARL, angle);
            }
        } else if (Math.cos(angle - a) < -0.98) {
          for (const t of [-1, 1]) gfx.wall('vent', '', ...at(t * len * 0.268, 1.03, 0.076), angle, len * 0.308, 0.876);
        } else {
          const face = len * 0.338;
          gfx.wall('number', s < 0 ? '01' : '02', ...at(0, 5.329, 0.048), angle, 2.117, 2.18, MILK);
          for (const t of [-1, 1]) {
            g.box(...at(t * face, 1.51, 0.121), 0.191, 3.012, 0.202, INK, angle);
            g.box(...at(t * face, 2.627, 0.174), 0.216, 0.38, 0.223, colour, angle);
          }
          gfx.wall('vent', '', ...at(0, 1.128, 0.065), angle, 2.871, 0.73);
        }
      }
      if (h >= 6) {
        for (const t of [-1, 1]) {
          g.box(x, h + 0.014, z + t * (d * 0.5 - 0.36), w - 0.52, 0.016, 0.121, PEARL);
          g.box(x + t * (w * 0.5 - 0.367), h + 0.019, z, 0.118, 0.023, d - 0.6, PEARL);
        }
        gfx.floor('emblem', '', x, h + 0.044, z, a, 3.022, 3.022, accent);
      }
    }
    // Turn the wall-run slabs into route boards and mark both
    // unprotected sides of the raised pedestrian crossing.
    const u = s * 12,
      Z = s * 4;
    for (const t of [-1, 1]) {
      const angle = t > 0 ? 0 : Math.PI;
      g.box(u, 2.756, Z + t * 0.526, 7.81, 2.854, 0.132, STEEL);
      gfx.wall('wall', 'WALL RUN', u, 2.82, Z + t * 0.616, angle, 6.968, 1.497, accent);
      lit.box(u, 4.132, Z + t * 0.587, 7.833, 0.075, 0.138, accent);
      g.box(u, 1.187, Z + t * 0.533, 7.831, 0.152, 0.162, colour);
      g.box(10.937 * t, 6.75, s * 16, 0.13, 0.442, 4.051, colour);
      g.box(0, 6.829, s * 16 + t * 2.014, 21.958, 0.221, 0.1, colour);
      lit.box(0, 6.812, s * 16 + t * 2.078, 21.324, 0.071, 0.036, accent);
    }
    for (const i of [-2, -1, 0, 1, 2]) {
      const X = i * 12 + 3;
      g.drum(X, 6.8, s * 26.237, 0.139, 6.432, STEEL, 0.096, 6);
      g.box(X, 13.305, s * 26.038, 1.764, 0.233, 1.13, INK);
      lit.box(X, 13.137, s * 25.919, 1.624, 0.134, 0.96, tint('#ffe0a2', 1.805));
    }
    for (let i = 0; i < 13; i++) {
      const X = 6 * i - 36;
      const y = 6.4 + rand() * 2.9;
      const z = 27.4 * s;
      g.drum(X, 0, z, 0.325, y, '#633c38', 0.163, 5);
      cluster(g, rand, X, y, z, 2.821, 2.34, 2.352, '#722639', i % 3 === 0 ? '#ee4c30' : '#f6903b', 6);
      if (!low) cluster(g, rand, X + 1.178, y - 0.214, z, 1.914, 1.71, 1.988, '#ac3230', '#ffb749', 5);
    }
  }
}

function overpass(kit: SceneKit) {
  tramStops(kit);
  const { detail: g, gfx, lit } = kit;
  g.box(0, -2, 0, 288, 1, 288, INK);
  for (const s of [-1, 1]) {
    const color = s < 0 ? RED : TEAL,
      accent = s < 0 ? CORAL : AQUA;
    const a = s < 0 ? 0 : Math.PI;
    for (const x of [-30, -19, -8, 3, 14, 25, 36]) {
      const px = x * s;
      g.box(px, 3.42, s * 23.997, 0.39, 6.863, 0.193, STEEL);
      g.box(px, 4.72, s * 23.893, 0.181, 3.34, 0.056, color);
      lit.box(px, 6.45, s * 23.823, 0.197, 0.47, 0.057, accent);
    }
    g.box(0, 6.98, 24.26 * s, 78.45, 0.27, 0.87, PEARL);
    g.box(0, 5.3, 24.012 * s, 78, 0.17, 0.13, INK);
    g.box(0, 1.32, 24.015 * s, 78, 0.24, 0.156, color);
    g.box(39.1 * s, 6.98, 0, 0.86, 0.27, 48, PEARL);
    g.box(39.04 * s, 5.12, 0, 0.193, 0.42, 48, color);
    gfx.wall('title', 'OVERPASS', 1 * s, 4.056, 23.94 * s, a, 8.18, 1.922, accent);
    gfx.wall('route', s < 0 ? '01 WEST' : '02 EAST', 38.941 * s, 5.644, 0, -s * halfPi, 7.77, 1.61, accent);
    for (const u of [-12, 0, 12]) {
      gfx.wall('poster', s < 0 ? 'TRANSIT' : 'MERIDIAN', 38.936 * s, 2.7, u, -s * halfPi, 2.81, 3.47, accent);
    }
    for (const t of [-1, 1]) {
      g.box(0, 0.011, s * 8.15 + t * 2.39, 60, 0.014, 0.111, PEARL);
      if (t === 1) for (let j = -4; j <= 4; j++) g.box(j * 6, 0.017, s * 8.15, 3, 0.019, 0.157, GOLD);
      if (t === 1) g.box(0, 7.016, s * 7.3, 2.38, 0.014, 0.06, GOLD);
    }
    for (const z of [-5, 5]) {
      g.box(1.43 * s, 7.013, z, 0.105, 0.017, 9, color);
    }
    gfx.wall('number', s < 0 ? '01' : '02', 2.073 * s, 3.6, 0, s * halfPi, 2.842, 3.15, accent);
    gfx.wall('sweep', '', 0, 3.14, 2.55 * s, s > 0 ? 0 : Math.PI, 3.66, 1.4, GOLD);
    gfx.floor('sweep', '', 9 * s, 0.023, 8.15 * s, a, 3.41, 1.122, PEARL);
    gfx.floor('stripe', '', 0, 7.03, 9.81 * s, a, 3.88, 1.44, MILK);
    awning(kit, 20 * s, 3.912, 10.824 * s, a, 5.93, 0.36, color);
    awning(kit, -15 * s, 3.912, 11.824 * s, a, 4.92, 0.36, color);
  }
  for (const { angle, at, len } of sides(0, 7, 0, 3, 3)) {
    gfx.wall('stripe', '', ...at(0, 0.724, 0.025), angle, len * 0.72, 0.436, PEARL);
  }
  g.box(0, 0.423, 0, 4.125, 0.82, 5.127, INK);
  g.box(0, 5.982, 0, 4.142, 0.631, 5.134, STEEL);
}

export function city(kit: SceneKit) {
  if (kit.map.id === 'overpass') overpass(kit);
  else {
    edgeDistrict(kit);
    streets(kit);
    plaza(kit);
    market(kit);
    station(kit);
    rooftops(kit);
  }
}
