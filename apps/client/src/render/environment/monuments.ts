import { gondolas } from './lift';
import { offset, Point, sides, tint } from './batch';
import { AQUA, CORAL, INK, MILK, randomStream, TAU } from './direction';
import { tuft } from './leaves';
import { highlands } from './highlands';
import type { SceneKit } from './kit';

const BLUE = '#186977',
  INDIGO = '#204261',
  BRICK = '#b34732',
  GOLD = '#f6aa39',
  IVORY = '#ffe4ac';
const HALF = Math.PI / 2;

/**
 * The small temple is a four-faced solar clock. Each gilded needle sits
 * against the actual tower face. The four landings have a radial stone
 * mosaic so the axis of the court reads from a nearby roof or on foot.
 */
function solarCourt({ detail: g, lit, gfx }: SceneKit) {
  const plum = '#832f42',
    ink = '#243054',
    clay = '#c4492e',
    ochre = '#ffa731';
  g.box(0, 14.01, 0, 3.045, 7.53, 3.045, plum);
  for (const [y, w, h, c] of [
    [11.04, 3.13, 0.37, clay],
    [11.3, 3.21, 0.12, IVORY],
    [16.98, 3.17, 0.169, GOLD],
    [17.36, 3.24, 0.551, ink],
    [17.75, 3.4, 0.225, GOLD],
    [19.1, 3.32, 0.19, IVORY],
    [20.81, 3.2, 0.26, BRICK],
    [20.959, 3.29, 0.082, GOLD],
  ] as const)
    g.box(0, y, 0, w, h, w, c);
  for (const { angle, at } of sides(0, 9, 0, 3, 3)) {
    const panel = (x: number, y: number, d: number, w: number, h: number, c: string) => g.plane(...at(x, y, d), w, h, angle, c);
    for (const s of [-1, 1]) {
      panel(s * 1.319, 5.08, 0.04, 0.16, 5.59, ochre);
      panel(s * 1.078, 5.08, 0.045, 0.112, 5.59, clay);
    }
    panel(0, 5.35, 0.055, 1.881, 5.22, ink);
    g.face([at(-0.94, 2.77, 0.057), at(0, 2.35, 0.057), at(0.94, 2.77, 0.057)], ink);
    panel(0, 8.35, 0.191, 2.913, 0.078, IVORY);
    // Concentric enamel, raised dividers and a long tapered gold pointer.
    const point = (a: number, r: number, d: number) => at(r * Math.sin(a), 6.192 + r * Math.cos(a), d);
    for (const [radius, depth, c] of [
      [1.38, 0.074, ink],
      [1.29, 0.097, GOLD],
      [1.232, 0.105, IVORY],
      [1.079, 0.115, ink],
    ] as const) {
      const disk = Array.from({ length: 32 }, (_, i) => point((-i * TAU) / 32, radius, depth));
      g.face(disk, c);
    }
    for (let i = 0; i < 24; i++) {
      const a = (i * TAU) / 24,
        inner = i % 3 ? 0.899 : 0.737;
      g.face([point(a + 0.033, 1.045, 0.121), point(a - 0.033, 1.045, 0.121), point(a, inner, 0.121)], i % 3 ? IVORY : GOLD);
    }
    gfx.wall('sun', '', ...at(0, 6.192, 0.134), angle, 1.341, 1.341, ochre);
    g.face([at(-0.225, 5.835, 0.138), at(0, 2.674, 0.08), at(0, 5.835, 0.138)], IVORY);
    g.face([at(0.22, 5.835, 0.138), at(0, 2.674, 0.08), at(0, 5.835, 0.138)], GOLD);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) panel(s * 0.579, 3.336 + i * 0.349, 0.084, 0.225, 0.083, GOLD);
    // A wide amber lantern crowns the face without raising the roof.
    panel(0, 10.94, 0.054, 3.07, 1.51, ink);
    lit.plane(...at(0, 10.94, 0.079), 2.817, 1.24, angle, tint('#ffa724', 1.64));
    for (let i = -3; i <= 3; i++) panel(0.4 * i, 10.94, 0.095, 0.073, 1.295, clay);
    // The approach is 14 by 10, with a 7 m ramp on the outside and a
    // narrower bridge on the inside. Keep their edges free of trim.
    const [x, , z] = at(0, 0, 15.5);
    const frame = g.frame(x, 0, z, angle);
    for (const [y, h, c] of [
      [0.27, 0.52, clay],
      [0.616, 0.138, ink],
      [4.28, 0.431, BLUE],
      [4.565, 0.139, GOLD],
      [4.791, 0.263, IVORY],
    ] as const)
      frame(0, y, 0, 14.12, h, 10.12, c);
    for (const side of sides(x, 0, z, 14, 10, angle)) {
      const flat = g.frame(...side.at(0, 0, 0), side.angle);
      for (const sign of [-1, 1]) {
        const u = (side.len * 0.5 - 0.512) * sign;
        flat(u, 2.337, 0.039, 0.807, 3.31, 0.11, BRICK);
        flat(u, 2.291, 0.109, 0.559, 2.577, 0.05, plum);
        for (const y of [0.873, 3.843]) flat(u, y, 0.098, 1.012, 0.224, 0.141, IVORY);
        for (let i = 0; i < 3; i++) {
          const v = 1.398 + i * 0.87,
            d = 0.15;
          g.face(
            [side.at(u - 0.216, v, d), side.at(u, v - 0.302, d), side.at(u + 0.216, v, d), side.at(u, v + 0.302, d)],
            GOLD
          );
        }
      }
      if (side.len === 10) {
        g.plane(...side.at(0, 2.331, 0.066), 5.973, 2.453, side.angle, IVORY);
        g.plane(...side.at(0, 2.331, 0.076), 5.733, 2.226, side.angle, BLUE, 0.54);
        gfx.wall('sun', '', ...side.at(0, 2.329, 0.1), side.angle, 1.879, 1.879, IVORY);
        for (const s of [-1, 1])
          for (let i = 0; i < 5; i++) flat(s * (1.224 + 0.312 * i), 2.332, 0.115, 0.104, 1.408 - 0.221 * i, 0.03, GOLD);
      }
    }
    for (const s of [-1, 1]) {
      frame(s * 6.663, 5.02, 0, 0.4, 0.023, 9.92, BRICK);
      frame(s * 6.292, 5.018, 0, 0.147, 0.024, 9.92, IVORY);
      for (const t of [-1, 1]) frame(s * 5.15, 5.021, t * 4.709, 2.812, 0.022, 0.359, BRICK);
    }
    for (const [r, w, c] of [
      [2.031, 0.163, BRICK],
      [2.25, 0.566, IVORY],
      [2.85, 0.098, BLUE],
    ] as const)
      g.ring(x, 5.019, z, r, w, c, 0, TAU, 32);
    for (let j = 0; j < 16; j++) {
      const a = (TAU * j) / 16;
      g.ring(x, 5.032, z, 2.302, 0.479, j % 4 ? BRICK : BLUE, a - 0.074, a + 0.074, 2);
    }
    gfx.floor('sun', '', x, 5.024, z, angle, 3.629, 3.629, clay);
  }
}

