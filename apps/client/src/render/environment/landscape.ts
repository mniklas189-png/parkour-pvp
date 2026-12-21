import type { SceneKit } from './kit';
import { Batch, mix, Point, sides, tint } from './batch';
import { CORAL, MILK, randomStream, TAU } from './direction';

type Dice = () => number;

/** Square-normalised radius keeps the scenery outside all four corners,
 * without a huge empty gap along the middle of the map edges. */
function polar(t: number, r: number, y: number): Point {
  const x = Math.sin(t),
    z = Math.cos(t),
    d = r / Math.max(Math.abs(x), Math.abs(z));
  return [x * d, y, z * d];
}
function lerp(p: Point, q: Point, t: number): Point {
  return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
}

/** Three ridgelines, folded into triangles. Snow stops at a different
 * elevation on each face rather than covering an entire cone. */
function mountains(kit: SceneKit, half: number, snow: boolean, desert: boolean) {
  const { distant: g, map } = kit;
  const rand = randomStream(9477);
  for (let layer = 0; layer < 3; layer++) {
    const n = layer === 2 ? 162 : 123,
      r = half + [202, 118, 64][layer];
    const main = desert
      ? ['#a26a73', '#b87352', '#ac533f'][layer]
      : snow
        ? ['#6984ba', '#4b5984', '#354767'][layer]
        : ['#6387a6', '#465e79', '#315859'][layer];
    const top: Point[] = [],
      foot: Point[] = [],
      cap: Point[] = [];
    const sky = map.theme.skyHorizon;
    const hue = mix(main, layer === 2 ? map.theme.fog : sky, [0.47, 0.36, 0.33][layer]);
    for (let i = 0; i < n; i++) {
      const t = (TAU * i) / n;
      const shape = 0.67 + 0.29 * Math.sin(t * 7.0 + layer) + 0.16 * Math.sin(t * 17) + 0.18 * Math.cos(t * 11 + layer * 2);
      const h = (shape + 0.31 * rand()) * [0.221, 0.161, 0.087][layer] * (half + 152) * (snow ? 1.18 : desert ? 0.58 : 1);
      const p = polar(t, r + rand() * 43, h);
      const b = polar(t + 0.13 * (rand() - 0.5), r - 48 + rand() * 28, -11);
      const cut = lerp(p, b, (0.04 + rand() * 0.28) * (snow ? 1.65 : 0.98));
      top.push(p);
      foot.push(b);
      cap.push(cut);
    }
    const land = g;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n,
        p = top[i],
        q = top[j],
        a = foot[i],
        b = foot[j],
        c = cap[i],
        d = cap[j];
      const light =
        (q[1] - p[1]) * (map.theme.sunDir[0] * Math.cos((i * TAU) / n) - map.theme.sunDir[2] * Math.sin((i * TAU) / n));
      const rock = tint(hue, (light > 0 ? 1.14 : 0.82) * (0.89 + rand() * 0.24));
      const snowline = (snow || (!desert && layer === 0)) && Math.max(q[1], p[1]) > (half + 160) * 0.151;
      const ice = light > 0 ? '#fff1da' : '#9ab4e2';
      const crest = snowline ? mix(ice, sky, 0.21) : tint(rock, 1.127);
      const spike = lerp(lerp(c, d, 0.23 + rand() * 0.55), b, 0.08 + rand() * 0.17);
      land.face([p, q, d, c], crest);
      land.face([c, d, spike], crest);
      land.face([a, b, spike], tint(rock, 0.88), 1.25);
      land.face([a, c, spike], tint(rock, 1.06));
      land.face([b, spike, d], rock);
    }
  }
}

function mesa(g: Batch, rand: Dice, x: number, z: number, r: number, h: number, n: number) {
  const angle = rand() * TAU,
    stretch = 0.65 + rand() * 0.6;
  const shape = Array.from({ length: n }, () => 0.89 + rand() * 0.21);
  const old: Point[] = [];
  const strata: [number, number, string][] = [
    [-0.09, 1.11, '#974839'],
    [0.16, 0.91, '#b15540'],
    [0.23, 0.76, '#dd804d'],
    [0.57, 0.69, '#b9543c'],
    [0.63, 0.65, '#ef935e'],
    [0.8, 0.61, '#bf5a43'],
    [0.94, 0.62, '#d57246'],
    [1, 0.54, '#fcac65'],
  ];
  for (const [t, k, col] of strata) {
    const row: Point[] = [];
    for (let j = 0; j < n; j++) {
      const a = angle + (j * TAU) / n,
        w = r * k * shape[j];
      row.push([x + w * Math.sin(a), h * (t + 0.042 * Math.sin(a + 0.2)), z + w * stretch * Math.cos(a)]);
    }
    if (old.length)
      for (let j = 0; j < n; j++) {
        const m = (j + 1) % n;
        const light = Math.sin(angle + (j * TAU) / n - 0.61);
        g.face([old[j], old[m], row[m], row[j]], tint(col, 0.81 + light * 0.23 + rand() * 0.088), 0.83);
      }
    old.splice(0, n, ...row);
  }
  g.face(old, '#ed8758');
}

