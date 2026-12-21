import type { SceneKit } from './kit';
import { Batch, mix, offset, Point, sides, tint } from './batch';
import { randomStream, TAU } from './direction';
import { cypress, flowers } from './leaves';

const CREAM = '#ffe1a3',
  COPPER = '#ad4a2d',
  BRASS = '#f3a133',
  TILE = '#147782',
  GREEN = '#194c58',
  BLUE = '#246289';
const stone = ['#fbc783', '#ffdb95', '#f6af65'];
const pi = Math.PI;

/** A course of individually cut stones with a deep, shaded intrados. Works
 * both as a raised moulding and as a genuine open arcade in the village. */
function arch(
  g: Batch,
  x: number,
  y: number,
  z: number,
  yaw: number,
  rx: number,
  ry: number,
  width: number,
  depth: number,
  n = 13,
  palette = stone
) {
  function pt(t: number, r: number, s: number): Point {
    const a = (pi * t) / n;
    return offset(x, y, z, yaw, Math.cos(a) * (rx + r), Math.sin(a) * (ry + r), s);
  }
  for (let i = 0; i < n; i++) {
    const a = i + 0.012,
      b = i + 0.988;
    const key = i === (n - 1) / 2;
    const t = width * (key ? 1.32 : 1),
      d = key ? 0.056 : 0;
    const light = key ? palette[palette.length - 1] : palette[i % 2];
    g.face([pt(a, 0, d), pt(a, t, d), pt(b, t, d), pt(b, 0, d)], light);
    if (depth > 0) {
      g.face([pt(a, 0, d), pt(b, 0, d), pt(b, 0, -depth), pt(a, 0, -depth)], tint(palette[0], 0.57));
      g.face([pt(a, t, d), pt(b, t, d), pt(b, t, -depth), pt(a, t, -depth)], palette[0]);
    }
  }
}

/** Tall inset niche with a shadow, a sill and double shutters. */
function niche(
  g: Batch,
  x: number,
  y: number,
  z: number,
  yaw: number,
  w: number,
  h: number,
  ink: string = GREEN,
  small = false
) {
  const local = g.frame(x, y, z, yaw),
    rx = w * 0.5,
    ry = Math.min(w * 0.59, h * 0.6),
    floor = h - ry;
  const p = (u: number, v: number, t: number) => offset(x, y, z, yaw, u, v, t);
  const pts = Array.from({ length: 10 }, (_, i) => p(Math.cos((pi * i) / 9) * rx, floor + ry * Math.sin((pi * i) / 9), 0.012));
  g.face(pts, '#342843');
  g.plane(...p(0, floor / 2, 0.017), w, floor, yaw, '#382741');
  for (const s of [-1, 1]) {
    g.plane(...p(s * w * 0.235, floor * 0.46, 0.029), w * 0.427, floor * 0.91, yaw, ink, 0.5);
    if (!small) {
      local(s * (rx + 0.058), floor * 0.5, 0.035, 0.126, floor, 0.075, CREAM);
      for (const v of [0.15, 0.74]) local(s * w * 0.235, floor * v, 0.048, w * 0.405, 0.066, 0.054, GREEN);
      local(s * 0.086, floor * 0.54, 0.066, 0.051, 0.096, 0.043, BRASS);
    }
  }
  if (!small) arch(g, ...p(0, floor, 0.081), yaw, rx, ry, 0.156, 0.06, 9);
  local(0, 0.01, 0.05, w + 0.36, 0.099, 0.18, CREAM);
}

function dome(g: Batch, x: number, y: number, z: number, r: number, col: string, low: boolean) {
  const n = low ? 10 : 16,
    ring = (t: number, a: number): Point => [
      x + r * Math.sin(a) * Math.cos(t),
      y + r * Math.sin(t) * 1.12,
      z + r * Math.cos(a) * Math.cos(t),
    ];
  g.drum(x, y - 0.27, z, r * 1.14, 0.28, CREAM, r * 1.14, n);
  const bands = low ? 3 : 6;
  for (let i = 0; i < n; i++) {
    const a = (i * TAU) / n,
      b = ((i + 1) * TAU) / n;
    for (let j = 0; j < bands; j++) {
      const lo = (j * pi) / 2 / bands,
        hi = ((j + 1) * pi) / 2 / bands;
      const paint = tint(col, (i % 2 ? 0.87 : 1) * (0.68 + (0.65 * j) / bands));
      const p = ring(lo, a),
        q = ring(hi, a);
      if (j === bands - 1) g.face([p, ring(lo, b), q], paint);
      else g.face([p, ring(lo, b), ring(hi, b), q], paint);
      if (!low && i % 4 === 0) g.rod(p, q, r * 0.019, BRASS, r * 0.018, 4);
    }
  }
  g.drum(x, y + r * 1.04, z, r * 0.068, r * 0.44, BRASS, 0.021, 7);
  g.drum(x, y + r * 1.14, z, r * 0.16, r * 0.14, BRASS, 0.036, 7);
}