/** Two related desert monuments. The smaller disc is marked in hours, the
 * large one with four radial lines continuing up the central stairs. */
function sanctuary(kit: SceneKit, compact: boolean) {
  const { detail: g, gfx } = kit;
  const h = compact ? 10 : 12,
    base = compact ? 9 : 12,
    w = compact ? 3 : 5;
  for (const [dy, height, len, c] of [
    [0.128, 0.247, w + 0.348, BRICK],
    [0.51, 0.49, w + 0.268, GOLD],
    [1.04, 0.42, w + 0.13, BLUE],
    [h - 1.11, 0.26, w + 0.167, BLUE],
    [h - 0.53, 0.7, w + 0.257, BRICK],
    [h - 0.068, 0.142, w + 0.356, GOLD],
  ] as const) {
    g.box(0, base + dy, 0, len, height, len, c);
  }
  if (compact) solarCourt(kit);
  else
    for (const { angle, at } of sides(0, base, 0, w, w)) {
      const frame = g.frame(...at(0, 0, 0), angle);
      const panel = w * 0.678;
      frame(0, h * 0.5, 0.014, panel, h - 2.36, 0.127, BLUE);
      for (const s of [-1, 1]) {
        frame(s * panel * 0.48, h * 0.5, 0.085, 0.084, h - 2.612, 0.049, GOLD);
        frame(s * w * 0.447, h * 0.5, 0.028, 0.137, h - 2.56, 0.082, BRICK);
      }
      const size = w * 0.55;
      gfx.wall('sun', '', ...at(0, h * 0.636, 0.09), angle, size, size, '#ffd267');
      for (let i = 0; i < 3; i++) {
        const v = h * 0.226 + 0.84 * i;
        g.face(
          [at(-0.327, v, 0.092), at(0, v - 0.33, 0.092), at(0.327, v, 0.092), at(0, v + 0.33, 0.092)],
          i % 2 === 0 ? GOLD : IVORY
        );
      }
    }
  const tiers = compact
    ? [
        [16, 4.5, 0.5],
        [9, 5, 2],
        [6, 7, 2],
      ]
    : [
        [40, 0, 4],
        [28, 4, 4],
        [16, 8, 4],
      ];
  for (const [len, y, H] of tiers) {
    if (H < 1) {
      g.box(0, y + 0.34, 0, len + 0.19, 0.187, len + 0.19, BLUE);
      g.box(0, y + 0.141, 0, len + 0.082, 0.171, len + 0.082, BRICK);
      continue;
    }
    g.box(0, y + 0.164, 0, len + 0.135, 0.302, len + 0.135, BRICK);
    g.box(0, y + H - 0.19, 0, len + 0.152, 0.241, len + 0.152, IVORY);
    g.box(0, y + H - 0.51, 0, len + 0.073, 0.358, len + 0.073, BLUE);
    for (const { angle, at } of sides(0, y, 0, len, len)) {
      const n = Math.floor(len / 0.93);
      for (let j = 0; j < n; j++) {
        const u = ((j + 0.5) / n - 0.5) * len,
          v = H - 0.51;
        g.face([at(u - 0.18, v, 0.043), at(u, v - 0.175, 0.043), at(u + 0.18, v, 0.043), at(u, v + 0.182, 0.043)], GOLD);
      }
      if (H > 2)
        for (const s of [-1, 1]) {
          const count = Math.floor((len / 2 - 3) / 4);
          for (let i = 0; i < count; i++) {
            const u = s * (len / 2 - 2.3 - i * 4);
            g.box(...at(u, 1.821, 0.026), 1.978, 2.935, 0.075, BRICK, angle);
            g.plane(...at(u, 1.827, 0.093), 1.739, 2.648, angle, BLUE, 0.54);
            gfx.wall('sun', '', ...at(u, 2, 0.119), angle, 1.487, 1.487, IVORY);
          }
        }
    }
  }
  const level = compact ? 5.03 : 12.03,
    radius = compact ? 6.58 : 6.14;
  for (const [r, width, c] of [
    [radius, 0.198, BLUE],
    [radius - 0.377, 0.114, BRICK],
    [radius + 0.43, 0.112, BRICK],
  ] as const)
    g.ring(0, level, 0, r, width, c);
  for (let i = 0; i < 24; i++) {
    const a = (TAU * i) / 24;
    g.ring(0, level, 0, radius - 0.312, 0.211, i % 2 ? BRICK : IVORY, a - 0.085, a + 0.085, 3);
  }
  if (compact) {
    for (const s of [-1, 1])
      for (const t of [-1, 1]) {
        const x = 14 * s,
          z = 14 * t;
        for (const [v, col] of [
          [0.247, BRICK],
          [2.641, BLUE],
          [7.5, BRICK],
          [8.2, BLUE],
        ] as const)
          g.box(x, v, z, 4.124, 0.373, 4.124, col);
        for (const { at, angle } of sides(x, 0, z, 4, 4)) {
          g.plane(...at(0, 5.067, 0.035), 2.33, 4.36, angle, BRICK, 0.44);
          gfx.wall('sun', '', ...at(0, 5.34, 0.067), angle, 2.08, 2.08, IVORY);
          g.plane(...at(0, 1.439, 0.035), 0.703, 1.938, angle, BLUE, 0.61);
        }
      }
    // A shadowed gold frieze ties the open passages together.
    for (const { at, angle } of sides(0, 0, 0, 12, 12)) {
      for (const s of [-1, 1]) g.box(...at(6 * s, 2.628, 0), 3.103, 0.196, 3.103, BLUE, angle);
      gfx.wall('word', 'SUNDIAL', ...at(0, 5.813, -1.47), angle, 4.315, 0.827, IVORY);
    }
  } else {
    g.ring(0, 24.626, 0, 2.79, 0.139, BLUE);
    for (const s of [-1, 1]) {
      for (const x of [-6, 6]) {
        const z = 82 * s;
        g.box(x, 0.381, z, 3.106, 0.738, 3.106, BRICK);
        g.box(x, 8.52, z, 3.144, 0.81, 3.144, BLUE);
        for (const t of [-1, 1]) {
          g.plane(x, 4.48, z + t * 1.526, 1.68, 6.42, t > 0 ? 0 : Math.PI, BRICK, 0.51);
          gfx.wall('sun', '', x, 5.64, z + t * 1.56, t > 0 ? 0 : Math.PI, 1.52, 1.52, IVORY);
        }
      }
      g.box(0, 10.22, 82 * s, 15.102, 0.421, 3.19, BLUE);
      for (let i = -37; i <= 37; i++) {
        g.box(i * 1.33, 0.025, 48 * s, 0.226, 0.018, 2.362, wood);
        g.box(48 * s, 0.028, i * 1.33, 2.362, 0.019, 0.225, wood);
      }
    }
    for (const b of kit.map.brushes) {
      if (b.mat !== 'panel_dark' || b.s[0] !== 5) continue;
      const [x, , z] = b.p;
      for (let i = -2; i <= 2; i++)
        for (let j = -4; j <= 4; j++) {
          g.box(x + i * 0.975, 1.664, z + j * 0.977, 0.914, 0.013, 0.936, i % 2 ? '#264988' : '#2e5e8e');
          g.box(x + i * 0.975, 1.674, z + j * 0.977, 0.029, 0.008, 0.926, '#adaecd');
        }
    }
    const rand = randomStream(2993);
    for (const s of [-1, 1])
      for (let i = 0; i < 18; i++) {
        const z = rand() * 22 - 11;
        tuft(g, rand, -76 + s * (7.81 + rand() * 0.48), 0.089, z, 0.41 + rand() * 0.59, '#31795a', '#c7cd4b');
      }
    gfx.wall('word', 'SPIRE', 0, 9.52, -83.555, Math.PI, 6.283, 0.827, BLUE);
    gfx.wall('word', 'SPIRE', 0, 9.52, 83.555, 0, 6.283, 0.827, BLUE);
  }
}

