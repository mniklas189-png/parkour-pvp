import * as T from 'three';
import { Batch, mix, offset, Point, sides, tint } from './batch';
import { AQUA, CORAL, INK, MILK, randomStream, TAU } from './direction';
import type { SceneKit } from './kit';

/** Several independent depth planes of buildings. The far layer is painted
 * in aerial perspective, not clipped against the near fog distance. */
export function skyline({ map, low, distant: g }: SceneKit) {
  const id = map.id,
    night = id === 'afterglow' || id === 'switchback',
    urban = id === 'urban',
    highway = id === 'overpass';
  const compact = ['pulse', 'crucible'].includes(id);
  const sports = !night && !urban && !highway;
  const colour = night ? '#302963' : urban || highway ? '#454268' : '#3e6990';
  const swatch = night ? ['#ec4f96', '#ff9480', '#12bdff', '#6965ff'] : ['#ffc680', '#e1b5b2', '#8be4f3', '#ff9f87'];
  const rand = randomStream(654 + id.length * 101);
  const radius =
    id === 'switchback'
      ? 97
      : id === 'slipstream'
        ? 158
        : night
          ? 55
          : urban
            ? 106
            : highway
              ? 68
              : id === 'range'
                ? 155
                : compact
                  ? 72
                  : 112;
  const phase = night ? 0.11 : urban ? 0.4 : 0.9;

  for (let layer = 1; layer >= 0; layer--) {
    const n = layer ? 58 : sports ? 20 : 28;
    const r = radius * (layer ? 1.69 : 1);
    for (let i = 0; i < n; i++) {
      const a = (i * TAU) / n + phase + rand() * 0.035;
      const out = r * (0.92 + 0.19 * rand());
      const x = Math.sin(a) * out,
        z = Math.cos(a) * out - (id === 'range' ? 35 : 0);
      const w = ((r * TAU) / n) * (0.53 + rand() * 0.68),
        d = w * (0.6 + rand() * 0.47);
      const h =
        out * ((urban ? 0.28 : sports ? 0.12 : 0.144) + rand() ** 2 * (layer ? 0.36 : 0.465) + (i % 7 === 2 ? 0.16 : 0));
      const yaw = i % 3 === 0 ? a : 0;
      const fog = layer
        ? 0.59 + 0.18 * rand()
        : sports
          ? 0.38 + rand() * 0.16
          : night
            ? 0.035 + 0.21 * rand()
            : 0.14 + rand() * 0.2;
      const base = mix(colour, layer && night ? '#db6695' : map.theme.fog, fog);
      const ink = swatch[(i + 2) % swatch.length];
      const accent = mix(ink, map.theme.fog, fog * 0.8);
      const roof = tint(base, 1.19);
      const lit = mix(night ? '#ff8b89' : '#ffce98', map.theme.fog, fog * 0.65);
      const step = i % 5 === 1 || i % 7 === 3;
      const shape = (y: number, xSize: number, zSize: number, top: number, rich: boolean) => {
        for (const [side, { angle, at, len }] of sides(x, y, z, xSize, zSize, yaw).entries()) {
          if (Math.cos(angle) * z + Math.sin(angle) * x > Math.min(radius * 0.45, 35)) continue;
          const H = top - y;
          const wall = tint(base, side % 2 ? 0.69 : 1);
          g.plane(...at(0, H / 2, 0), len, H, angle, wall, 0.42);
          if (!rich) {
            const glow = layer ? tint(wall, 1.35) : accent;
            g.plane(...at(len * 0.42, H * 0.64, 0.049), len * 0.085, H * 0.68, angle, glow, 0.54);
            if (!low)
              for (let j = 1; j <= 4; j++) {
                g.plane(...at(-len * 0.08, H - j * 2.15, 0.048), len * 0.86, 0.64, angle, tint(wall, 1.23));
              }
            continue;
          }
          const b = side % 2 ? 1.65 : 2.2,
            levels = Math.min(19, Math.floor(top / b));
          const variant = (i + side) % 4;
          for (let j = 1; j < levels; j++) {
            const v = H - j * b;
            if (variant === 0 || j % 4 === 0) {
              g.plane(...at(0, v, 0.049), len * 0.96, 0.71, angle, tint(wall, 0.53));
            }
            if (low && j % 2 === 0) continue;
            const cells = variant === 1 ? 6 : 3;
            for (let k = 0; k < cells; k++) {
              const chance = rand();
              if (chance < (night ? 0.51 : 0.71)) continue;
              const u = ((k + 0.5 - cells / 2) * len) / (cells + 0.4);
              const win = chance > 0.92 ? lit : chance > 0.88 && night ? accent : tint(wall, night ? 2.16 : 1.55);
              g.plane(...at(u, v, 0.079), (len / (cells + 0.4)) * (0.45 + rand() * 0.42), 0.59, angle, win);
            }
          }
          if (variant === 2 || i % 7 === 2) {
            g.plane(...at(-len * 0.392, H * 0.68, 0.086), 0.22, H * 0.63, angle, accent, 0.45);
            g.plane(...at(-len * 0.336, H * 0.76, 0.086), 0.11, H * 0.47, angle, accent, 0.45);
          }
          if (i % 3 === 0) g.plane(...at(0, H - 0.73, 0.086), len - 0.05, 0.34, angle, accent, 0.7);
          if (variant === 3 && !low)
            for (const s of [-1, 1]) {
              g.plane(...at(s * len * 0.42, H * 0.5, 0.087), 0.3, H, angle, tint(wall, 1.5));
            }
        }
        g.box(x, top - 0.24, z, xSize + 0.15, 0.48, zSize + 0.15, roof, yaw);
      };
      shape(-25, w, d, step ? h * 0.85 : h, !layer);
      if (step) shape(h * 0.85, w * 0.72, d * 0.91, h, false);
      if (layer) continue;
      if (i % 2 === 0) g.box(x, h + 0.78, z, w * 0.45, 1.56, d * 0.72, tint(base, 0.83), yaw);
      if (i % 3 !== 2) {
        const tip = h + 5 + rand() * 12;
        g.rod([x, h, z], [x, tip, z], w * 0.026, base, 0.058, 4);
        g.box(x, tip, z, 0.32, 0.6, 0.32, tint(ink, 1.54));
        if (i % 3 === 1) g.box(x + 1.4, h + 1.78, z, 0.15, 4, 0.15, roof);
      }
    }
  }
  // Opposed, raked pylons, like the two strokes of the V. Visible between
  // roof canopies from mid or looking along the streets.
  const accents = night ? ['#f24492', AQUA] : [CORAL, '#fcbd72'];
  for (const s of [-1, 1]) {
    const a = phase + s * (night ? 0.31 : 1.24);
    const x = Math.sin(a) * radius * 1.22,
      z = Math.cos(a) * radius * 1.22;
    const k = radius / 100,
      base = mix(colour, map.theme.fog, sports ? 0.52 : 0.32);
    const p = (u: number, v: number, t: number): Point => offset(x, 0, z, a, u * k, v * k, t * k);
    for (const f of [-1, 1]) {
      g.rod(p(1.7 * f, -13, 0), p(10 * f, 74 + f * 7, 0), 8 * k, base, 3.8 * k, 4, true);
      g.rod(p(1.7 * f, -13, -5.7), p(10 * f, 74 + f * 7, -2.8), 0.64 * k, mix(accents[f > 0 ? 1 : 0], base, 0.41), 0.24 * k, 4);
      g.rod(p(10 * f, 74 + f * 7, 0), p(10 * f, 87 + f * 7, 0), 0.3 * k, base, 0.06 * k, 4);
      g.box(...p(10 * f, 87 + f * 7, 0), 0.5 * k, 0.7 * k, 0.5 * k, '#fb7357');
    }
    g.box(...p(0, 49, 0), 17 * k, 3 * k, 5 * k, tint(base, 0.8), a);
    g.box(...p(0, 50.7, 0), 18 * k, 0.4 * k, 5.5 * k, tint(base, 1.7), a);
  }
}