function sconce({ detail: g, lit }: SceneKit, x: number, y: number, z: number, a: number, k = 1) {
  const p = (v: number, t: number) => offset(x, y, z, a, 0, v * k, t * k);
  g.rod(p(0.33, 0), p(0.41, 0.19), 0.04 * k, GREEN, 0.038 * k, 5);
  g.drum(...p(0.17, 0.18), 0.17 * k, 0.19 * k, GREEN, 0.04 * k, 6);
  g.drum(...p(-0.245, 0.18), 0.047 * k, 0.133 * k, GREEN, 0.122 * k, 6);
  lit.drum(...p(-0.12, 0.18), 0.12 * k, 0.307 * k, tint('#ffd46c', 1.45), 0.143 * k, 6);
  for (const s of [-1, 1]) {
    const q = (v: number) => offset(x, y, z, a, s * 0.094 * k, v * k, 0.248 * k);
    g.rod(q(-0.142), q(0.192), 0.015 * k, COPPER, 0.016 * k, 4);
  }
}

/** Hill silhouettes, a staggered village of sunset-facing towers, then
 * slender cypresses framing the courtyard above the boundary. */
function village(kit: SceneKit, X: number, Z: number, sol: boolean) {
  const { detail: g, lit, distant: bg, low } = kit,
    rand = randomStream(sol ? 572 : 173);
  for (let row = 0; row < 3; row++) {
    const n = 67 - row * 4,
      r = 159 - row * 34;
    const ink = [sol ? '#8775a4' : '#a47893', '#b66e70', '#c16c57'][row];
    const peak: Point[] = [];
    for (let i = 0; i < n; i++) {
      const t = (i * TAU) / n;
      const h =
        r * (0.084 + 0.039 * Math.cos(t * 7 + row) + 0.096 * rand() + 0.083 * Math.sin(t * 5 + row * 0.36)) + (2 - row) * 4.3;
      peak.push([Math.sin(t) * r, h, Math.cos(t) * r]);
    }
    for (let i = 0; i < n; i++) {
      const a = peak[i],
        b = peak[(i + 1) % n];
      const p: Point = [a[0], -12, a[2]],
        q: Point = [b[0], -12, b[2]];
      bg.face([p, q, b, a], mix(ink, kit.map.theme.skyHorizon, 0.13 + rand() * 0.16), 1.4);
      bg.face([a, [a[0] * 0.78, -12, a[2] * 0.78], q], mix(ink, kit.map.theme.skyHorizon, 0.21), 1.29);
    }
  }
  g.box(0, -2, 0, 180, 1, 180, '#d57f5b');
  const paints = ['#de693b', '#fee6af', '#f6a05c', '#ffbd6f', '#cc573b', '#fff1cb'];
  for (const [side, { at, angle, len }] of sides(0, 0, 0, X * 2, Z * 2).entries()) {
    const n = side % 2 ? 5 : 6;
    for (let i = 0; i < n; i++) {
      const w = (len / n) * (0.6 + 0.5 * rand()),
        depth = 5 + rand() * 3,
        u = ((i + 0.5) / n - 0.5) * len;
      const out = 9 + rand() * 15 + (i % 2) * 6,
        pos = at(u, 0, out);
      const h = 7 + rand() * 9 + ((i + side) % 3 === 0 ? 6 : 0);
      const col = paints[(i + side * 2) % paints.length];
      const yaw = angle + pi;
      const frame = g.frame(...pos, yaw);
      frame(0, h / 2 - 1, 0, w, h + 2, depth, col);
      frame(0, h - 0.3, 0, w + 0.54, 0.52, depth + 0.57, CREAM);
      frame(0, h - 0.83, 0, w + 0.19, 0.135, depth + 0.17, COPPER);
      frame(0, h + 0.25, 0, w - 0.45, 0.55, depth - 0.45, col);
      const domeTop = (i + side) % 3 === 1;
      if (domeTop) {
        const [x, , z] = pos;
        dome(g, x, h + 0.68, z, Math.min(w, depth) * 0.43, side % 2 ? BLUE : TILE, low);
      } else {
        frame(-w * 0.1, h + 1.16, 0, w * 0.58, 1.51, depth * 0.64, col);
        frame(-w * 0.1, h + 1.96, 0, w * 0.65, 0.2, depth * 0.7, side % 2 ? CREAM : COPPER);
        for (const s of [-1, 1]) {
          frame(-w * 0.1 + s * w * 0.16, h + 1.14, depth * 0.325, 0.55, 1.27, 0.09, GREEN);
        }
      }
      for (const { at: pt, angle: a, len: L } of sides(...pos, w, depth, yaw)) {
        if (Math.abs(Math.cos(a - angle)) > 0.7 && Math.cos(a - angle) > 0.1) continue;
        if (low && Math.cos(a - angle) > -0.8) continue;
        const count = Math.floor(L / 1.76);
        for (let j = 0; j < count; j++) {
          const q = ((j + 0.5) / count - 0.5) * L;
          niche(g, ...pt(q, h - 3.82, 0.03), a, 0.87, 2.1, rand() < 0.25 ? BLUE : GREEN, true);
          if (h > 12 && !low) g.plane(...pt(q, h - 6.4, 0.052), 0.87, 1.82, a, '#52323f');
        }
        if (!low) g.box(...pt(0, h - 4, 0.14), L, 0.17, 0.36, CREAM, a);
      }
    }
    // A lower arcade leaves bands of visible sky between the domes.
    const facing = angle + pi;
    const base = sol ? 7 : side % 2 ? 6 : 4,
      nArch = Math.round(len / 6.6);
    const frame = g.frame(...at(0, 0, 4.7), facing);
    frame(0, base * 0.475, 0, len, base * 0.99, 1.2, COPPER);
    for (let j = 0; j < nArch; j++) {
      const u = ((j + 0.5) * len) / nArch - len / 2,
        r = len / (2 * nArch);
      const h = base + 2.6;
      for (const d of [r, -r]) {
        frame(u + d, h * 0.51, 0, 0.62, h * 1.02, 1.25, CREAM);
        frame(u + d, h - 0.062, 0, 1.12, 0.37, 1.62, '#e6965e');
      }
      arch(g, ...offset(...at(0, h, 4.7), facing, u, 0, 0.62), facing, r - 0.28, r * 0.92, 0.66, 1.24, 11, [
        '#f2b577',
        CREAM,
        COPPER,
      ]);
      if (j % 2 === 0) {
        const [x, , z] = at(-u + 0.8, 0, 2.17);
        cypress(g, rand, x, 0, z, base + 4.4 + rand() * 7, low);
      }
      if (j % 3 === 0) {
        lit.drum(...at(-u, base + 0.95, 4.7), 0.134, 0.2, '#ffd680', 0.134, 5);
      }
    }
  }
}