const wood = '#73392c';

/** Cedar keep, working log yard and the river's three bridges. */
function keep(kit: SceneKit) {
  highlands(kit);
  const { detail: g, gfx, map, solid } = kit;
  const rand = randomStream(362);
  for (const { angle, at } of sides(0, 6, 0, 10, 10)) {
    const local = g.frame(...at(0, 0, 0), angle);
    local(0, 8.094, 0.137, 9.92, 1.86, 0.19, BLUE);
    gfx.wall('word', 'KEEP', ...at(0, 8.095, 0.252), angle, 5.56, 1.398, MILK);
    local(0, 9.365, 0.164, 10.264, 0.238, 0.221, wood);
    local(0, 0.398, 0.081, 9.92, 0.76, 0.17, wood);
    for (const s of [-1, 1]) {
      local(s * 4.534, 5, 0.099, 0.46, 10, 0.26, wood);
      local(s * 3.455, 5, 0.179, 1.137, 6.831, 0.151, BRICK);
      gfx.wall('emblem', '', ...at(s * 3.455, 7.37, 0.274), angle, 0.878, 0.878, IVORY);
      local(s * 3.455, 1.954, 0.249, 1.14, 0.185, 0.084, GOLD);
    }
    // Decorative battlements sit on the existing parapet face, below its top.
    for (let j = 0; j < 7; j++) {
      local((j - 3) * 1.48, 10.517, 0.048, 0.946, 0.836, 0.135, '#566078');
    }
  }
  for (const s of [-1, 1])
    for (const t of [-1, 1]) {
      const x = 14 * s,
        z = 14 * t;
      for (const [v, col] of [
        [6.389, wood],
        [10.02, wood],
        [12.52, GOLD],
        [13.93, wood],
      ] as const)
        g.box(x, v, z, 5.16, 0.172, 5.16, col);
      for (const { at, angle } of sides(x, 6, z, 5, 5)) {
        g.plane(...at(0, 5.339, 0.023), 3.915, 1.916, angle, wood);
        for (const u of [-1.22, 0, 1.22]) g.plane(...at(u, 5.354, 0.044), 0.798, 1.516, angle, INDIGO, 0.48);
        g.plane(...at(0, 2.09, 0.032), 1.412, 3.46, angle, BRICK);
        gfx.wall('emblem', '', ...at(0, 2.91, 0.068), angle, 1.09, 1.163, MILK);
        for (let i = -1; i < 2; i++) g.box(...at(i * 1.53, 7.412, 0.067), 0.952, 0.811, 0.14, wood, angle);
      }
    }
  for (const { at, angle } of sides(0, 6, 0, 28.8, 28.8)) {
    g.box(...at(0, 3.811, 0.018), 22.983, 0.27, 0.112, wood, angle);
    for (const u of [-10.26, -6.27, -2.43, 2.43, 6.27, 10.26]) {
      g.box(...at(u, 1.831, 0.019), 0.317, 3.668, 0.128, wood, angle);
      g.box(...at(u, 3.403, 0.014), 0.61, 0.564, 0.153, GOLD, angle);
    }
  }
  for (const b of map.brushes) {
    if (b.mat !== 'wood' || !b.s.includes(9) || b.s[1] !== 1.1) continue;
    const [x, y, z] = b.p,
      n = Math.round(Math.min(b.s[0], b.s[2]) / 1.1),
      a = b.s[0] === 9 ? 0 : HALF;
    for (let i = 0; i < n; i++) {
      const pt = (u: number) => offset(x, y, z, a, u, 0.55, (i - 0.5 * (n - 1)) * 1.1);
      solid.rod(pt(-4.5), pt(4.5), 0.558, rand() > 0.5 ? '#944f31' : '#793a26', 0.557, 10, true);
      for (const s of [-1, 1]) {
        g.rod(pt(s * 4.503), pt(s * 4.53), 0.491, '#d59458', 0.494, 10, true);
        g.rod(pt(s * 4.532), pt(s * 4.546), 0.234, '#9b5130', 0.237, 8, true);
        g.rod(pt(s * 4.551), pt(s * 4.56), 0.193, '#e1aa6c', 0.194, 8, true);
      }
    }
  }
  for (const z of [-60, 0, 60]) {
    for (const s of [-1, 1]) {
      g.box(66, 2.227, z + s * 2.46, 15.971, 0.362, 0.172, wood);
      g.box(66, 2.521, z + s * 2.322, 15.92, 0.029, 0.171, IVORY);
      for (let j = -3; j <= 3; j++) g.box(66 + j * 2.24, 2.534, z + s * 2.33, 0.119, 0.018, 0.221, INK);
    }
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 80; i++) {
      const z = rand() * 190 - 95;
      if (Math.abs(z) < 3 || Math.abs(Math.abs(z) - 60) < 3) continue;
      tuft(g, rand, 66 + s * 5.87, 0.043, z, 0.47 + rand() * 0.32, '#2d6a53', '#92ba39', 6);
      if (i % 2 === 0) tuft(g, rand, 66 + s * 6.324, 2.508, z, 0.36, '#1d6c48', '#9bbe3b', 4);
    }
    for (const x of [52, 80]) {
      const z = s * 11.01;
      for (let i = -5; i <= 5; i++) g.box(x, 2.525, z * 5 + i * 1.14, 6.1, 0.023, 0.839, wood);
    }
  }
}

