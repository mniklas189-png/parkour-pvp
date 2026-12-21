import { Batch, mix, offset, Pigment, Point, tint } from './batch';
import { randomStream, TAU } from './direction';
import type { SceneKit } from './kit';

type Dice = () => number;

/** Irregular volume with a dark underside and separate planes catching light
 * along the top. The same cut is used for hanging flowers and tree crowns. */
export function cluster(
  g: Batch,
  rand: Dice,
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
  dark: Pigment,
  light: Pigment,
  n = 6
) {
  const turn = rand() * TAU;
  const bottom: Point = [x, y - ry, z],
    top: Point = [x + (0.5 - rand()) * rx * 0.4, y + ry, z];
  const a: Point[] = [],
    b: Point[] = [];
  for (let i = 0; i < n; i++) {
    const angle = (i * TAU) / n + turn;
    const r = 0.83 + rand() * 0.32;
    a.push([x + r * rx * Math.sin(angle), y - (rand() * 0.53 - 0.08) * ry, z + r * rz * Math.cos(angle)]);
    b.push([
      x + r * rx * 0.82 * Math.sin(angle + 0.25),
      y + (0.32 + rand() * 0.4) * ry,
      z + r * rz * 0.81 * Math.cos(angle + 0.25),
    ]);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    g.face([bottom, a[j], a[i]], dark, 0.72);
    g.face([a[i], a[j], b[j], b[i]], mix(dark, light, 0.12 + rand() * 0.52), 0.68);
    g.face([b[i], b[j], top], tint(light, 0.82 + rand() * 0.29), 0.86);
  }
}

/** Folded lance-shaped leaves. Their root fits the edge of a planter. */
export function tuft(g: Batch, rand: Dice, x: number, y: number, z: number, size: number, base: Pigment, tip: Pigment, n = 7) {
  const turn = rand() * TAU;
  for (let i = 0; i < n; i++) {
    const a = turn + 2.39 * i,
      h = size * (0.46 + rand() * 0.74),
      r = size * (0.41 + rand() * 0.73);
    const p = (u: number, v: number, t: number) => offset(x, y, z, a, u * size, v * h, t * r);
    g.face([p(-0.099, 0, 0), p(0.099, 0, 0), p(0.11, 0.63, 0.36), p(-0.12, 0.66, 0.36)], base, 0.58);
    g.face([p(-0.12, 0.66, 0.36), p(0.11, 0.63, 0.36), p(0.06, 0.68 + rand() * 0.43, 1)], tip, 0.66);
  }
}

/** A broken silhouette along the eaves. Long tendrils stop against the wall
 * surface and are never placed over doorways or climbable ledges. */
export function flowers(
  { detail: g, low }: SceneKit,
  rand: Dice,
  x: number,
  y: number,
  z: number,
  yaw: number,
  span: number,
  deep: number,
  red = false
) {
  const colors = red ? ['#aa2344', '#ff545e', '#ff9b65'] : ['#92216b', '#f24c9b', '#ff96af'];
  const n = Math.ceil(span / (low ? 0.71 : 0.43));
  const p = (u: number, v: number, d: number) => offset(x, y, z, yaw, u, v, d);
  for (let i = 0; i < n; i++) {
    const u = ((i + 0.5) / n - 0.5) * span,
      r = 0.25 + rand() * 0.23;
    const v = -0.1 - rand() * 0.13;
    const f = rand() > 0.42;
    cluster(g, rand, ...p(u, v, 0.12), r, r * 0.75, r * 0.6, f ? colors[0] : '#0d5550', f ? colors[1] : '#659b36', 5);
    const long = deep * (0.24 + rand() * 0.72);
    const k = low ? 1 : Math.round(long / 0.24);
    for (let j = 1; j <= k; j++) {
      const s = (1 - j / (k + 1)) * 0.29 + 0.069;
      const at = p(u + Math.sin(j * 0.92) * 0.091, v - (long * j) / k, 0.133);
      const bloom = rand() > 0.55;
      if (low) g.face([p(u - 0.13, v, 0.14), p(u + 0.14, v, 0.14), at], '#146348', 1.45);
      else cluster(g, rand, ...at, s, s * 0.91, s * 0.48, bloom ? colors[0] : '#22533d', bloom ? colors[1] : '#73a02f', 4);
    }
    if (!low)
      for (let j = 0; j < 5; j++) {
        const a = u + rand() * 0.59 - 0.28,
          b = v + (rand() - 0.5) * 0.51;
        g.face(
          [p(a - 0.043, b, 0.36), p(a + 0.05, b - 0.02, 0.35), p(a + 0.08, b + 0.082, 0.343), p(a - 0.034, b + 0.07, 0.362)],
          colors[(j % 2) + 1]
        );
      }
  }
}