function perimeter(kit: SceneKit, X: number, Z: number, sol: boolean) {
  const { detail: g, gfx, low } = kit,
    rand = randomStream(387);
  for (const [i, { at, angle, len }] of sides(0, 0, 0, X * 2, Z * 2).entries()) {
    const yaw = angle + pi;
    const H = sol ? 7 : i % 2 ? 6 : 4,
      n = Math.round(len / 6);
    const frame = g.frame(...at(0, 0, 0), yaw);
    frame(0, 0.29, -0.046, len, 0.58, 0.21, COPPER);
    frame(0, 0.64, -0.036, len, 0.093, 0.21, CREAM);
    frame(0, H - 0.15, -0.075, len, 0.3, 0.44, TILE);
    frame(0, H - 0.42, -0.038, len, 0.16, 0.29, CREAM);
    for (let j = 0; j < n; j++) {
      const u = len * ((j + 0.5) / n - 0.5),
        w = len / n;
      for (const s of [-1, 1]) {
        if (j > 0 && s < 0) continue;
        frame(u + s * w * 0.5, H * 0.5, 0.014, 0.44, H, 0.13, '#d78950');
        frame(u + s * w * 0.5, H - 0.56, 0.031, 0.62, 0.56, 0.14, CREAM);
      }
      if (j % 3 === 0) {
        const h = Math.min(2.24, H - 0.99);
        for (const s of [-1, 1]) niche(g, ...at(-u + s * 0.94, H - 0.77 - h, -0.008), yaw, 1.04, h, j % 2 ? TILE : COPPER);
      } else if (j % 3 === 1) {
        const width = Math.min(2.9, H - 0.86);
        gfx.wall('sun', '', ...at(-u, H * 0.51, -0.053), yaw, width, width, i % 2 ? CREAM : '#c86436');
      } else {
        for (const s of [-1, 1]) {
          sconce(kit, ...at(-u + s * (w * 0.5 - 0.53), H * 0.55, -0.075), yaw, 1.2);
        }
      }
      if ((j + i) % 2 === 0) flowers(kit, rand, ...at(-u + 0.25, H - 0.03, -0.08), yaw, low ? 2.45 : 3.88, 1.87, i % 2 === 0);
    }
  }
}