function junction({ detail: g, lit, gfx }: SceneKit) {
  for (const s of [-1, 1]) {
    for (const t of [-1, 1])
      for (const x of [10, 32]) {
        g.box(x * s, 0.49, t * 3, 2.21, 0.974, 2.21, INDIGO);
        g.box(x * s, 7.019, t * 3, 2.392, 0.706, 2.393, BRICK);
        g.box(x * s, 2.26, t * 3, 2.126, 0.336, 2.121, GOLD);
        gfx.wall(
          'poster',
          s > 0 ? 'TRANSIT' : 'RIDGE',
          x * s,
          4.643,
          t * 4.03,
          t > 0 ? 0 : Math.PI,
          1.62,
          2.132,
          s > 0 ? AQUA : CORAL
        );
      }
    const z = 5.061 * s,
      a = s > 0 ? 0 : Math.PI;
    g.box(0, 7.732, z, 73.988, 0.476, 0.227, INDIGO);
    g.box(0, 7.621, z + 0.118 * s, 73.847, 0.094, 0.084, GOLD);
    for (let i = -7; i <= 7; i++) {
      if (!i) continue;
      const x = i * 4.781;
      g.box(x, 7.723, z + 0.168 * s, 3.765, 0.224, 0.069, BRICK);
    }
    for (const x of [-21, 21]) {
      g.box(x, 7.61, z + s * 0.181, 11.86, 0.656, 0.077, INDIGO);
      gfx.wall('word', 'JUNCTION', x, 7.613, z + s * 0.248, a, 7.43, 0.57, MILK);
    }
    // The railway has two flush longitudinal strips on the top deck.
    for (let i = -29; i <= 29; i++) {
      const x = i * 1.24;
      g.box(x, 8.024, s * 0.973, 0.239, 0.022, 1.942, wood);
    }
    // Ticket hall, overhanging cornice and enamel station clock. The
    // roof is a landing, so the trim stops at the top of the brickwork.
    const station = 14 * s;
    for (const [h, height, w, d, col] of [
      [0.364, 0.713, 12.213, 6.246, INDIGO],
      [7.73, 0.468, 12.282, 6.342, INDIGO],
      [7.471, 0.139, 12.365, 6.366, GOLD],
      [6.91, 0.197, 12.263, 6.247, wood],
    ] as const) {
      g.box(0, h, station, w, height, d, col);
    }
    for (const q of [-1, 1]) {
      const x = 6.126 * q,
        theta = q * HALF;
      const front = g.frame(x, 0, station, theta);
      g.plane(x, 4.044, station, 4.525, 4.817, theta, INDIGO, 0.58);
      for (const side of [-1, 1]) {
        front(side * 2.366, 4, 0.034, 0.213, 6.812, 0.17, wood);
        front(side * 2.376, 6.375, 0.054, 0.369, 0.676, 0.203, GOLD);
        front(side * 2.376, 1.011, 0.096, 0.376, 1.114, 0.213, INDIGO);
        front(side * 1.516, 4.972, 0.014, 0.61, 1.79, 0.05, '#456c82');
        front(side * 1.533, 4.938, 0.051, 0.741, 0.111, 0.089, INK);
        front(side * 1.513, 4.964, 0.066, 0.094, 1.94, 0.081, INK);
      }
      for (const v of [1.672, 3.396, 6.372]) front(0, v, 0.079, 4.712, 0.139, 0.199, IVORY);
      front(0, 6.537, 0.092, 5.231, 0.179, 0.257, INDIGO);
      front(0, 2.231, 0.036, 2.881, 0.116, 0.066, BRICK);
      gfx.wall('dial', '', x + 0.072 * q, 5.014, station, theta, 2.309, 2.31, GOLD);
      gfx.wall('word', 'STATION', x + 0.079 * q, 2.786, station, theta, 4.027, 0.861, IVORY);
      for (const u of [3.986, 5.113]) {
        g.box(u * q, 4.016, station + 2.993 * s, 0.81, 4.19, 0.137, INDIGO);
        g.box(u * q, 4.061, station + 3.066 * s, 0.559, 3.874, 0.048, '#477287');
      }
    }
    const n = -s,
      outer = g.frame(0, 0, station + 3 * n, n > 0 ? 0 : Math.PI);
    for (let i = -2; i <= 2; i++) {
      outer(i * 2.19, 3.911, 0.083, 1.899, 5.377, 0.166, wood);
      outer(i * 2.19, 4.122, 0.179, 1.611, 4.619, 0.041, '#396281');
      outer(i * 2.19, 4.162, 0.223, 0.118, 4.698, 0.049, INK);
      for (const y of [2.008, 3.313, 4.652, 6.213]) outer(i * 2.19, y, 0.227, 1.73, 0.114, 0.065, INK);
    }
    // A contrasting welcome strip at the top of each stair.
    g.box(0, 8.026, station + 1.768 * s, 5.849, 0.03, 0.139, GOLD);
    gfx.floor('stripe', '', 0, 8.053, station + 2.379 * s, 0, 5.74, 0.511, IVORY);
    gfx.floor('route', s > 0 ? '01 SOUTH' : '02 NORTH', 0, 8.059, station, s > 0 ? 0 : Math.PI, 4.93, 1.351, MILK);
    const tilt = s > 0 ? 0 : Math.PI;
    for (const t of [0.22, 0.255, 0.68, 0.715]) {
      const row = (x: number, b: number): Point => [x, 8 * b + 0.042, s * (31 - 14 * b)];
      for (const r of [-1, 1])
        g.face([row(2.536 * r, t), row(2.139 * r, t), row(2.139 * r, t + 0.024), row(2.536 * r, t + 0.024)], GOLD);
    }
    for (const k of [0.31, 0.735]) {
      gfx.floor('ascent', '', 0, 8 * k + 0.046, s * (31 - 14 * k), tilt, 1.754, 1.702, INDIGO, (1.702 * 8) / 14);
    }
    // Flush sleepers and steel railheads make both grade-level sidings
    // read as rail tracks. The open space below the viaduct stays clear.
    const lane = 7 * s;
    for (let i = -32; i <= 32; i++) g.box(i * 1.373, 0.042, lane, 0.242, 0.02, 2.38, '#955539');
    for (const r of [-1, 1]) {
      g.box(0, 0.061, lane + r * 0.891, 89.87, 0.022, 0.132, INK);
      lit.box(0, 0.076, lane + r * 0.891, 89.92, 0.012, 0.082, '#c9b8a4');
      g.box(44.598 * r, 0.058, lane, 0.379, 0.016, 2.844, GOLD);
    }
  }
}