export function cypress(g: Batch, rand: Dice, x: number, y: number, z: number, h: number, low = false) {
  const r = h * (0.067 + rand() * 0.041);
  g.drum(x, y, z, r * 0.29, h * 0.31, '#633a29', r * 0.16, 5);
  const a = rand() > 0.5 ? '#234f45' : '#18635a',
    b = rand() > 0.4 ? '#72873b' : '#4c925a';
  if (low) {
    g.drum(x, y + h * 0.16, z, r, h * 0.84, a, r * 0.14, 7);
    return;
  }
  const n = 7;
  const rows: Point[][] = [];
  for (const [t, k] of [
    [0.13, 0.37],
    [0.22, 0.91],
    [0.48, 1],
    [0.72, 0.73],
    [0.91, 0.37],
    [1, 0.018],
  ]) {
    const row: Point[] = [];
    for (let i = 0; i < n; i++) {
      const u = (i * TAU) / n + t * 0.32,
        rr = r * k * (0.91 + rand() * 0.19);
      row.push([x + rr * Math.sin(u), y + h * (t + rand() * 0.033), z + rr * Math.cos(u)]);
    }
    rows.push(row);
  }
  for (let j = 1; j < rows.length; j++)
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      g.face([rows[j - 1][i], rows[j - 1][next], rows[j][next], rows[j][i]], mix(a, b, (0.095 + rand() * 0.053) * j), 0.84);
    }
}

/** Authored trunk positions are shared with collision. Branches fork above
 * head height. No player-height mass is added to the surrounding route. */
export function orchard(kit: SceneKit) {
  const { map, solid: g, detail, low } = kit,
    rand = randomStream(947);
  const fall = map.id === 'urban';
  let index = 0;
  for (const b of map.brushes) {
    const [x, y, z] = b.p,
      [w, h, d] = b.s;
    if (b.mat === 'foliage' && h < 0.2) {
      const along = w >= d;
      const n = low ? 6 : 15;
      for (let j = 0; j < n; j++) {
        const X = x + (rand() - 0.5) * w * 0.86,
          Z = z + (rand() - 0.5) * d * 0.86;
        tuft(detail, rand, X, y + h - 0.02, Z, 0.17 + rand() * 0.29, '#27514a', '#93b83b', low ? 3 : 6);
        if (!low && j % 2 === 0) cluster(detail, rand, X, y + h + 0.28, Z, 0.19, 0.16, 0.19, '#b53827', '#ffbd47', 4);
      }
      for (const s of [-1, 1]) {
        const X = along ? x : x + s * (w / 2 - 0.16),
          Z = along ? z + s * (d / 2 - 0.16) : z;
        const len = along ? w : d;
        for (let j = 0; j < Math.ceil(len / 0.6); j++) {
          const u = j * 0.6 - len / 2 + 0.24;
          cluster(detail, rand, X + (along ? u : 0), y + 0.21, Z + (along ? 0 : u), 0.37, 0.25, 0.37, '#194e48', '#78a93e', 4);
        }
      }
    }
    if (b.mat !== 'wood' || w !== 0.35 || d !== 0.35) continue;
    const pal = fall
      ? index++ % 3
        ? ['#802636', '#e74727', '#ffb03d']
        : ['#b44316', '#ff9c13', '#ffe459']
      : ['#115450', '#42954c', '#b2c73c'];
    const r = fall ? 1.98 : 2.22;
    const trunk = fall ? '#663c38' : '#593b2b';
    const fork: Point = [x, y + h * 0.65, z];
    g.rod([x, y, z], fork, 0.226, trunk, 0.152, 8);
    g.rod(fork, [x + 0.15, y + h + 0.76, z + 0.12], 0.19, trunk, 0.082);
    cluster(g, rand, x, y + h + 0.56, z, r * 0.79, r * 0.78, r * 0.78, pal[0], pal[1]);
    const n = low ? 6 : 10;
    for (let j = 0; j < n; j++) {
      const a = j * 2.39 + index,
        y0 = y + h + 0.067 + j * 0.155;
      const k = j / n,
        spread = r * (0.71 - k * 0.3 + rand() * 0.22);
      const X = x + spread * Math.sin(a),
        Z = z + spread * Math.cos(a);
      const elbow: Point = [x + (X - x) * 0.67, y0 - 0.69, z + (Z - z) * 0.67];
      g.rod(fork, elbow, 0.089, trunk, 0.062, 5);
      g.rod(elbow, [X, y0, Z], 0.065, trunk, 0.034, 5);
      const top = mix(pal[1], pal[2], 0.14 + rand() * 0.42 + k * 0.43);
      const size = r * (0.38 + rand() * 0.19);
      cluster(g, rand, X, y0, Z, size, size * 0.8, size, mix(pal[0], pal[1], k * 0.5), top, low ? 5 : 7);
      if (low) continue;
      for (let l = 0; l < 4; l++) {
        const phi = l * 1.72 + k;
        const u = X + size * 0.81 * Math.sin(phi),
          v = Z + size * 0.86 * Math.cos(phi);
        const yy = y0 + size * (rand() - 0.18);
        cluster(detail, rand, u, yy, v, 0.36, 0.28, 0.33, pal[1], top, 4);
        for (let m = 0; m < 3; m++) {
          const p = (du: number, dv: number, dd: number) => offset(u, yy, v, phi, du, dv, dd);
          detail.face([p(-0.12, 0.12, 0.19), p(0.07, 0.17, 0.22), p(0.1, 0.23 + rand() * 0.21, 0.48)], pal[2]);
        }
      }
    }
    // A small scatter of fallen petals/foliage follows the actual planter.
    if (!low)
      for (let i = 0; i < 39; i++) {
        const a = rand() * TAU,
          t = rand() * (fall && y > 1 ? 1.54 : 1.88);
        const p = (u: number, v: number) => offset(x + Math.sin(a) * t, y + 0.023, z + t * Math.cos(a), a * 3, u, 0, v);
        detail.face([p(-0.045, 0), p(0.04, -0.06), p(0.105, 0.025), p(0.031, 0.039)], pal[1 + (i % 2)]);
      }
  }
}
