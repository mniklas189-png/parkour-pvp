import { BF } from '@vr/shared';
import { offset, Point, sides, tint } from './batch';
import { AQUA, CORAL, INK, MILK, randomStream } from './direction';
import type { SceneKit } from './kit';

const PEARL = '#e2eee7',
  DEEP = '#132842',
  BLUE = '#1479b3';
const colour = (x: number) => (x < 0 ? CORAL : BLUE);

/** A swept cantilever canopy with a tier of box seats underneath. The curved
 * leading edge and the roof lights can be read from either spawn. Everything
 * above the coping remains on the far side of the player clip. */
function stands({ map, detail, lit, gfx, low }: SceneKit, X: number, Z: number, H: number, cz: number) {
  const pulse = map.id === 'pulse',
    training = map.id === 'range';
  const rand = randomStream(419);
  const K = H / 12;
  for (const [i, { angle, at, len }] of sides(0, 0, cz, 2 * X, 2 * Z).entries()) {
    // The local positive normal of a side points OUT of the stadium.
    const facing = angle + Math.PI;
    const frame = detail.frame(...at(0, 0, 0), angle);
    const north = !(i % 2),
      segment = Math.ceil(len / (pulse ? 5 : 8));
    const arm = (p: Point, q: Point, w: number, c: string) => detail.rod(p, q, w, c, w, 4);
    frame(0, 0.26, 0.007, len, 0.5, 0.118, DEEP);
    frame(0, H - 0.22, 0.32, len, 0.42, 0.9, PEARL);
    frame(0, H - 0.57, 0.012, len, 0.2, 0.09, DEEP);
    frame(0, H * 0.4, 0.01, len, 0.15, 0.13, DEEP);
    frame(0, H * 0.855, 0.01, len, H * 0.085, 0.15, DEEP);
    // Recesses under the sponsor band, coupled uprights at the joints.
    for (let j = 0; j < segment; j++) {
      const u = len * ((j + 0.5) / segment - 0.5),
        w = len / segment;
      const col = colour(at(u, 0, 0)[0]);
      const ink = col === BLUE ? AQUA : CORAL;
      frame(u, H * 0.852, -0.035, w * 0.97, H * 0.058, 0.105, '#264e72');
      lit.plane(...at(u, H * 0.864, -0.1), w * 0.96, H * 0.012, facing, ink);
      frame(u + w / 2, H * 0.43, -0.006, 0.16, H * 0.82, 0.113, '#638091');
      if (!low)
        for (let k = 0; k < 6; k++) {
          lit.plane(
            ...at(u + ((k - 2.5) * w) / 6, H * 0.94, -0.06),
            w * 0.133,
            0.15 * K,
            facing,
            rand() > 0.42 ? '#f4c985' : '#6894a9'
          );
        }
      if (Math.abs(u) > Math.min(7, len * 0.21)) {
        const half = w * 0.43;
        // Team-coloured sweep along lane walls. Steep slash follows the
        // angle of the game's wordmark.
        const panel = (v: number, t: number, depth = -0.023) =>
          at(u - half + v * half * 2 + (t - 0.5) * w * 0.16, H * (0.445 + 0.34 * t), depth);
        detail.face([panel(0.01, 0), panel(0.96, 0), panel(0.96, 1), panel(0.01, 1)], tint(col, 0.72), 0.48);
        detail.face([panel(0.85, 0, -0.033), panel(0.93, 0, -0.033), panel(0.93, 1, -0.033), panel(0.85, 1, -0.033)], PEARL);
        if (j % 3 === 0) gfx.wall('emblem', '', ...at(u - 0.17, H * 0.617, -0.044), facing, 2.1 * K, 2.1 * K, MILK);
        if (j % 2 === 0) gfx.wall('vent', '', ...at(u, H * 0.163, -0.023), facing, Math.min(w * 0.49, 3), 0.56 * K);
      }
    }
    const width = Math.min(north ? 14 * K : 10 * K, len * 0.46),
      y = H * (north ? 0.62 : 0.64);
    const west = i === 3;
    const offsetU = training && i === 2 ? -14 : 0;
    frame(offsetU, y, -0.021, width + 0.25, width * 0.238 + 0.2, 0.14, DEEP);
    if (training) {
      gfx.wall(
        'title',
        north ? 'PROVING GROUNDS' : west ? 'MARKSMANSHIP' : 'MOVEMENT',
        ...at(offsetU, y, -0.106),
        facing,
        width,
        width * 0.229,
        CORAL
      );
    } else {
      gfx.wall(
        north ? 'title' : 'route',
        north ? map.name.toUpperCase() : west ? '01 WEST' : '02 EAST',
        ...at(0, y, -0.106),
        facing,
        width,
        width * 0.229,
        north || west ? CORAL : AQUA
      );
    }

    // Below is beyond the clipping wall, so the jumping sightline stays clear.
    const roof = (t: number, d: number, dy = 0) => {
      const bow = Math.sin(t * Math.PI);
      return at((t - 0.5) * len * 1.03, H + K * (4.5 + 2.6 * bow + d * (0.5 - 2 * bow) + dy), K * (5.6 - 4.8 * bow + 10 * d));
    };
    const count = Math.max(12, 2 * Math.ceil(len / 7));
    frame(0, H + 0.98 * K, 3.8 * K, len, 2 * K, 2.7 * K, DEEP);
    frame(0, H + 1.97 * K, 3.76 * K, len, 0.23 * K, 3 * K, PEARL);
    frame(0, H + 2.14 * K, 3.76 * K, len, 0.17 * K, 3 * K, DEEP);
    for (let j = 0; j < count; j++) {
      const a = j / count,
        b = (j + 1) / count;
      const q = at(((j + 0.5) / count - 0.5) * len, 0, 0),
        col = colour(q[0]);
      const edge = (u: number, v: number, t: number, s: number, c: string) => {
        detail.face([roof(a, u, t), roof(b, u, t), roof(b, v, s), roof(a, v, s)], c);
      };
      edge(0, 1, 0, 0, j % 8 < 2 ? col : j % 2 ? '#b3c9d5' : PEARL);
      edge(0, 0, -0.52, 0, PEARL);
      edge(0, 0.86, -0.52, -0.4, '#405978');
      edge(0, 0, -0.74, -0.52, DEEP);
      lit.face(
        [roof(a, 0.001, -0.475), roof(b, 0.001, -0.475), roof(b, 0, -0.34), roof(a, 0, -0.34)],
        col === BLUE ? AQUA : '#ffa362'
      );
      const u = ((j + 0.5) / count - 0.5) * len,
        w = len / count;
      lit.plane(...at(u, H + 1.12 * K, 2.4 * K), w * 0.94, 1.34 * K, facing, rand() > 0.2 ? '#426689' : '#ffc483', 0.46);
      if (!low)
        for (let k = 0; k < 5; k++) {
          lit.plane(
            ...at(u + (k - 2) * w * 0.187, H + 1.55 * K, 2.353 * K),
            w * 0.139,
            0.14 * K,
            facing,
            rand() > 0.22 ? '#a4ddd8' : '#fed57b'
          );
        }
      if (j % 2 === 0) {
        const anchor = at((a - 0.5) * len, H - 0.5, 8 * K);
        arm(anchor, roof(a, 0.06), 0.3 * K, PEARL);
        arm(anchor, roof(a, 0.84), 0.21 * K, DEEP);
        arm(roof(a, 0), roof(a, 1), 0.115 * K, DEEP);
      }
      if (j % 4 === 2) {
        const tip = roof(a, 0.85, north ? 6 : 3.3);
        arm(at((a - 0.5) * len, H - 2, 11 * K), tip, 0.2 * K, DEEP);
        arm(tip, roof(a - 1 / count, 0), 0.043 * K, PEARL);
        arm(tip, roof(a + 1 / count, 0), 0.043 * K, PEARL);
        lit.box(...tip, 0.29 * K, 0.4 * K, 0.29 * K, CORAL);
      }
    }
  }
  // Twin prongs and a bank of six hooded floodlights over each corner.
  for (const s of [-1, 1])
    for (const t of [-1, 1]) {
      const x = s * (X + 3.4 * K),
        z = cz + t * (Z + 3.4 * K),
        angle = Math.atan2(-s, -t),
        top = H + 9.4 * K;
      const local = (u: number, v: number, d: number) => offset(x, top, z, angle, u * K, v * K, d * K);
      for (const side of [-1, 1]) {
        detail.rod(local(side, -14, 0), local(side * 2, 0, 0), 0.5 * K, DEEP, 0.23 * K, 4);
        detail.rod(local(side, -5.7, 0), local(-side * 1.6, 0, 0), 0.083 * K, PEARL, 0.083 * K, 4);
      }
      detail.box(...local(0, 0, 0), 6 * K, 2.25 * K, 1 * K, DEEP, angle);
      for (const v of [-0.47, 0.47])
        for (let u = -2.4; u <= 2.4; u += 0.96) {
          lit.plane(...local(u, v, 0.51), 0.8 * K, 0.78 * K, angle, tint('#fff6de', 1.8));
        }
      detail.box(...local(0, 1.2, 0), 6.2 * K, 0.16 * K, 1.9 * K, colour(x), angle);
    }
  detail.box(0, -2, cz, 420, 1, 420, '#3b5f7c');
}