// A set of slit panels on the existing observatory drum. The sky projection
// over it is open wire, so the top of the deck stays visible and landable.
function observatory({ detail: g, lit, gfx }: SceneKit) {
  const x = -58,
    z = 57;
  for (const { at, angle } of sides(x, 10.25, z, 7, 7)) {
    for (let i = -2; i <= 2; i++) {
      g.plane(...at(i * 1.286, 1.411, 0.033), 1.209, 2.597, angle, '#c7e3ed', 0.51);
      g.plane(...at(i * 1.286, 1.29, 0.061), 0.965, 1.312, angle, INDIGO, 0.46);
    }
    g.box(...at(0, 3.456, 2.026), 11.205, 0.784, 0.129, INDIGO, angle);
    gfx.wall('word', 'OBSERVATORY', ...at(0, 3.47, 2.126), angle, 6.21, 0.68, MILK);
  }
  g.ring(x, 14.269, z, 4.291, 0.781, INDIGO);
  lit.ring(x, 14.278, z, 4.593, 0.089, AQUA);
  for (let i = 0; i < 5; i++) {
    const a = (TAU * i) / 10;
    const pos = (u: number): Point => [
      x + 4.572 * Math.cos(u) * Math.cos(a),
      14.27 + 4.572 * Math.sin(u),
      z + 4.572 * Math.cos(u) * Math.sin(a),
    ];
    for (let j = 0; j < 20; j++) {
      const col = i === 0 ? '#99ffff' : '#55b6da';
      lit.rod(pos((j * Math.PI) / 20), pos(((j + 1) * Math.PI) / 20), i === 0 ? 0.115 : 0.04, col, undefined, 4);
    }
  }
  for (const v of [0.25, 0.52, 0.78]) {
    lit.ring(x, 14.27 + v * 4.572, z, Math.sqrt(1 - v * v) * 4.572, 0.083, AQUA);
  }
}

