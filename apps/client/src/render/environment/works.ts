import { BF } from '@vr/shared';
import { mix, offset, Point, sides, tint } from './batch';
import { AQUA, CORAL, INK, MILK, randomStream, TAU } from './direction';
import type { SceneKit } from './kit';

const STEEL = '#34495f',
  YELLOW = '#ffad25',
  RED = '#e2492a',
  TEAL = '#226b77',
  PEARL = '#f8e3b4',
  SILVER = '#a0b7bc';
const right = Math.PI / 2;

/** Cable stays, counterweight and tapered truss of a dockside crane. */
function crane({ detail: g, lit, low }: SceneKit, x: number, z: number, yaw: number, k: number, col: string) {
  const p = (u: number, v: number, t = 0) => offset(x, 0, z, yaw, u * k, v * k, t * k);
  const beam = (a: Point, b: Point, r: number, c = col) => g.rod(a, b, r * k, c, r * k, 4);
  const block = (u: number, v: number, d: number, w: number, h: number, b: number, c: string) =>
    g.box(...p(u, v, d), w * k, h * k, b * k, c, yaw);
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      beam(p(8 * s, -1, 5 * t), p(4 * s, 24, 1.66 * t), 1.22);
      beam(p(4 * s, 24, 1.66 * t), p(-1, 34, 1 * t), 0.55);
    }
    block(s * 8, 3, 0, 2.77, 3, 14, STEEL);
    beam(p(s * 6.8, 13, -4), p(s * 6.8, 13, 4), 0.7, STEEL);
    beam(p(-14, 24, 1.26 * s), p(-1, 34, 1 * s), 0.114, INK);
    for (const u of [16, 30]) beam(p(-1, 34, s), p(u, 25, s), 0.095, INK);
    if (!low)
      for (let j = -13; j < 32; j += 2) {
        const h = j % 4 === -1 || j % 4 === 3;
        beam(p(j, h ? 23.36 : 24.83, 1.17 * s), p(j + 2, h ? 24.83 : 23.36, 1.17 * s), 0.143);
      }
  }
  block(9.4, 23.23, 0, 48.76, 0.42, 2.66, STEEL);
  block(9.4, 24.94, 0, 48.76, 0.41, 2.66, col);
  block(-10.4, 25.81, 0, 6.1, 2.16, 4.14, STEEL);
  block(0, 33.94, 0, 2.4, 0.51, 3.8, STEEL);
  lit.box(...p(0, 34.4, 0), 0.32, 0.42, 0.32, tint(CORAL, 1.68));
  block(9.45, 22.72, 0, 3.84, 1.22, 3.41, col);
  block(9.45, 21.13, 0, 3.48, 2.27, 3.32, STEEL);
  block(9.45, 21.56, 0, 3.7, 1.08, 3.51, '#36697a');
  for (const s of [-1, 1]) beam(p(21 + s, 23), p(21 + s * 0.62, 14), 0.064, INK);
  block(21, 13.83, 0, 2.56, 0.81, 2.86, STEEL);
  block(21, 12.12, 0, 6.54, 2.61, 2.5, col);
}

