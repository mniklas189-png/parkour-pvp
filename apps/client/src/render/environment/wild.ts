import { BrushDef, PINES } from '@vr/shared';
import { mix, offset, Point, tint } from './batch';
import { TAU, randomStream } from './direction';
import { cluster, tuft } from './leaves';
import type { SceneKit } from './kit';

type Dice = () => number;

/** Four overlapping whorls with a sawtooth edge and a folded ridge down
 * each branch. The lowest skirt is above a standing player's head. */
function pine(kit: SceneKit, rand: Dice, x: number, z: number, h: number, snow: boolean, amber: boolean) {
  const { solid: g, detail, low } = kit;
  const levels = low ? 3 : 4,
    n = low ? 8 : 14;
  const base = amber ? '#953831' : snow ? '#1f415c' : rand() > 0.42 ? '#0c5650' : '#225453';
  const ends = amber ? '#ffbf2f' : snow ? '#87c6c6' : rand() > 0.48 ? '#81b243' : '#3aa07e';
  const radius = Math.min(0.253 * h, 2.77) * (0.73 + 0.29 * rand());
  const bark = snow ? '#493342' : amber ? '#8f5441' : '#62423c';
  const turn = rand() * TAU;
  g.drum(x, 0, z, 0.51, h * 0.77, bark, 0.26, 6);
  for (let i = 0; i < levels; i++) {
    const k = i / (levels - 1),
      span = radius * (1 - 0.55 * k),
      a = i * 1.41 + turn,
      top = i === levels - 1;
    const foot = Math.max(2.12, h * (0.27 + 0.485 * k));
    const height = top ? h - foot + 0.33 : h * (0.337 - 0.07 * k);
    const edge: Point[] = [],
      roof: Point[] = [],
      under: Point[] = [];
    const apex: Point = [x + Math.sin(a) * 0.1, foot + height, z + Math.cos(a) * 0.1];
    const core: Point = [x, foot + 0.18 * height, z];
    const light = mix(base, ends, 0.35 + k * 0.59);
    for (let j = 0; j < n; j++) {
      const u = (j * TAU) / n + a,
        bend = j % 2 === 0;
      const r = span * (bend ? 0.72 + rand() * 0.16 : 1 + rand() * 0.13);
      const ox = Math.cos(u) * r,
        oz = Math.sin(u) * r;
      const y = foot + height * (bend ? 0.148 + rand() * 0.12 : rand() * 0.081);
      edge.push([x + ox, y, z + oz]);
      roof.push([x + ox * 0.75, y + height * (0.18 + rand() * 0.11), z + oz * 0.75]);
      under.push([x + ox * 0.91, y - 0.069, z + oz * 0.91]);
    }
    for (let j = 0; j < n; j++) {
      const next = (j + 1) % n,
        shade = 0.76 + rand() * 0.34;
      const ink = tint(light, shade);
      const cap = snow ? tint('#e0f6ff', 0.81 + rand() * 0.27) : ink;
      g.face([edge[j], edge[next], core], tint(base, 0.68));
      if (low) {
        g.face([edge[j], edge[next], apex], cap, snow ? 0.25 : 0.41);
      } else {
        g.face([edge[j], edge[next], roof[next], roof[j]], snow ? mix(base, ends, 0.24) : ink, 0.46);
        g.face([roof[j], roof[next], apex], cap, snow ? 0.83 : 0.79);
        if (snow && j % 2 === 1) {
          g.face([under[j], roof[next], roof[j]], cap, 0.71);
        }
      }
    }
  }
  if (!low) {
    for (let j = 0; j < 3; j++) {
      const u = turn + (j * TAU) / 3,
        dx = Math.sin(u) * 0.846,
        dz = Math.cos(u) * 0.846;
      detail.rod([x + dx, 0.033, z + dz], [x, 0.987, z], 0.112, bark, 0.188, 4);
    }
    if (!snow) tuft(detail, rand, x + 0.62, 0.01, z - 0.36, 0.36, '#3b5f3d', '#c3c147', 5);
    else cluster(detail, rand, x, 0.143, z, 0.934, 0.37, 0.878, '#91adda', '#e6fbff', 6);
  }
}