function caldera(kit: SceneKit) {
  const { detail: g, lit, gfx, low } = kit;
  observatory(kit);
  // Double-faced dial, orange enamel and contrasting snow caps.
  for (const { at, angle } of sides(0, 6, 0, 5, 5)) {
    const local = g.frame(...at(0, 0, 0), angle);
    local(0, 4, 0.037, 4.66, 4.799, 0.078, BLUE);
    gfx.wall('dial', '', ...at(0, 4, 0.104), angle, 4.371, 4.371, GOLD);
    local(0, 1.079, 0.054, 5.08, 0.726, 0.216, INDIGO);
    gfx.wall('word', 'CALDERA', ...at(0, 1.09, 0.178), angle, 3.764, 0.552, MILK);
    for (const s of [-1, 1]) {
      local(s * 2.39, 3.5, 0.061, 0.195, 6.99, 0.186, CORAL);
      local(s * 2.39, 1.766, 0.164, 0.241, 0.285, 0.155, IVORY);
    }
    local(0, 7.011, 1.524, 8.094, 0.139, 0.123, INDIGO);
    local(0, 7.859, 1.546, 8.217, 0.265, 0.182, '#d7f0ff');
    lit.plane(...at(0, 7.352, 1.531), 6.144, 0.075, angle, tint('#ffc45b', 2.03));
    local(0, 20.939, -1.96, 1.43, 0.167, 0.416, INDIGO);
    for (let i = 0; i < 5; i++) {
      local(0, 9.693 + i * 2.33, -1.956, 1.142, 0.725, 0.173, CORAL);
      if (!low) local(0, 9.921 + i * 2.33, -1.917, 1.214, 0.172, 0.169, IVORY);
    }
  }
  // The pylons and suspended ski platforms keep the run to the clock open.
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      const x = 7 * s,
        z = 7 * t;
      for (const [v, height, col] of [
        [0.73, 1.46, INDIGO],
        [1.804, 0.29, IVORY],
        [5.16, 0.518, INDIGO],
        [8.014, 0.615, IVORY],
        [9.801, 0.381, INDIGO],
      ] as const) {
        g.box(x, v, z, 2.118, height, 2.118, col);
      }
      gfx.wall('number', '0' + (1 + (s > 0 ? 1 : 0) + (t > 0 ? 2 : 0)), x + s * 1.05, 3.452, z, s * HALF, 1.671, 1.892, IVORY);
    }
    for (const [x, z, w, d] of [
      [s * 20, 0, 9, 13],
      [0, s * 19, 13, 7],
    ]) {
      const theta = x ? s * HALF : s > 0 ? 0 : Math.PI;
      for (const { at, angle, len } of sides(x, 0, z, w, d)) {
        const frame = g.frame(...at(0, 0, 0), angle);
        frame(0, 0.347, 0.072, len + 0.148, 0.671, 0.151, INDIGO);
        frame(0, 5.789, 0.087, len + 0.172, 0.401, 0.174, CORAL);
        frame(0, 3.681, 0.029, len - 0.622, 2.042, 0.118, '#296780');
        frame(0, 2.649, 0.075, len - 0.641, 0.169, 0.227, '#b8e4ed');
        const n = Math.floor(len / 1.697);
        for (let i = 0; i <= n; i++) frame((i / n - 0.5) * (len - 0.753), 3.657, 0.114, 0.133, 2.13, 0.168, INK);
      }
      if (!x) {
        g.box(x, 1.444, z + s * 3.613, 3.015, 2.879, 0.287, INK);
        for (const t of [-1, 1]) g.box(x + 0.695 * t, 1.345, z + s * 3.782, 1.296, 2.686, 0.093, CORAL);
        g.box(x, 4.564, z + s * 3.769, 7.453, 1.334, 0.211, INDIGO);
        gfx.wall('title', s > 0 ? 'SOUTH' : 'NORTH', x, 4.559, z + s * 3.918, theta, 7.019, 1.196, MILK);
      }
    }
    for (let j = 0; j < 8; j++) {
      const n = (j * 7 + 32) * s;
      for (const t of [-1, 1]) {
        g.box(t * 4.091, 0.056, n, 0.186, 0.018, 5.094, GOLD);
        g.box(n, 0.059, t * 3.788, 5.488, 0.018, 0.213, GOLD);
      }
    }
  }
  gondolas(kit);
}