function sunCourt(kit: SceneKit) {
  const { detail: g, gfx } = kit,
    rand = randomStream(151);
  g.box(0, 0.16, 0, 5.08, 0.32, 5.08, GREEN);
  g.box(0, 1.907, 0, 5.17, 0.169, 5.17, CREAM);
  g.box(0, 1.702, 0, 5.065, 0.104, 5.065, BRASS);
  for (const { angle, at } of sides(0, 0, 0, 5, 5)) {
    gfx.wall('sun', '', ...at(0, 0.98, 0.038), angle, 1.21, 1.21, '#ffd174');
    for (const s of [-1, 1])
      for (let i = 0; i < 3; i++) {
        const u = s * (1.12 + i * 0.45);
        g.face(
          [at(u - 0.21, 0.99, 0.028), at(u, 0.52, 0.028), at(u + 0.21, 0.99, 0.028), at(u, 1.46, 0.028)],
          i % 2 === 0 ? GREEN : CREAM
        );
      }
  }
  g.ring(0, 2.025, 0, 1.96, 0.14, CREAM);
  gfx.floor('sun', '', 0, 2.034, 0, 0, 3.54, 3.54, '#ffb83b');
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      const x = 7 * s,
        z = 6 * t;
      for (const v of [-1, 1]) {
        g.plane(x, 2.32, z + v * 1.516, 1.37, 2.92, v > 0 ? 0 : pi, '#ac3d29');
        g.plane(x, 2.32, z + v * 1.524, 1.19, 2.78, v > 0 ? 0 : pi, '#ce582d');
      }
      g.box(x, 0.192, z, 2.14, 0.36, 3.14, '#984733');
      g.box(x, 0.5, z, 2.16, 0.22, 3.16, CREAM);
      g.box(x, 4.35, z, 2.16, 0.32, 3.16, CREAM);
      g.box(x, 4.51, z, 2.26, 0.11, 3.26, BRASS);
      const a = (s * pi) / 2;
      for (const v of [-1, 1]) {
        const face = x + v * 1.135;
        const yaw = (v * pi) / 2;
        g.plane(face, 2.36, z, 1.34, 3.15, yaw, TILE);
        gfx.wall('sun', '', face + v * 0.046, 2.81, z, yaw, 1.13, 1.13, '#ffb941');
        sconce(kit, face, 1.76, z, yaw);
      }
      // High corner gatehouses, shaded vertical louvers and ceramic caps.
      const tx = s * 25,
        tz = t * 9;
      g.box(tx, 0.24, tz, 2.15, 0.42, 3.15, COPPER);
      g.box(tx, 3.53, tz, 2.12, 0.25, 3.12, CREAM);
      g.box(tx, 8.78, tz, 2.32, 0.42, 3.32, CREAM);
      g.box(tx, 9.52, tz, 1.95, 0.16, 2.96, BRASS);
      for (const v of [-1, 1]) {
        niche(g, tx, 4.65, tz + v * 1.505, v > 0 ? 0 : pi, 1, 2.95, TILE);
      }
      niche(g, tx - s * 1.01, 1.1, tz, -a, 1.34, 1.92);
      for (const v of [-1, 1]) g.box(tx - s * 1.127, 6.17, tz + v * 0.76, 0.072, 4.78, 0.11, CREAM);
      gfx.wall('sun', '', tx - s * 1.13, 9.93, tz, -a, 0.9, 0.9, CREAM);
      flowers(kit, rand, tx - s * 1.24, 9.48, tz, -a, 2.75, 1.76);
      // Roof courtyards, with masonry lining on their two usable faces.
      const px = 18 * s,
        pz = 17 * t;
      g.box(px, 0.29, pz, 12.084, 0.58, 12.084, '#d5864d');
      g.box(px, 2.77, pz, 12.12, 0.27, 12.12, TILE);
      for (const off of [-3.6, 0, 3.6]) {
        niche(g, px - s * 6.026, 0.68, pz + off, -a, 1.77, 1.73, off === 0 ? BLUE : COPPER);
      }
      for (const v of [-1, 1]) {
        sconce(kit, px + v * 3.86, 1.72, pz - 6.02 * t, t > 0 ? pi : 0, 1.57);
      }
      flowers(kit, rand, px - s * 6.12, 3, pz + 2 * t, -a, 3.35, 1.32, true);
      g.box(14 * s, 4.07, 14 * t, 3.065, 0.17, 1.05, CREAM);
      g.box(14 * s, 3.14, 14 * t, 3.056, 0.26, 1.051, COPPER);
    }
    // Shallow arch stones hug the actual stepped haunches. The centre
    // remains open up to the shared lintel at y=3.85.
    for (const f of [-1, 1]) {
      const yaw = (f * pi) / 2;
      arch(g, s * 7 + f * 1.054, 2.13, 0, yaw, 4.47, 1.69, 0.55, 0.073, 17, [CREAM, '#f1ae64', TILE]);
      for (const t of [-1, 1]) {
        g.box(s * 7 + f * 1.029, 1.21, t * 4.63, 0.081, 2.42, 0.3, CREAM);
        g.box(s * 7 + f * 1.038, 2.31, t * 4.64, 0.089, 0.29, 0.49, BRASS);
        flowers(kit, rand, s * 7 + f * 1.219, 4.98, 3.66 * t, yaw, 2.26, 0.98);
      }
    }
    g.box(15 * s, 0.22, 0, 3.1, 0.42, 5.1, COPPER);
    g.box(15 * s, 1.97, 0, 3.11, 0.21, 5.11, CREAM);
    for (const t of [-1, 1]) {
      const fx = 15 * s + 1.53 * t;
      gfx.wall('sun', '', fx, 1.18, 0, (t * pi) / 2, 1.37, 1.37, CREAM);
      for (const j of [-1, 1]) sconce(kit, fx, 1.15, j * 1.59, (t * pi) / 2);
    }
    // North and south parapets.
    g.box(0, 0.135, s * 19, 14.13, 0.27, 8.13, COPPER);
    g.box(0, 1.79, s * 19, 14.12, 0.23, 8.1, TILE);
    g.box(0, 3.07, s * 20, 6.08, 0.14, 2.08, CREAM);
    for (const f of [-1, 1]) {
      flowers(kit, rand, 7.05 * f, 1.94, s * 19, (f * pi) / 2, 3.6, 1.1);
      gfx.wall('sweep', '', 0, 2.55, s * 20 + f * 1.026, f < 0 ? pi : 0, 2.94, 0.76, CREAM);
    }
    // Bronze inlays point across the rooftops to the next arch.
    for (const t of [-1, 1]) {
      const px = 18 * s,
        pz = 17 * t;
      for (const f of [-1, 1]) g.box(px + f * 2.3, 3.015, pz - t * 0.58, 0.096, 0.018, 10.38, TILE);
      g.box(px, 3.011, pz + t * 4.64, 4.68, 0.016, 0.11, TILE);
      g.ring(px, 3.02, pz, 1.8, 0.12, COPPER, 0, TAU, 32);
      for (let j = 0; j < 8; j++) {
        const a = (j * pi) / 4;
        g.box(px + Math.sin(a) * 1.62, 3.018, pz + Math.cos(a) * 1.62, 0.178, 0.017, 0.178, COPPER, pi / 4 + a);
      }
    }
  }
}