function port(kit: SceneKit, compact: boolean) {
  const { detail: g, lit, gfx, distant, low } = kit;
  const X = compact ? 23 : 62,
    Z = compact ? 16 : 56;
  const rand = randomStream(5013);
  const k = compact ? 0.83 : 1.37;
  for (let i = 0; i < 97; i++) {
    const t = (i * TAU) / 97,
      r = (compact ? 112 : 186) + rand() * 38,
      h = 12 + rand() ** 2 * 53;
    const c = mix('#2e5168', kit.map.theme.fog, 0.36 + rand() * 0.41);
    const x = r * Math.sin(t),
      z = r * Math.cos(t);
    const w = 12 + rand() * 22,
      d = 14 + rand() * 16;
    distant.box(x, h / 2, z, w, h, d, c, t, 0.57);
    const at = (u: number, v: number, depth: number) => offset(x, 0, z, t, u, v, -d * 0.5 - depth);
    distant.plane(...at(0, h - 2, 0.046), w, 0.64, t, tint(c, 0.73));
    if (i % 3 === 1) {
      for (let j = 1; j <= 6; j++) distant.plane(...at(-w * 0.1, h - 3 - j * 1.98, 0.051), w * 0.7, 0.82, t, tint(c, 0.86));
    } else {
      for (const s of [-1, 1]) distant.plane(...at(w * 0.4 * s, h * 0.5, 0.027), 0.48, h, t, tint(c, 1.36), 0.71);
    }
    if (i % 3 === 0) distant.drum(x, h, z, 2.75, 7, c, 2, 7);
    if (i % 5 === 0) distant.rod([x, h, z], [x, h + 13, z], 0.41, c, 0.19, 4);
  }
  g.box(0, -1.12, 0, 420, 1, 420, STEEL);
  for (const s of [-1, 1]) {
    crane(kit, -s * X * 0.72, (Z + 16 * k) * s, s < 0 ? Math.PI - 0.13 : -0.11, k, s < 0 ? RED : YELLOW);
    crane(kit, s * (X + 17 * k), Z * 0.42 * s, s * 1.73, k * 0.736, s > 0 ? RED : YELLOW);
    for (let i = 0; i < 3; i++) {
      const x = -s * (X + 13 * k + i * 4 * k),
        z = s * (-Z * 0.59 + i * 5);
      g.drum(x, -1, z, 5.5 * k, 17 * k, '#7d939a', 4.96 * k, 13);
      g.drum(x, 16 * k - 1, z, 5.128 * k, 0.84 * k, RED, 5.11 * k, 13);
      g.drum(x, 17 * k - 1, z, 4.9 * k, 3 * k, SILVER, 0.7 * k, 13);
      if (!low)
        for (let j = 0; j < 4; j++)
          g.drum(x, (4 + 3 * j) * k, z, k * (5.43 - j * 0.072), 0.218 * k, TEAL, k * (5.43 - j * 0.072), 13);
    }
  }
  for (const [i, { at, len, angle }] of sides(0, 0, 0, X * 2, Z * 2).entries()) {
    const yaw = angle + Math.PI,
      H = compact ? 7 : i % 2 ? 18 : i === 0 ? 14 : 16;
    const frame = g.frame(...at(0, 0, 0), yaw),
      n = Math.ceil(len / (compact ? 6 : 11));
    frame(0, H - 0.265, 0, len, 0.44, 0.49, STEEL);
    frame(0, H - 0.552, 0.11, len, 0.113, 0.356, YELLOW);
    frame(0, 0.15, 0, len, 0.286, 0.21, STEEL);
    const accent = i === 1 || i === 2 ? CORAL : AQUA;
    for (let j = 0; j < n; j++) {
      const t = len * ((j + 0.5) / n - 0.5),
        width = len / n;
      for (const s of [-1, 1]) {
        if (j && s < 0) continue;
        frame(t + s * (width * 0.5 - 0.062), H * 0.5, 0.087, 0.23, H, 0.215, STEEL);
        frame(t + s * (width * 0.5 - 0.062), 1.32, 0.15, 0.36, 2.61, 0.193, YELLOW);
      }
      if (!compact && j % 2 === 0) {
        const w = Math.min(7.21, width * 0.84);
        frame(t, 3.83, 0.12, w, 7.53, 0.26, STEEL);
        for (let l = 0; l < 13; l++) frame(t, 0.65 + l * 0.49, 0.26, w - 0.64, 0.461, 0.066, '#637889');
        frame(t, 7.44, 0.27, w + 0.25, 0.38, 0.28, '#395369');
        gfx.wall('number', '0' + ((j % 8) + 1), ...at(-t, 4.28, -0.35), yaw, 2.05, 2.06, PEARL);
      }
      if (!compact || j % 2 === 0) {
        gfx.wall('vent', '', ...at(-t, H - 0.16 * H, -0.136), yaw, width * 0.6, compact ? 0.53 : 1.32);
        lit.plane(...at(-t, H * 0.731, -0.162), width * 0.44, 0.119, yaw, '#ffc586');
      }
    }
    if (compact) {
      frame(0, 4.31, 0.2, 9.24, 2.037, 0.214, INK);
      gfx.wall(
        i % 2 ? 'route' : 'title',
        i % 2 ? (i === 3 ? '01 WEST' : '02 EAST') : 'HOIST',
        ...at(0, 4.31, -0.317),
        yaw,
        8.64,
        1.81,
        accent
      );
    } else if (i % 2 === 0) {
      gfx.wall('title', 'KILN WORKS', ...at(0, 9.08, -0.216), yaw, 12.89, 2.55, accent);
    }
  }
}