function birch({ solid: g, low }: SceneKit, rand: Dice, x: number, z: number, h: number) {
  const split: Point = [x, h * 0.42, z];
  g.rod([x, 0, z], split, 0.48, '#d7b790', 0.31, 7);
  g.rod(split, [x, h, z], 0.31, '#af7954', 0.16, 6);
  for (let i = 0; i < 4; i++) {
    const y = h * (0.04 + i * 0.089);
    const r = 0.49 - i * 0.036;
    g.drum(x, y, z, r, 0.091, '#664245', r - 0.004, 7);
  }
  for (let i = 0; i < (low ? 3 : 6); i++) {
    const a = 2.394 * i + h,
      r = (1 - i * 0.104) * h * 0.11;
    const y = h * (0.58 + i * 0.073);
    const p: Point = [x + Math.cos(a) * r, y, z + Math.sin(a) * r];
    g.rod(split, p, 0.18, '#8e5a36', 0.087, 4);
    const size = h * (0.113 + rand() * 0.071);
    cluster(g, rand, ...p, size, size * 1.22, size, '#ab4326', i % 3 === 0 ? '#ec662c' : '#ffb53b', low ? 4 : 6);
  }
}

/** Alternating ridges make the cactus read even with shadows disabled. */
function saguaro({ solid: g, detail, low }: SceneKit, rand: Dice, x: number, z: number, h: number) {
  const ink = rand() > 0.4 ? '#268479' : '#49884e';
  const flower = rand() > 0.36;
  const radius = 0.464;
  g.drum(x, 0, z, radius, h - 0.216, ink, radius * 0.92, 8);
  g.drum(x, h - 0.216, z, radius * 0.92, 0.251, '#619652', 0.214, 8);
  if (!low)
    for (let i = 0; i < 8; i++) {
      const angle = ((i + 0.5) * TAU) / 8;
      const point = (v: number, r: number): Point => [x + Math.cos(angle) * r, v, z + Math.sin(angle) * r];
      detail.rod(point(0.18, 0.471), point(h - 0.204, 0.433), 0.026, '#b7be60', 0.018, 3);
    }
  const a = TAU * rand();
  const arm = (s: number, high: number) => {
    const point = (u: number, v: number) => offset(x, 0, z, a, u * s, v, 0);
    const top = h * (0.75 + rand() * 0.17),
      k = h * 0.118;
    g.drum(...point(0.58 + k * 0.52, high - 0.146), 0.226, 0.267, ink, 0.218, 6);
    g.drum(...point(0.773 + k * 0.52, high + 0.11), 0.223, 0.235, ink, 0.219, 6);
    g.rod(point(0.26, high), point(0.58 + k * 0.52, high), 0.227, ink, 0.218, 6);
    g.rod(point(0.58 + k * 0.52, high), point(0.773 + k * 0.52, high + 0.236), 0.218, ink, 0.217, 6);
    g.rod(point(0.773 + k * 0.52, high + 0.224), point(0.773 + k * 0.52, top), 0.218, ink, 0.19, 7, true);
    g.drum(...point(0.773 + k * 0.52, top), 0.188, 0.141, '#7da14b', 0.068, 7);
    if (flower) cluster(detail, rand, ...point(0.773 + k * 0.52, top + 0.128), 0.189, 0.137, 0.187, '#aa2930', '#ff7453', 4);
  };
  arm(1, h * (0.36 + rand() * 0.21));
  if (rand() > 0.26) arm(-1, h * 0.519);
  if (low) return;
  tuft(detail, rand, x - 0.47, 0.02, z + 0.37, 0.54, '#5b814b', '#bdd260', 8);
  if (flower) tuft(detail, rand, x + 0.83, 0.02, z - 0.23, 0.48, '#9b6836', '#edaf3a', 6);
  for (let i = 0; i < 3; i++) {
    const t = i * 2.39 + h,
      r = 0.67 + rand() * 0.78;
    cluster(detail, rand, x + Math.sin(t) * r, 0.047, z + Math.cos(t) * r, 0.31, 0.16, 0.28, '#874735', '#c07543', 4);
  }
}