/** Sprint markings and broken circles call out playable space. */
function lanes({ detail, gfx, map }: SceneKit, X: number, Z: number) {
  const arena = map.id === 'arena',
    pulse = map.id === 'pulse';
  const r = arena ? 7.5 : pulse ? 3.5 : 4.3;
  const outer = arena ? 16 : pulse ? 6 : 8;
  for (const s of [-1, 1]) {
    const c = colour(s);
    const k = s === 1 ? 0 : Math.PI;
    for (const [rad, w, paint] of [
      [r, 0.45, c],
      [r + 0.57, 0.085, PEARL],
      [outer, 0.146, PEARL],
    ] as const) {
      detail.ring(0, 0.016, 0, rad, w, paint, k + 0.09, k + Math.PI - 0.09, 52);
    }
    for (let j = 0; j < 21; j++) {
      const a = k + 0.23 + (j * (Math.PI - 0.46)) / 20;
      const l = j % 5 === 0 ? 0.85 : 0.22;
      detail.ring(0, 0.016, 0, r + 0.82, l, PEARL, a - 0.01, a + 0.01, 1);
    }
    const start = arena ? 38 : pulse ? 14 : 21;
    const Y = pulse ? 0 : 2;
    for (const t of [-1, 1]) {
      const len = start - r - 1.6;
      detail.box(s * (start - len / 2), 0.012, t * 1.86, len, 0.008, 0.102, PEARL);
      detail.box(s * (X - 1), 0.012, t * (Z / 2), 0.14, 0.015, Z, c);
      detail.box((s * X) / 2, 0.016, t * (Z - 1), X - 0.8, 0.015, 0.19, c);
      if (!pulse) {
        const z = arena ? t * 5 : t * 3.35;
        detail.box(s * (start + 2.25), Y + 0.015, z, 4.4, 0.015, 0.11, PEARL);
        gfx.floor('stripe', '', s * (start + 1.8), Y + 0.022, z - t * 0.92, (-s * Math.PI) / 2, 1.8, 1.1, MILK);
      }
    }
    const a = (s * Math.PI) / 2;
    gfx.floor('number', s < 0 ? '01' : '02', s * (start + 1.85), Y + 0.025, arena ? 3.5 : 0, a, 2.5, 2.4, MILK);
    for (const t of [-1, 1]) {
      const x = arena ? 24 : pulse ? 8 : 9,
        z = arena ? 12 : pulse ? 3 : 6.5;
      gfx.floor('stripe', '', x * s, 0.018, z * t - t * (pulse ? 3.9 : 1.55), t < 0 ? 0 : Math.PI, pulse ? 2 : 4, 1, c);
    }
  }
  if (arena)
    for (const t of [-1, 1]) {
      detail.box(0, 0.015, 22 * t, 0.14, 0.012, 21, PEARL);
      for (const x of [-24, 24]) {
        gfx.floor('emblem', '', x, 7.025, 12 * t, t < 0 ? 0 : Math.PI, 2.5, 2.5, MILK);
        detail.ring(x, 7.019, 12 * t, 2, 0.1, PEARL);
      }
    }
}