function bay(kit: SceneKit, x: number, z: number, yaw: number, w: number, h: number, name: string, col: string) {
  const { detail: g, lit, gfx } = kit;
  const p = (u: number, v: number, t: number) => offset(x, 0, z, yaw, u, v, t);
  const frame = g.frame(x, 0, z, yaw);
  for (const s of [-1, 1]) {
    const u = s * (w / 2 + 0.189);
    frame(u, h / 2, 0.016, 0.371, h, 0.149, STEEL);
    frame(u, 0.8, 0.059, 0.414, 1.59, 0.188, YELLOW);
    for (let j = 0; j < 3; j++) frame(u, 0.4 + 0.39 * j, 0.17, 0.42, 0.115, 0.008, INK);
    lit.plane(...p(u, h - 0.54, 0.121), 0.133, 0.73, yaw, '#ffb03d');
    frame(u, 0.64, -0.63, 0.357, 1.28, 0.136, YELLOW);
  }
  frame(0, h + 0.226, 0.071, w + 1.12, 0.417, 0.391, col);
  lit.box(...p(0, h + 0.079, 0.263), w * 0.88, 0.097, 0.083, tint('#ffe58e', 1.64), yaw);
  frame(0, h + 1.187, 0.054, w * 0.82, 1.282, 0.19, INK);
  gfx.wall('word', name, ...p(0, h + 1.19, 0.176), yaw, w * 0.77, 1.085, MILK);
  gfx.floor('stripe', '', ...p(0, 0.024, 0.62), yaw, w, 0.68, YELLOW);
}