/** Train on the far side of the invisible match boundary. Its silhouette
 * never crosses the playable space. It holds still with reduced motion. */
export function express(kit: SceneKit, z: number, height?: number) {
  const { detail, lit, low } = kit;
  const group = new T.Group();
  const sign = Math.sign(z),
    y = height ?? (sign > 0 ? 5.3 : 8.6);
  detail.box(0, y - 0.65, z, 176, 1.2, 4.7, INK);
  detail.box(0, y - 0.2, z, 176, 0.25, 4.89, '#8e9ba8');
  lit.box(0, y - 0.72, z, 176, 0.095, 4.78, sign > 0 ? AQUA : '#ff5684');
  for (let i = -5; i <= 5; i++) {
    const x = i * 15;
    detail.box(x, y / 2 - 13, z, 1.7, 23 + y, 2.4, '#352a5a');
    for (const d of [-1, 1]) detail.rod([x, y - 6, z], [x + d * 4.6, y - 1.1, z], 0.41, '#4e4c78', 0.47, 4);
  }
  if (low) return;
  // A single mesh for both the carriages and their emissive windows.
  const train = new Batch();
  const color = sign > 0 ? '#16aaa9' : '#ff5b56';
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 11.8;
    train.box(x, 1.62, 0, 11.38, 2.58, 2.97, '#a2afd0', 0, 0.47);
    train.box(x, 1.95, 0, 11.42, 1.43, 3.014, '#24274e');
    train.box(x, 2.99, 0, 11.14, 0.28, 2.66, color);
    train.box(x, 0.4, 0, 10.06, 0.78, 2.41, INK);
    train.box(x, 1, 0, 11.43, 0.22, 3.04, color);
    for (let j = -4; j <= 4; j++) {
      if (Math.abs(j) === 3) train.box(x + j * 1.18, 1.65, 0, 1.12, 2.52, 3.062, color);
      train.box(x + j * 1.18, 1.94, 0, 0.92, 0.99, 3.096, j % 3 ? '#ffc797' : '#a4e7fa', 0, 0.37);
    }
    for (const d of [-1, 1]) train.box(x + d * 5.73, 1.21, 0.93, 0.1, 0.15, 0.41, '#ffe390');
  }
  train.add(group, 'Skyline express', 'lit');
  kit.motion.push(t => {
    group.position.x = sign * (((t * 9 + 91 + (sign > 0 ? 36 : 0)) % 190) - 95);
  });
  group.position.set(sign * 19, y, z);
  kit.group.add(group);
}