export function woodland(kit: SceneKit) {
  const { map } = kit,
    rand = randomStream(5927);
  if (map.decor?.cacti) {
    for (const [x, z, height] of map.decor.cacti) saguaro(kit, rand, x, z, height);
    return;
  }
  const snow = map.id === 'caldera',
    rail = map.id === 'junction';
  const trees = map.decor?.trees ?? PINES;
  for (const [x, z, height] of trees) {
    if (!snow && rand() < (rail ? 0.29 : 0.11)) birch(kit, rand, x, z, height);
    else pine(kit, rand, x, z, height, snow, !snow && rand() < (rail ? 0.26 : 0.069));
  }
}

/** Fit cap, broken edge, talus and seams to the actual brush. The highest
 * surface stays flat at the physical height. The corners use a small chamfer
 * so shots and landings remain easy to judge from a distance. */
function ledge(kit: SceneKit, b: BrushDef, rand: Dice) {
  const { map, solid: g, detail, low } = kit;
  const [x, y, z] = b.p,
    [w, h, d] = b.s,
    a = ((b.yaw ?? 0) * Math.PI) / 180;
  const snow = map.id === 'caldera',
    ice = b.mat === 'ice',
    reef = map.id === 'riptide',
    sand = !!map.decor?.cacti || reef;
  const rock = ice ? '#2fb4d0' : snow ? '#576d93' : reef ? '#c06c47' : sand ? '#b45a3d' : '#66686c';
  const layer = ice ? '#78e6f4' : snow ? '#7b9ac1' : sand ? '#e7874a' : '#92886d';
  const coat = ice
    ? '#a1ebf9'
    : snow
      ? '#d9edfb'
      : reef
        ? '#df8658'
        : sand
          ? '#efa063'
          : map.id === 'junction'
            ? '#af9f50'
            : '#76a058';
  const cut = Math.min(0.41, Math.min(w, d) * 0.17);
  const relief = Math.min(0.226, h * 0.073, Math.min(w, d) * 0.098);
  const hue = ice ? 1 : 0.81 + rand() * 0.32;
  const W = w / 2,
    D = d / 2;
  const corners = [
    [-W + cut, D],
    [W - cut, D],
    [W, D - cut],
    [W, -D + cut],
    [W - cut, -D],
    [-W + cut, -D],
    [-W, -D + cut],
    [-W, D - cut],
  ];
  const base: Point[] = [],
    middle: Point[] = [],
    seam: Point[] = [],
    lip: Point[] = [],
    cap: Point[] = [];
  const top = Math.max(0.083, Math.min(0.43, h * 0.141));
  const small = Math.max(w, d) < 4;
  for (let i = 0; i < 8; i++) {
    const [u, v] = corners[i],
      [U, V] = corners[(i + 1) % 8];
    const n = Math.max(1, Math.ceil(Math.hypot(U - u, V - v) / (low ? 8 : 3.71)));
    for (let j = 0; j < n; j++) {
      const X = u + ((U - u) * j) / n,
        Z = v + ((V - v) * j) / n;
      const pt = (t: number, inset: number) => offset(x, y, z, a, X * (1 - inset / W), t, Z * (1 - inset / D));
      base.push(pt(0.003, 0.003));
      const level = h * (0.37 + rand() * 0.27);
      const shear = (rand() - 0.59) * relief;
      middle.push(pt(level - 0.067, shear + relief * 0.41));
      seam.push(pt(level + 0.028, shear));
      lip.push(pt(h - top * (0.59 + rand() * 1.23), -0.045 + rand() * 0.063));
      cap.push(pt(h + 0.009, relief * (0.35 + rand() * 0.51)));
    }
  }
  const row = cap.length;
  for (let i = 0; i < row; i++) {
    const j = (i + 1) % row,
      colour = tint(mix(rock, layer, rand() * 0.51), hue);
    if (!low && !small) {
      g.face([base[i], base[j], middle[j]], tint(colour, 0.77), 0.44);
      g.face([base[i], middle[j], middle[i]], tint(colour, 0.918), 0.65);
      g.face([middle[i], middle[j], seam[j], seam[i]], layer);
      g.face([seam[i], seam[j], lip[j]], colour, 0.81);
      g.face([lip[j], lip[i], seam[i]], mix(colour, layer, rand() * 0.55));
    } else g.face([base[i], base[j], lip[j], lip[i]], colour, 0.53);
    g.face([lip[i], lip[j], cap[j], cap[i]], mix(layer, coat, snow ? 0.85 : 0.43 + rand() * 0.55), 0.81);
    g.face([cap[i], cap[j], [x, y + h + 0.009, z]], tint(coat, 0.93 + rand() * 0.119), 0.78);
    if (low || Math.hypot(cap[i][0] - cap[j][0], cap[i][2] - cap[j][2]) < 1.46) continue;
    // A chipped patch on top, a tapered split across the face and an
    // occasional tuft growing from the edge. All silhouettes stay shallow.
    const blend = (a: Point, b: Point, t: number): Point => [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ];
    const spot = 0.25 + rand() * 0.51;
    const start = blend(cap[i], cap[j], spot),
      pt = blend(start, [x, y + h + 0.009, z], Math.min(0.22, (0.46 + rand() * 0.62) / Math.max(w, d)));
    start[1] += 0.011;
    pt[1] += 0.011;
    const edge = blend(cap[i], cap[j], spot + 0.137);
    edge[1] += 0.011;
    detail.face([start, edge, pt], tint(coat, 0.73));
    if (!small && rand() > 0.37) {
      const centre = blend(lip[i], lip[j], spot + 0.041);
      const left = blend(lip[i], lip[j], spot - 0.02);
      const tip = blend(seam[i], seam[j], spot - 0.072);
      const crack = tint(rock, 0.56);
      const nudge = (p: Point): Point => [
        p[0] + ((p[0] - x) * 0.053) / Math.max(W, D),
        p[1],
        p[2] + ((p[2] - z) * 0.053) / Math.max(W, D),
      ];
      detail.face([start, nudge(centre), nudge(left)], crack);
      detail.face([nudge(left), nudge(centre), nudge(tip)], crack);
    }
    if (!ice && !snow && !reef && rand() > (sand ? 0.79 : 0.37)) {
      const col = sand ? '#e7ae54' : '#a8c34a';
      tuft(detail, rand, ...start, 0.21 + rand() * 0.266, sand ? '#974123' : '#407942', col, 5);
      if (!sand) tuft(detail, rand, ...pt, 0.2, '#357553', col, 4);
    }
  }
  if (low || y > 0.2 || reef) return;
  const scatter = Math.min(26, Math.ceil((w + d) / 2.54));
  for (let k = 0; k < scatter; k++) {
    const [u, v] = corners[(k * 2) % 8],
      [U, V] = corners[(k * 2 + 1) % 8];
    const r = rand(),
      scale = 0.219 + rand() * 0.346;
    const p = offset(x, y, z, a, (u + (U - u) * r) * (1 + 0.12 / W), 0.033, (v + (V - v) * r) * (1 + 0.12 / D));
    if (k % 2 === 0 && !snow) tuft(detail, rand, ...p, 0.38, sand ? '#865135' : '#386947', sand ? '#f5ba49' : '#aec157', 4);
    else cluster(detail, rand, ...p, scale, 0.54 * scale, scale, rock, snow ? coat : layer, 4);
  }
}

export function outcrops(kit: SceneKit) {
  const rand = randomStream(1343);
  for (const b of kit.map.brushes) {
    if (b.shape === 'ramp') continue;
    if (b.mat === 'reef' || b.mat === 'ice') ledge(kit, b, rand);
  }
}