function warehouses(kit: SceneKit) {
  const { detail: g, gfx, lit, map } = kit;
  for (const s of [-1, 1]) {
    const x = 32 * s,
      z = s * 10,
      H = s > 0 ? 10 : 12,
      col = s < 0 ? YELLOW : RED;

    // Flush service strips outline the roof edges and skylight, including
    // the two ledges on either side of the opening into the west bay.
    const top = s < 0 ? 12.519 : 10.571;
    for (const t of [-1, 1]) {
      g.box(x + t * 17.27, top, z, 0.157, 0.019, 38.39, PEARL);
      g.box(x, top + 0.001, z + t * 19.259, 34.676, 0.021, 0.156, PEARL);
      if (s < 0) {
        g.box(-33 + t * 5.396, top, z, 0.479, 0.022, 28.948, YELLOW);
        g.box(-33, top, z + t * 14.384, 10.71, 0.025, 0.486, YELLOW);
        for (let i = -6; i <= 6; i++) {
          g.box(-33 + t * 5.396, top + 0.022, z + i * 2.114, 0.442, 0.011, 0.996, INK);
        }
      } else {
        g.box(x + t * 11.41, top, z, 0.089, 0.014, 36.86, SILVER);
        for (let j = -3; j <= 3; j++) g.box(x + t * 14.55, top, z + 4 * j, 5.32, 0.014, 0.103, SILVER);
      }
    }
    gfx.floor('number', s < 0 ? '01' : '02', s < 0 ? -21 : x, top + 0.033, z, 0, 7.15, 7.66, PEARL);
    if (s > 0) {
      g.ring(x, top + 0.017, z, 6.126, 0.21, col);
      g.ring(x, top + 0.019, z, 6.736, 0.066, PEARL);
      gfx.floor('title', 'KILN WORKS', x, top + 0.022, z + 11, 0, 12, 2.934, YELLOW);
    }
    for (const { angle, at, len } of sides(x, 0, z, 36, 40)) {
      g.plane(...at(0, H - 0.55, 0.046), len, 0.7, angle, col);
      g.plane(...at(0, H - 1.11, 0.042), len, 0.204, angle, STEEL);
      g.box(...at(0, H + 0.39, 0.022), len, 0.164, 0.073, STEEL, angle);
      for (const t of [-1, 1]) {
        g.box(...at(t * (len / 2 - 0.133), H / 2, 0.03), 0.293, H, 0.157, STEEL, angle);
      }
    }
    gfx.wall('number', s < 0 ? '01' : '02', 13.89 * s, H * 0.54, s < 0 ? -2 : 25, -s * right, 4.447, 4.412, s < 0 ? MILK : INK);
    gfx.wall('freight', '', s * 32, H - 2.66, 20 + s * 10 + 0.051, 0, 7.5, 1.86);
    gfx.wall('freight', '', s * 32, H - 2.6, -20 + s * 10 - 0.056, Math.PI, 7.5, 1.86);
    for (let j = -2; j <= 2; j++) {
      // Suspended ceiling ribs outside the skylight opening.
      const z1 = z + j * 7.31;
      if (s === 1) g.box(x, H - 0.28, z1, 34.87, 0.53, 0.221, STEEL);
      else {
        g.box(-43.749, H - 0.227, z1, 11.412, 0.427, 0.186, STEEL);
        g.box(-21.642, H - 0.227, z1, 13.19, 0.427, 0.186, STEEL);
      }
    }
  }
  for (const b of map.brushes) {
    if (!['cladding', 'cladding_blue'].includes(b.mat) || b.p[1] > 0.11 || b.s[1] > 14) continue;
    const [x, , z] = b.p,
      [w, h, d] = b.s;
    g.box(x, 0.385, z, w + 0.077, 0.748, d + 0.081, STEEL);
    g.box(x, 0.914, z, w + 0.064, 0.24, d + 0.059, b.mat === 'cladding' ? RED : YELLOW);
    if (Math.max(w, d) > 5.4 && h >= 9) {
      for (const { at, angle, len } of sides(x, 0, z, w, d)) {
        if (len < 5) continue;
        const n = Math.floor(len / 4.7);
        for (let j = 0; j < n; j++) {
          const u = len * ((j + 0.5) / n - 0.5);
          g.box(...at(u, h * 0.5, 0.017), 0.094, h - 0.32, 0.089, STEEL, angle);
        }
      }
    }
  }
  bay(kit, -14, -10, right, 8, 6, 'RECEIVING', YELLOW);
  bay(kit, -14, 4, right, 4, 4, '01', YELLOW);
  bay(kit, -40, -30, Math.PI, 4, 4, '01', YELLOW);
  bay(kit, -20, 10, 0, 6, 5, 'WEST', YELLOW);
  bay(kit, 14, 0, -right, 8, 6, 'DISPATCH', RED);
  bay(kit, 14, 20, -right, 4, 4, '02', RED);
  bay(kit, 24, -10, Math.PI, 4, 4, '02', RED);
  bay(kit, 40, -10, Math.PI, 6, 5, 'EAST', RED);
  bay(kit, 32, 30, 0, 8, 6, 'LOADING', RED);
  // Racking has closed bins which match the solid wall behind each shelf.
  for (const x of [-40, -32, -24]) {
    for (const s of [-1, 1]) {
      g.plane(x + s * 0.841, 1.533, -10, 17.92, 2.92, s * right, INK);
      for (let j = 0; j < 7; j++) {
        const z = -17.635 + j * 2.544;
        for (let v = 0; v < 2; v++) {
          const tone = [TEAL, '#aa7756', '#82909a', RED][((x + 44) / 4 + j + v) % 4];
          g.plane(x + s * 0.866, 0.842 + v * 1.43, z, 2.42, 1.28, s * right, tone, 0.53);
          g.box(x + s * 0.87, 0.853 + v * 1.43, z, 0.024, 1.28, 0.126, STEEL);
          if (!kit.low) g.plane(x + s * 0.895, 0.973 + v * 1.43, z + 0.6, 0.41, 0.209, s * right, MILK);
        }
      }
      for (const v of [0.14, 1.554, 3]) g.box(x + s * 0.858, v, -10, 0.083, 0.128, 18.066, YELLOW);
      if (s > 0) gfx.wall('number', '0' + (1 + (x + 40) / 8), x, 1.65, -19.05, Math.PI, 1.39, 1.76, INK);
    }
  }
  for (const x of [-38.24, -27.76]) {
    g.box(x, 12.512, -10, 0.21, 0.019, 27.92, YELLOW);
    lit.box(x, 11.937, -10, 0.129, 0.054, 27.93, '#c7eaea');
  }
  for (const s of [-1, 1]) {
    gfx.wall('route', s === 1 ? '02 EAST' : '01 WEST', s * 49.324, 8.011, s * 10, -s * right, 8.31, 1.96, s > 0 ? CORAL : AQUA);
  }
}