/** A common kit of edge guards, bumper skins and fin panels for all courts. */
export function technicalPanels(kit: SceneKit, X: number, Z: number) {
  const { map, gfx, detail, lit } = kit;
  const night = map.id === 'afterglow' || map.id === 'orbit';
  const range = map.id === 'range';
  for (const b of map.brushes) {
    if ((b.flags ?? 0) & (BF.INVISIBLE | BF.DECOR) || b.shape === 'ramp' || !b.mat.match(/^(arena_|panel_)/)) continue;
    const [x, y, z] = b.p,
      [w, h, d] = b.s,
      a = ((b.yaw ?? 0) * Math.PI) / 180;
    if (Math.abs(x) > X || Math.abs(z - (range ? -35 : 0)) > Z || y < -0.03 || h < 0.2) continue;
    const col = night ? (x < 0 ? '#ff3e86' : '#1af3fa') : colour(x);
    const line = night ? tint(col, 1.56) : tint(col === CORAL ? '#ff8947' : AQUA, 1.3);
    const narrow = Math.min(w, d),
      wide = Math.max(w, d);
    const light = b.mat.endsWith('white');
    const pillar = wide <= 1.65 && h > 2.2;
    const fin = h >= 3.2 && wide >= 5 && narrow <= 1.05;
    const guard = h >= 0.9 && h < 1.6 && narrow <= 1.3;
    const frame = detail.frame(x, y, z, a);
    if (narrow < 0.32) continue;
    if (h <= 0.72) {
      // A dark trim along the underside reads as a thin floating platform.
      frame(0, 0.075, 0, w + 0.08, 0.14, d + 0.08, DEEP);
      for (const { angle, len, at } of sides(x, y, z, w, d, a)) {
        lit.plane(...at(0, 0.073, 0.047), len * 0.945, 0.049, angle, line);
        if (h >= 0.34) detail.plane(...at(0, h - 0.075, 0.026), len, 0.105, angle, PEARL);
      }
      continue;
    }
    const base = guard ? 0.16 : pillar ? 0.34 : 0.24;
    frame(0, base / 2 + 0.011, 0, w + 0.056, base, d + 0.056, DEEP);
    frame(0, h - 0.095, 0, w + 0.076, 0.18, d + 0.076, light ? col : PEARL);
    if (pillar) {
      frame(0, h - 0.47, 0, w + 0.11, 0.39, d + 0.11, DEEP);
      frame(0, 0.47, 0, w + 0.073, 0.18, d + 0.073, col);
    }
    for (const { angle, len, at } of sides(x, y, z, w, d, a)) {
      if (pillar) {
        lit.plane(...at(0, h / 2, 0.026), len * 0.12, h - 1.6, angle, line);
        continue;
      }
      if (len < 0.57) continue;
      if (h >= 1.55 && !light) lit.plane(...at(0, h - 0.26, 0.045), len * 0.92, 0.065, angle, line);
      if (guard && len > 1.3) {
        detail.plane(...at(0, h * 0.49, 0.024), len - 0.25, h * 0.43, angle, light ? '#b4c6c7' : DEEP);
        gfx.wall('stripe', '', ...at(0, h * 0.49, 0.033), angle, Math.min(1.47, len - 0.4), 0.35, light ? INK : MILK);
      }
      if (fin && len >= 4.5) {
        const band = Math.min(h * 0.45, 2.38);
        // A stepped wedge cuts across each panel without covering its edge.
        const lh = h * 0.36;
        detail.face(
          [
            at(-len / 2 + 0.025, lh, 0.027),
            at(len / 2 - 0.025, lh, 0.027),
            at(len / 2 - 0.025, lh + band, 0.027),
            at(-len * 0.34, lh + band, 0.027),
          ],
          col,
          0.64
        );
        detail.face(
          [
            at(-len / 2 + 0.025, lh, 0.029),
            at(-len * 0.43, lh, 0.029),
            at(-len * 0.27, lh + band, 0.029),
            at(-len * 0.34, lh + band, 0.029),
          ],
          INK
        );
        lit.plane(...at(0, h - 0.2, 0.045), len * 0.97, 0.072, angle, line);
        if (!range) {
          const arc = map.id === 'arena' && a !== 0;
          const sign = arc ? Math.abs(b.yaw ?? 0) === 140 : map.id === 'arena' ? Math.abs(x) === 20 : map.id === 'crucible';
          if (sign)
            gfx.wall(
              'wall',
              'WALL RUN',
              ...at(len * 0.044, lh + band * 0.5, 0.055),
              angle,
              Math.min(5, len * 0.71),
              Math.min(1.16, band * 0.6),
              MILK
            );
          else gfx.wall('sweep', '', ...at(0.1, lh + band * 0.5, 0.055), angle, Math.min(3.66, len * 0.67), 1.25, MILK);
        }
      }
      if (len > 1.9 && h > 1.95) {
        for (const s of [-1, 1]) {
          const u = s * (len / 2 - 0.11);
          detail.box(...at(u, h * 0.5, 0.025), 0.13, h - 0.36, 0.053, light ? '#7b91a0' : DEEP, angle);
          if (!kit.low) detail.box(...at(u, 0.52, 0.06), 0.16, 0.33, 0.046, col, angle);
        }
        if (!fin && !night && !range && len >= 5 && !(x === 0 && z === 0)) {
          const width = Math.min(3.2, len * 0.34);
          gfx.wall('vent', '', ...at(-len * 0.16, 0.87, 0.036), angle, width, 0.49);
          gfx.wall('number', x < 0 ? '01' : '02', ...at(len * 0.27, h * 0.54, 0.035), angle, 1.14, 1.14, light ? INK : MILK);
        }
      }
    }
  }
}