function river({ detail: g, map, low }: SceneKit) {
  const rand = randomStream(918);
  for (const b of map.brushes) {
    if (b.mat !== 'lagoon') continue;
    const [x, y, z] = b.p,
      [w, h, d] = b.s;
    const n = Math.ceil((w * d) / (low ? 9 : 5));
    for (let j = 0; j < n; j++) {
      const s = j % 2 ? 1 : -1;
      const X = x + s * (w / 2 - 0.286) * (1 - rand() ** 2),
        Z = z + (rand() - 0.5) * (d - 1.6);
      const Y = y + h + 0.028 + rand() * 0.01;
      const len = 0.21 + rand() * 0.695,
        thick = 0.032 + rand() * 0.134;
      g.face(
        [
          [X - 0.14, Y, Z - thick],
          [X + len * 0.34, Y, Z],
          [X + 0.147, Y, Z + thick],
          [X - len * 0.41, Y, Z],
        ],
        rand() > 0.42 ? '#89dfd7' : '#4cb7c0'
      );
    }
    for (const s of [-1, 1]) {
      for (let j = 0; j < d - 0.98; j += 0.93) {
        const X = x + s * (w / 2 - 0.227),
          Z = z + j - d / 2,
          Y = y + h + 0.027;
        g.face(
          [
            [X, Y, Z],
            [X + s * 0.212, Y, Z],
            [X + s * 0.212, Y, Z + 0.96],
            [X + 0.25 * (rand() - 0.5), Y, Z + 0.951],
          ],
          '#68d7bf'
        );
      }
    }
  }
}

export function monuments(kit: SceneKit) {
  switch (kit.map.id) {
    case 'caldera':
      caldera(kit);
      break;
    case 'sunscar':
      sanctuary(kit, false);
      river(kit);
      break;
    case 'sundial':
      sanctuary(kit, true);
      break;
    case 'timberfall':
      keep(kit);
      river(kit);
      break;
    case 'junction':
      junction(kit);
      break;
  }
}