/** Raised walkways are still solid at their original coordinates. Steel web
 * and signal paint carry the structure down into the four feet. */
function gantry({ detail: g, lit, gfx }: SceneKit) {
  for (const s of [-1, 1]) {
    g.box(s * 3.48, 0.013, 0, 0.097, 0.012, 42.646, '#fce5b5');
    for (let i = -5; i <= 5; i++) {
      g.box(0.21, 0.014, i * 3.9, 0.095, 0.013, 1.86, YELLOW);
      g.box(s * 11.68, 0.013, i * 3.9, 0.136, 0.013, 2.4, YELLOW);
    }
    for (const z of [-27, -18, 7.8, 20.8]) {
      g.box(7.54 * s, 0.016, z, 8.35, 0.013, 0.087, PEARL);
      g.box(7.54 * s, 0.016, z + 0.21, 8.35, 0.013, 0.087, YELLOW);
    }
    for (const z of [-13, -1, 15]) gfx.floor('sweep', '', s * 1.7, 0.025, z, s * right, 2.65, 1.64, PEARL);
  }
  for (const z of [-22, 22]) {
    for (const x of [-11, 11]) {
      g.box(x, 0.46, z, 1.52, 0.88, 1.52, STEEL);
      g.box(x, 1.12, z, 1.5, 0.51, 1.5, RED);
      g.box(x, 13.43, z, 1.511, 1.08, 1.511, STEEL);
      for (const { angle, at } of sides(x, 0, z, 1.4, 1.4)) {
        g.plane(...at(0, 7.595, 0.04), 0.82, 10.48, angle, '#b15521', 0.65);
        for (let i = 0; i < 7; i++) {
          const v = i * 1.478 + 2.42;
          g.rod(at(-0.456, v, 0.081), at(0.456, v + 1.37, 0.081), 0.062, YELLOW, 0.062, 4);
        }
        for (const s of [-1, 1]) g.box(...at(s * 0.538, 7.6, 0.038), 0.106, 10.62, 0.12, YELLOW, angle);
      }
    }
    for (const s of [-1, 1]) {
      const zz = z + s * 0.72,
        a = s > 0 ? 0 : Math.PI;
      g.plane(0, 14.67, zz, 23.934, 0.99, a, STEEL);
      for (let j = 0; j < 20; j++) {
        const x = -11.901 + j * 1.191;
        g.rod(
          [x, j % 2 ? 14.18 : 15.16, zz + s * 0.06],
          [x + 1.191, j % 2 ? 15.16 : 14.18, zz + s * 0.06],
          0.069,
          YELLOW,
          0.067,
          4
        );
      }
      g.box(0, 14.678, zz + s * 0.108, 7.42, 1.05, 0.14, INK);
      gfx.wall('word', 'KILN WORKS', 0, 14.698, zz + s * 0.19, a, 6.56, 0.975, MILK);
      lit.box(10.98 * s, 15.55, z, 0.31, 0.32, 0.31, tint(RED, 2));
    }
  }
  for (const s of [-1, 1]) {
    const x = 2.49 * s;
    g.box(x, 15.508, 0, 0.104, 0.238, 45.226, STEEL);
    lit.box(x + s * 0.059, 15.508, 0, 0.038, 0.066, 45.21, YELLOW);
    for (const t of [-1, 1]) {
      g.rod([0.81 * s, 12.76, 4 + t * 0.61], [2.61 * s, 6.938, 4 + t * 0.92], 0.036, STEEL, 0.03, 4);
      g.box(2.6 * s, 6.97, 4 + t * 0.92, 0.433, 0.14, 0.32, YELLOW);
    }
    g.plane(0, 13.95, 4 + s * 1.538, 2.77, 1.45, s > 0 ? 0 : Math.PI, TEAL);
    gfx.wall('stripe', '', 0, 13.04, 4 + s * 1.544, s > 0 ? 0 : Math.PI, 2.81, 0.55, YELLOW);
  }
  gfx.wall('wall', 'SLIDE', 0, 1.818, -25.266, Math.PI, 4.23, 0.599, MILK);
  gfx.floor('sweep', '', 0, 0.013, -20.4, right, 3.54, 1.8, YELLOW);
}