function hub({ map, detail, lit, gfx }: SceneKit) {
  const big = map.id === 'arena',
    small = map.id === 'pulse';
  const w = big ? 9 : small ? 3 : 5,
    d = small ? 5 : w,
    h = big ? 3 : small ? 3.15 : 4;
  for (const a of big ? [0, Math.PI / 4] : [0]) {
    for (const { angle, at, len } of sides(0, 0, 0, w, d, a)) {
      const width = big ? 3.3 : len - 0.78;
      const col = colour(at(0, 0, 0)[0]);
      const ink = col === BLUE ? AQUA : CORAL;
      detail.box(...at(0, h * 0.49, 0.025), width, h - 0.67, 0.08, DEEP, angle);
      detail.plane(...at(0, h * 0.52, 0.078), width - 0.23, h - 1.15, angle, col, 0.29);
      gfx.wall('emblem', '', ...at(0, h * 0.52, 0.092), angle, h * 0.48, h * 0.48, MILK);
      for (const s of [-1, 1])
        lit.plane(...at(s * (width / 2 - 0.08), h * 0.51, 0.081), 0.06, h - 0.98, angle, tint(ink, 1.36));
    }
  }
  if (big) {
    for (const y of [3.05, 10.64]) {
      detail.drum(0, y, 0, 1.37, 0.29, DEEP, 1.26, 8);
      lit.drum(0, y + 0.12, 0, 1.35, 0.067, tint(AQUA, 1.6), 1.35, 8);
    }
    detail.ring(0, 11.419, 0, 2.9, 0.26, PEARL);
    gfx.floor('emblem', '', 0, 11.428, 0, 0, 3.8, 3.8, MILK);
  } else gfx.floor('emblem', '', 0, small ? 3.429 : 4.026, 0, -Math.PI / 2, 2, 2, small ? INK : MILK);
}