function bellCourt(kit: SceneKit) {
  const { detail: g, gfx } = kit,
    rand = randomStream(998);
  for (const { angle, at } of sides(0, 0, 0, 6, 6)) {
    for (const u of [-1.6, 0, 1.6]) {
      niche(g, ...at(u, 1.02, 0.089), angle, 0.94, 2.23, u ? TILE : COPPER);
    }
    gfx.wall('sun', '', ...at(0, 4.56, 0.036), angle, 1.64, 1.64, COPPER);
    for (const s of [-1, 1]) sconce(kit, ...at(s * 1.89, 4.39, 0.024), angle);
    flowers(kit, rand, ...at(1.46, 6, 0.193), angle, 2.23, 1.18);
  }
  for (const { angle, at } of sides(0, 0, 0, 4, 4)) {
    arch(g, ...at(0, 8.23, 0.357), angle, 1.71, 0.89, 0.24, 0.254, 9, [CREAM, '#e7ae65', COPPER]);
    for (const s of [-1, 1]) {
      g.box(...at(s * 2, 8.21, 0), 0.74, 0.17, 0.74, BRASS, angle);
      g.box(...at(s * 2, 6.21, 0), 0.76, 0.22, 0.76, GREEN, angle);
    }
  }
  g.box(0, 9.25, 0, 6.17, 0.17, 6.17, COPPER);
  g.box(0, 9.416, 0, 6.06, 0.15, 6.06, CREAM);
  g.drum(0, 7.985, 0, 0.7, 0.21, '#985127', 0.562, 14);
  g.drum(0, 8.168, 0, 0.57, 0.607, '#ffab2d', 0.51, 14);
  g.drum(0, 8.774, 0, 0.509, 0.31, '#af5c26', 0.146, 14);
  g.drum(0, 7.83, 0, 0.088, 0.16, '#753836', 0.136, 7);
  gfx.floor('sun', '', 0, 9.53, 0, 0, 4.8, 4.8, CREAM);
  for (const s of [-1, 1]) {
    const yaw = s < 0 ? 0 : pi;
    for (const u of [14, 6, -2]) {
      arch(g, u * s, 2.4, s * 9.462, yaw, 1.998, 0.64, 0.34, 0.06, 11, [TILE, GREEN, CREAM]);
      for (const t of [-1, 1]) g.box(u * s + t * 2.159, 1.2, 9.46 * s, 0.316, 2.4, 0.11, TILE);
    }
    for (const u of [17, 10, 2, -5]) {
      sconce(kit, u * s, 1.92, 9.45 * s, yaw, 1.29);
      flowers(kit, rand, u * s, 4.35, 8.92 * s, yaw, 2.51, 1.14);
    }
    g.box(s * 26, 0.23, 0, 8.12, 0.45, 14.09, COPPER);
    g.box(s * 26, 1.857, 0, 8.12, 0.21, 14.09, TILE);
    g.box(s * 12, 0.18, -4 * s, 3.13, 0.36, 6.13, COPPER);
    g.box(s * 12, 2.83, -4 * s, 3.15, 0.29, 6.15, CREAM);
    for (const t of [-1, 1]) {
      const x = s * 12 + t * 1.518;
      for (const j of [-1, 1]) niche(g, x, 0.76, -4 * s + j * 1.49, (t * pi) / 2, 1.31, 1.62, TILE);
    }
    for (const v of [17, 9, 1, -5]) {
      g.box(v * s, 0.21, 14 * s, 1.17, 0.41, 1.17, COPPER);
      g.box(v * s, 3.82, 14 * s, 1.21, 0.34, 1.21, CREAM);
    }
  }
}