function liftTruck(kit: SceneKit, x: number, z: number, a: number) {
  const { detail: g, lit } = kit;
  const p = (u: number, v: number, t: number) => offset(x, 0, z, a, u, v, t);
  const local = g.frame(x, 0, z, a);
  local(0, 0.29, 0, 2.22, 0.55, 1.23, STEEL);
  local(-0.861, 1.021, 0, 0.47, 0.659, 1.212, RED);
  local(0, 2.533, 0, 1.289, 0.142, 1.22, YELLOW);
  for (const s of [-1, 1]) {
    const angle = a + (s < 0 ? Math.PI : 0);
    for (const q of [-1, 1]) {
      const start = p(q * 0.728, 0.362, s * 0.52),
        end = p(q * 0.728, 0.362, s * 0.65);
      g.rod(start, end, 0.363, INK, 0.363, 12, true);
      g.rod(end, p(q * 0.728, 0.362, s * 0.673), 0.205, SILVER, 0.198, 8, true);
    }
    g.plane(...p(0, 1.979, 0.564 * s), 1.013, 0.893, angle, '#688698', 0.4);
    g.plane(...p(0.614 * s, 1.978, 0), 0.91, 0.891, angle + right, TEAL, 0.23);
    local(0.59, 1.322, s * 0.421, 0.078, 2.469, 0.087, STEEL);
    local(0.84, 0.152, s * 0.421, 0.54, 0.088, 0.12, INK);
    local(-0.48, 2.617, s * 0.37, 0.12, 0.099, 0.12, INK);
    lit.box(...p(-0.48, 2.693, s * 0.37), 0.091, 0.066, 0.094, CORAL, a);
  }
}