export function terminal(kit: SceneKit) {
  const { detail, lit, gfx } = kit;
  skyline(kit);
  detail.box(0, -29, 0, 320, 1, 320, '#363962');
  for (const s of [-1, 1]) {
    express(kit, s * 30);
    const color = s < 0 ? '#ff438a' : '#55e4f6';
    const yaw = (-s * Math.PI) / 2;
    const at = (u: number, v: number, d: number) => offset(s * 32, 0, 0, yaw, u, v, d);
    for (let j = -3; j <= 3; j++) {
      const u = j * 6;
      detail.rod(at(u, 4, -3.3), at(u, 15.2, -2.1), 0.34, INK, 0.18, 4);
      lit.rod(at(u, 6, -3), at(u, 14, -1.7), 0.079, color, 0.075, 4);
      if (j === 3) continue;
      // Curved luminous station arch in five extrusions.
      const p = (x: number, t: number) => at(x, 12 + Math.sin(t * 2.7) * 2, -12 + 11 * t);
      for (let k = 0; k < 6; k++) {
        const a = k / 6,
          b = (k + 1) / 6;
        detail.face([p(u, a), p(u + 6, a), p(u + 6, b), p(u, b)], k % 2 ? '#6375a9' : '#4c4882');
        detail.rod(p(u, a), p(u, b), 0.21, INK, 0.21, 4);
      }
      lit.rod(p(u, 1), p(u + 6, 1), 0.133, tint(color, 2.3), 0.133, 6);
      if (Math.abs(j + 0.5) > 1.5)
        gfx.wall('poster', s < 0 ? 'TRANSIT' : 'SKYLINE', ...at(u + 3, 4, 0.044), yaw, 2.7, 2.8, s < 0 ? CORAL : AQUA);
    }
    detail.box(...at(0, 9.3, -1.2), 16, 2.82, 0.47, INK, yaw);
    gfx.wall('route', s < 0 ? '01 WESTBOUND' : '02 EASTBOUND', ...at(0, 9.3, -0.93), yaw, 13.4, 2.67, color);
    lit.box(...at(0, 7.99, -0.92), 16, 0.052, 0.11, tint(color, 2), yaw);
    for (const d of [-1, 1]) {
      gfx.wall('number', s < 0 ? '01' : '02', s * 14, 2.35, d * 8.92, d > 0 ? Math.PI : 0, 2.41, 2.41, color);
      gfx.floor('stripe', '', s * 10, 4.036, d * 12, Math.PI / 2, 2.75, 0.91, MILK);
      detail.box(s * 20, 0.017, d * 5.65, 21.8, 0.019, 0.17, color);
      lit.box(s * 12.8, 0.017, d * 6.17, 10, 0.019, 0.09, color);
    }
    detail.plane(0, 2.18, s * 5.785, 3.75, 3.33, s > 0 ? 0 : Math.PI, INK);
    gfx.wall('emblem', '', 0, 2.19, s * 5.809, s > 0 ? 0 : Math.PI, 2.12, 2.12, color);
    gfx.wall('title', 'AFTERGLOW', 0, 1.96, s * 4.204, s > 0 ? Math.PI : 0, 3.66, 0.84, color);
    gfx.floor('stripe', '', 0, 0.027, s * 20.52, 0, 9, 1.14, color);
    for (const d of [-1, 1]) {
      // Rails set into the two platform decks.
      detail.box(0, 4.017, s * 12 + d * 0.64, 38, 0.016, 0.096, INK);
      lit.box(0, 4.029, s * 12 + d * 0.64, 38, 0.016, 0.031, AQUA);
    }
  }
  for (const z of [-2.32, 2.32]) gfx.floor('sweep', '', 0, 5.225, z, 0, 3, 1.26, INK);
  detail.ring(0, 0.028, 0, 3, 0.1, '#c7ccf0');
}