function mosaic({ detail: g }: SceneKit, sol: boolean) {
  const r = sol ? 4.6 : 3.72;
  for (const [a, w, col] of [
    [0, 0.09, GREEN],
    [0.11, 0.32, CREAM],
    [0.45, 0.086, COPPER],
    [0.64, 0.081, GREEN],
  ] as const) {
    g.ring(0, 0.018, 0, r + a, w, col, 0, TAU, 92);
  }
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * TAU;
    const pt = (u: number, v: number) => offset(0, 0.029, 0, a, u, 0, r + v);
    g.face([pt(-0.23, 0.27), pt(0, 0.09), pt(0.23, 0.27), pt(0, 0.46)], i % 2 ? TILE : COPPER);
    if (i % 4 === 0) g.face([pt(-0.16, 0.71), pt(0.16, 0.71), pt(0, 1.25)], COPPER);
  }
  for (const s of [-1, 1])
    for (const t of [-1, 1]) {
      const len = sol ? 12 : 10;
      g.box(s * (len / 2 + 5), 0.016, t * 2.37, len, 0.015, 0.15, TILE);
      g.box(s * (len / 2 + 5), 0.016, t * 2.57, len, 0.015, 0.067, COPPER);
      for (let i = 0; i < 6; i++) {
        const x = s * (6 + i * 1.6);
        g.box(x, 0.018, t * 2.98, 0.31, 0.013, 0.31, COPPER, pi / 4);
      }
    }
}

export function gardens(kit: SceneKit) {
  const sol = kit.map.id === 'solstice',
    X = sol ? 30 : 26,
    Z = sol ? 21 : 26;
  village(kit, X, Z, sol);
  perimeter(kit, X, Z, sol);
  mosaic(kit, sol);
  if (sol) bellCourt(kit);
  else sunCourt(kit);
}