function yard(kit: SceneKit) {
  const { map, detail: g, gfx, lit } = kit;
  for (const b of map.brushes) {
    if ((b.flags ?? 0) & (BF.INVISIBLE | BF.DECOR)) continue;
    const [x, y, z] = b.p,
      [w, h, d] = b.s,
      a = ((b.yaw ?? 0) * Math.PI) / 180;
    if (b.mat === 'brick_dark' && h >= 14) {
      // Keep square stack sections at player height and taper in paint.
      for (let i = 0; i < 3; i++) {
        g.box(x, y + h - 1.42 - i * 2.7, z, w + 0.095, 1.3, d + 0.095, i === 1 ? RED : PEARL);
      }
      g.box(x, y + h - 0.29, z, w + 0.154, 0.42, d + 0.154, STEEL);
      g.box(x, y + h + 0.008, z, w * 0.81, 0.016, d * 0.81, INK);
      for (const v of [0.25, 0.5, 0.75]) g.box(x, y + h * v, z, w + 0.16, 0.174, d + 0.16, STEEL);
      for (const s of [-1, 1]) lit.box(x + s * (w * 0.5 - 0.07), y + h + 0.032, z, 0.17, 0.086, 0.16, CORAL);
    }
    if ((b.mat === 'metal' && w === 4 && d === 4) || (b.mat === 'metal_dark' && w === 4 && h === 3)) {
      g.drum(x, y + h + 0.039, z, 1.79, 0.019, INK, 1.79, 18);
      for (let j = 0; j < 12; j++) {
        const phi = (j * TAU) / 12;
        g.box(x + 0.96 * Math.sin(phi), y + h + 0.053, z + 0.96 * Math.cos(phi), 0.261, 0.013, 1.376, '#5d7682', phi - 0.182);
      }
      g.ring(x, y + h + 0.079, z, 1.682, 0.15, RED, 0, TAU, 24);
      g.drum(x, y + h + 0.058, z, 0.44, 0.038, SILVER, 0.39, 10);
      for (const { at, angle } of sides(x, y, z, w, d)) {
        gfx.wall('vent', '', ...at(0, h * 0.61, 0.056), angle, 3.447, 1.35);
      }
    }
    if (b.mat === 'tank' && w === 5) {
      for (const v of [0.4, 5.4, 9.3, 14.4]) g.box(x, v, z, 5.104, v === 0.4 ? 0.8 : 0.217, 5.104, STEEL, a);
      for (const { angle, at } of sides(x, 0.01, z, w, d, a)) {
        gfx.wall('number', '0' + (x === -45 ? 1 : x === -35 ? 2 : 3), ...at(0, 11.57, 0.087), angle, 2.03, 2.35, MILK);
        g.plane(...at(0, 8.55, 0.058), 2.02, 0.73, angle, RED);
        if (!kit.low) for (const s of [-1, 1]) g.box(...at(s * 0.86, 7.5, 0.077), 0.084, 14, 0.061, SILVER, angle);
      }
    }
    if (b.mat === 'metal_yellow' && w === 2.2 && d === 1.2) liftTruck(kit, x, z, a);
  }
  for (const [i, x] of [-6, 8, 22].entries()) {
    const color = i === 0 ? TEAL : i === 1 ? RED : STEEL;
    for (const s of [-1, 1]) {
      g.box(x + 1.31 * s, 2.24, 46, 0.056, 1.23, 11.84, color);
      gfx.wall('freight', '', x + 1.351 * s, 2.23, 46, right * s, 4.56, 1.14);
      g.box(x + 1.313 * s, 1.19, 46, 0.089, 0.133, 11.92, STEEL);
      for (const z of [41.66, 42.45, 50.1, 50.93]) {
        g.rod([x + 1.06 * s, 0.482, z], [x + 1.211 * s, 0.482, z], 0.477, INK, 0.476, 12, true);
        g.rod([x + 1.22 * s, 0.482, z], [x + 1.25 * s, 0.482, z], 0.26, SILVER, 0.26, 9, true);
      }
      g.box(x + s * 0.48, 2.56, 52.055, 0.046, 2.43, 0.052, STEEL);
    }
    gfx.wall('number', '0' + (i + 1), x, 2.692, 39.971, Math.PI, 1.38, 1.439, color);
    gfx.wall('stripe', '', x, 0.77, 31.966, Math.PI, 4.41, 1.238, INK);
  }
}

function hoist(kit: SceneKit) {
  const { detail: g, gfx, lit } = kit;
  for (const s of [-1, 1]) {
    for (const z of [-11.5, -5.5, 0.5, 6.5, 12.5]) {
      g.box(12.37 * s, 0.011, z, 18, 0.018, 0.1, YELLOW);
    }
    g.box(s * 3.47, 0.012, 0, 0.124, 0.021, 27.23, PEARL);
    g.box(s * 21.43, 0.015, 0, 0.094, 0.017, 27, PEARL);
    gfx.floor('sweep', '', s * 6.66, 0.018, 1, s > 0 ? Math.PI : 0, 3.23, 1.954, PEARL);
    g.box(s * 1.88, 4.011, 0, 0.12, 0.01, 19.5, YELLOW);
    g.box(s * 2, 3.84, 0, 0.114, 0.268, 19.913, STEEL);
    lit.box(s * 2.065, 3.86, 0, 0.024, 0.044, 19.872, '#ffc752');
    gfx.wall('emblem', '', s * 1.538, 1.966, 0, s * right, 1.971, 1.97, YELLOW);
  }
}

export function freightYard(kit: SceneKit) {
  const compact = kit.map.id === 'hoist';
  port(kit, compact);
  if (compact) hoist(kit);
  else {
    warehouses(kit);
    gantry(kit);
    yard(kit);
  }
}