/** Silk gores taper to the burner and wicker basket. */
function balloon(g: Batch, x: number, y: number, z: number, r: number, col: string) {
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = (TAU * i) / n,
      b = (TAU * (i + 1)) / n;
    const p = (a: number, s: number, v: number): Point => [x + Math.sin(a) * s * r, y + v * r, z + Math.cos(a) * s * r];
    const bands = [
      [0.21, -1.34],
      [0.49, -0.93],
      [0.91, -0.26],
      [1, 0.17],
      [0.91, 0.56],
      [0.57, 0.91],
      [0.08, 1.06],
    ];
    const k = 0.74 + 0.25 * Math.sin(a + 0.62);
    for (let j = 1; j < bands.length; j++) {
      const [u, v] = bands[j - 1],
        [s, t] = bands[j];
      const ink = j === 1 ? '#803c36' : j === 3 ? '#1f5364' : i % 2 ? col : MILK;
      g.face([p(a, u, v), p(b, u, v), p(b, s, t), p(a, s, t)], tint(ink, k), 0.86);
    }
    if (i % 3 === 0) g.rod(p(a, 0.21, -1.29), p(a, 0.12, -1.74), r * 0.009, '#512e38', r * 0.008, 3);
  }
  g.drum(x, y - 1.96 * r, z, 0.16 * r, 0.26 * r, '#573546', 0.19 * r, 6);
  g.drum(x, y - 1.72 * r, z, 0.202 * r, 0.065 * r, '#c4673a', 0.203 * r, 6);
}

function fringe(kit: SceneKit, half: number, snow: boolean) {
  const { low, distant: g, map } = kit;
  const rand = randomStream(247);
  const length = half * 2;
  for (const { at } of sides(0, 0, 0, length, length)) {
    const count = Math.floor(length / (low ? 5.53 : 2.87));
    for (let i = 0; i < count; i++) {
      const x = ((i + rand()) / count) * length - half;
      const depth = 6 + rand() * 34;
      const h = (8 + rand() * 13) * (1 + 0.23 * Math.cos(x * 0.113) + 0.14 * Math.sin(x * 0.17));
      const range = depth / 40;
      const ink = mix(snow ? '#17415f' : '#0d4b44', map.theme.fog, 0.064 + range * 0.247 + rand() * 0.084);
      const p = (u: number, v: number) => at(x + h * u, v * h, depth);
      g.face([p(-0.036, -0.1), p(0.036, -0.1), p(0.022, 0.52), p(-0.022, 0.52)], tint(ink, 0.75));
      const tiers = low ? 2 : 3;
      for (let j = 0; j < tiers; j++) {
        const t = j / tiers,
          w = 0.218 * (1 - 0.69 * t),
          y = 0.137 + 0.714 * t;
        const col = snow ? tint(mix(ink, '#ceddec', 0.25 + 0.32 * t), 0.91) : tint(ink, 0.86 + 0.48 * t);
        const point = p(0.027 * t, y + (0.86 - 0.714 * t) * (0.63 + t * 0.54));
        g.face([p(-w, y), p(0.016, y + 0.032), point], tint(col, 0.73), 0.56);
        g.face([p(0.016, y + 0.032), p(w, y), point], col, 0.61);
      }
    }
  }
}

/** Distinct gateways and cap bands at the perimeter prevent the square
 * boundary from looking like the ground just stops at a black void. */
export function landscape(kit: SceneKit) {
  const { map, detail: g, lit, low } = kit;
  const H = map.royale!.half,
    snow = map.id === 'caldera',
    desert = !!map.decor?.cacti;
  const rand = randomStream(786);
  mountains(kit, H, snow, desert);
  g.box(0, -2.61, 0, 2 * H + 288, 2, 2 * H + 288, desert ? '#d58156' : snow ? '#bccfe3' : '#49784e');
  if (desert) {
    for (let j = 0; j < 52; j++) {
      const angle = (TAU * j) / 52,
        r = 14 + rand() * 26;
      const [x, , z] = polar(angle, H + r * 1.06 + rand() * 31, 0);
      mesa(lit, rand, x, z, r, 14 + rand() ** 1.5 * 67, low ? 6 : 9);
      if (j % 3 === 0) {
        const [u, , v] = polar(angle + 0.068, H + r + rand() * 22, 0);
        mesa(lit, rand, u, v, r * 0.57, 21 + rand() * 27, 7);
      }
    }
  } else fringe(kit, H, snow);
  if (!snow) {
    for (let i = 0; i < 5; i++) {
      const t = (i * TAU) / 5 + 0.42;
      const [x, y, z] = polar(t, H * 0.8, 54 + rand() * 36);
      balloon(lit, x, y, z, 5 + rand() * 4, i % 2 ? CORAL : '#128aa4');
    }
  }
  const shade = desert ? '#a44733' : snow ? '#47759c' : '#594035';
  for (const { angle, len, at } of sides(0, 0, 0, H * 2, H * 2)) {
    const frame = g.frame(...at(0, 0, 0), angle);
    const n = Math.ceil(len / 9);
    for (let i = 0; i < n; i++) {
      const u = len * ((i + 0.5) / n - 0.5);
      frame(u, 1.17, 1.43, 0.29, 2.38, 0.29, shade);
      frame(u, 2.21, 1.43, 0.31, 0.11, 0.31, desert ? MILK : CORAL);
    }
    frame(0, 1.73, 1.43, len, 0.123, 0.14, shade);
  }
}