function training({ gfx, detail }: SceneKit) {
  for (const [i, d] of [10, 20, 35, 60, 90].entries()) {
    gfx.wall('word', d + ' M', -44, 1.25, -1.26 - d, 0, 1.15, 0.51, MILK);
    detail.box(-44, 2.27, -1.5 - d, 1.2, 0.15, 0.41, i < 3 ? AQUA : CORAL);
    detail.box(-20, 0.012, -d - 1.5, 43, 0.018, 0.12, PEARL);
  }
  gfx.wall('word', 'SLIDE', 20, 1.5, -8.97, 0, 2, 0.39);
  gfx.wall('wall', 'VAULT', 20, 0.55, -25.58, 0, 4, 0.78);
  for (const x of [34, 46])
    gfx.wall('wall', 'WALL RUN', x + (x === 34 ? 0.56 : -0.56), 4, -40, x === 34 ? Math.PI / 2 : -Math.PI / 2, 9, 2, MILK);
  // Firing lanes follow the target centres. Narrow the lines beyond
  // the specified distance so they never read as another target.
  for (let i = 0; i < 5; i++) {
    const x = -36 + i * 8,
      dist = [10, 20, 35, 60, 90][i];
    const col = i < 3 ? '#237c9d' : '#ce5327';
    const z = -1.5 - dist;
    for (const s of [-1, 1]) {
      detail.box(x + s * 3.823, 0.427, 5.978, 0.087, 0.019, 13.512, PEARL);
      detail.box(x + s * 3.816, 0.018, -49.98, 0.089, 0.014, 96.214, '#dd632e');
      detail.box(x + s * 3.401, 0.037, -1.47 - dist * 0.5, 0.135, 0.014, dist, '#e1ead9');
    }
    detail.box(x, 0.421, 1.88, 6.886, 0.017, 2.833, DEEP);
    detail.box(x, 0.436, 2.978, 6.863, 0.014, 0.195, col);
    gfx.floor('word', dist + ' M', x, 0.451, 1.736, 0, 5.314, 1.962, MILK);
    detail.ring(x, 0.047, z, 1.977, 0.169, col);
    detail.ring(x, 0.051, z, 2.205, 0.09, PEARL);
    detail.box(x, 0.035, z + 2.824, 5.111, 0.015, 0.112, DEEP);
    gfx.floor('word', dist + ' M', x, 0.063, z + 3.711, 0, 3.966, 1.142, DEEP);
    detail.box(x, 8.645, -108.87, 7.982, 4.902, 0.163, DEEP);
    detail.box(x, 6.37, -108.749, 7.447, 0.214, 0.143, i < 3 ? AQUA : CORAL);
    gfx.wall('number', '0' + (i + 1), x, 8.774, -108.742, 0, 3.56, 3.625, MILK);
  }
  for (const s of [-1, 1]) {
    const x = -20 + s * 12.23;
    detail.box(x, 0.794, -0.878, 21.334, 0.708, 0.07, DEEP);
    detail.box(x, 1.328, -0.844, 21.327, 0.115, 0.104, s < 0 ? CORAL : AQUA);
    gfx.wall('stripe', '', x, 0.791, -0.832, 0, 5.884, 0.573, PEARL);
    gfx.floor('title', s < 0 ? 'TARGETS' : 'RANGE', x, 0.441, 9.82, 0, 10.996, 2.66, s < 0 ? CORAL : AQUA);
  }
  for (const [x, z, rise, w, d] of [
    [-30, -18, 1.2, 4, 1],
    [-10, -28, 2.6, 1, 4],
    [-22, -45, 1.6, 6, 1],
    [-36, -70, 5, 6, 6],
  ]) {
    detail.box(x, 0.131, z, w + 0.113, 0.258, d + 0.11, DEEP);
    detail.box(x, rise - 0.132, z, w + 0.104, 0.241, d + 0.104, BLUE);
    if (w > 2) gfx.wall('stripe', '', x, rise * 0.535, z + d * 0.5 + 0.039, 0, w * 0.693, 0.412, DEEP);
  }
  for (const [n, z, h] of [
    [0, -70, 3],
    [1, -78.5, 3],
    [2, -88.5, 3],
  ]) {
    detail.box(40, h - 0.307, z, 6.125, 0.596, 4.119, n === 1 ? BLUE : CORAL);
    gfx.floor('number', '0' + (3 + n), 40, h + 0.026, z, 0, 2.832, 2.541, DEEP);
  }
  for (const z of [-32.472, -35.468]) {
    const h = z < -34 ? 2.4 : 1.5;
    detail.box(20, h - 0.176, z, 10.063, 0.31, 0.082, DEEP);
    gfx.wall('stripe', '', 20, h - 0.174, z + 0.054, 0, 4, 0.238, CORAL);
  }
  for (const x of [12, 28]) detail.box(x, 0.012, -20, 0.14, 0.012, 54, CORAL);
  for (const x of [36, 44]) detail.box(x, 0.012, -35, 0.14, 0.012, 34, '#e1f3ea');
  for (const [x, z, id] of [
    [20, 1, 1],
    [40, -18, 2],
  ]) {
    gfx.floor('number', '0' + id, x, 0.022, z, 0, 3, 3, MILK);
  }
  for (const z of [-3, -7, -21]) gfx.floor('ascent', '', 20, 0.026, z, 0, 2.8, 1.6, MILK);
  for (const z of [-34, -47]) gfx.floor('ascent', '', 40, 0.026, z, 0, 2.8, 1.6, MILK);
}

export function circuit(kit: SceneKit) {
  const id = kit.map.id;
  const [X, Z, H, cz] =
    id === 'arena'
      ? [50, 40, 14, 0]
      : id === 'crucible'
        ? [30, 17, 12, 0]
        : id === 'pulse'
          ? [16, 11, 7, 0]
          : [74, 74, 14, -35];
  stands(kit, X, Z, H, cz);
  technicalPanels(kit, X, Z);
  if (id === 'range') training(kit);
  else {
    lanes(kit, X, Z);
    hub(kit);
  }
}
