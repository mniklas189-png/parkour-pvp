import { BF, BrushDef, MapDef } from '@vr/shared';
import { offset, Point, sides, tint } from './batch';
import { AQUA, CORAL, INK, MILK } from './direction';
import type { SceneKit } from './kit';
import { CHEST_SCALE } from './supplies';

const halfPi = Math.PI / 2;
const rail = (b: BrushDef) => b.mat === 'rail' && (b.flags ?? 0) & BF.BULLET_PASS;
export const stadium = (id: string) => ['arena', 'crucible', 'pulse', 'range'].includes(id);

/** Replace only visual proxies. Collision, weapon traces and movement continue
 * to use the exact solid or bullet-pass brush in the shared world. */
export function customVisual(map: MapDef, b: BrushDef) {
  if (rail(b)) return true;
  if (map.id === 'riptide' && (b.mat === 'lagoon' || b.mat === 'reef' || (b.mat === 'wood' && Math.abs(b.p[0]) === 37)))
    return true;
  if (map.id === 'timberfall' && b.mat === 'wood' && (b.s[0] === 9 || b.s[2] === 9) && b.s[1] === 1.1) return true;
  if (map.royale && b.shape !== 'ramp' && (b.mat === 'reef' || b.mat === 'ice')) return true;
  if (b.mat === 'wood' && b.s[0] === 0.35 && b.s[2] === 0.35 && ['urban', 'sunfall', 'solstice'].includes(map.id)) return true;
  if (!((b.flags ?? 0) & BF.DECOR)) return false;
  if (map.id === 'industrial' && (b.mat === 'paint_yellow' || (b.mat.startsWith('neon_') && Math.min(b.s[0], b.s[2]) > 1.3)))
    return true;
  if (map.id === 'urban') {
    const [x, , z] = b.p;
    if (b.mat === 'paint_yellow' || b.mat === 'rail') return true;
    if (
      b.mat.startsWith('neon_') &&
      ((x === 0 && z === -26) || x === 47 || x === 49.78 || (x === -4 && z === 38) || x === -12.05)
    )
      return true;
    if (b.mat === 'window_cool' && x === -4 && z > 35) return true;
  }
  if (map.id === 'sunfall' && (Math.abs(b.p[2]) > 30 || b.mat.startsWith('neon_'))) return true;
  if (map.royale && b.mat.startsWith('neon_') && Math.min(b.s[0], b.s[2]) >= 1) return true;
  if (map.id === 'solstice' && b.mat.startsWith('window_')) return true;
  if (map.id === 'afterglow' && Math.abs(b.p[2]) > 26) return true;
  if ((b.mat === 'neon_pad' && !map.trial?.difficulty) || b.mat === 'foliage') return true;
  if (b.mat.startsWith('neon_') && (stadium(map.id) || map.court)) return true;
  return false;
}

function pad({ lit, gfx, detail }: SceneKit, b: BrushDef) {
  const [x, y, z] = b.p;
  const [dx, dz] = b.padDir ?? [0, 0];
  const aim = Math.hypot(dx, dz) > 0.25;
  const yaw = aim ? Math.atan2(-dx, -dz) : 0;
  // The actual pad is square even when the boost is diagonal.
  const scale = 2.38 / (Math.abs(Math.sin(yaw)) + Math.abs(Math.cos(yaw)));
  gfx.floor(aim ? 'boost' : 'lift', '', x, y + 0.273, z, yaw, scale, scale, AQUA);
  for (const { at, angle } of sides(x, y, z, 2.4, 2.4)) {
    detail.box(...at(0, 0.1, 0.005), 2.38, 0.19, 0.026, INK, angle);
    lit.plane(...at(0, 0.13, 0.025), 1.65, 0.066, angle, tint(AQUA, 2));
    for (const s of [-1, 1]) lit.plane(...at(s * 1.04, 0.13, 0.025), 0.18, 0.066, angle, CORAL);
  }
}

function ramp({ detail, gfx, map }: SceneKit, b: BrushDef) {
  const [x, y, z] = b.p,
    [w, h, d] = b.s,
    yaw = ((b.yaw ?? 0) * Math.PI) / 180;
  if (w < 1.4 || d < 2.1 || h < 0.75 || w > 16 || b.mat === 'reef') return;
  const tech = stadium(map.id) || map.id === 'orbit' || map.id === 'afterglow';
  const col =
    map.id === 'afterglow' || map.id === 'orbit'
      ? x < 0
        ? '#ef417e'
        : '#1ed6fe'
      : tech
        ? x < -0.2
          ? CORAL
          : x > 0.2
            ? '#0c86c7'
            : '#f6ac35'
        : b.mat === 'timber' || b.mat === 'wood'
          ? '#743e26'
          : '#fff0bd';
  const p = (a: number, t: number): Point => offset(x, y, z, yaw, a, h * t + 0.025, (t - 0.5) * d);
  for (const s of [-1, 1]) {
    const u = s * (w / 2 - 0.095),
      v = u - s * Math.min(0.18, w * 0.047);
    detail.face([p(u, 0.025), p(u, 0.975), p(v, 0.975), p(v, 0.025)], col);
    if (tech) {
      // Finite segments reveal the grade, even viewed almost edge-on.
      for (let k = 0; k < 8; k++) {
        const f = 0.07 + k * 0.12;
        detail.face([p(v, f), p(v, f + 0.065), p(v - s * 0.13, f + 0.065), p(v - s * 0.13, f)], INK);
      }
    }
  }
  if (!tech) return;
  const size = Math.min(1.7, w * 0.48, d * 0.39);
  gfx.floor('ascent', '', ...p(0, 0.45), yaw + Math.PI, size, size, col, (h / d) * size);
}

function railing({ detail, lit, map }: SceneKit, b: BrushDef) {
  const [x, y, z] = b.p,
    [w, h, d] = b.s;
  const a = ((b.yaw ?? 0) * Math.PI) / 180 + (w < d ? halfPi : 0),
    len = Math.max(w, d);
  const post = detail.frame(x, y, z, a),
    n = Math.ceil(len / 2.5);
  const colour = map.id === 'industrial' || map.id === 'hoist' ? '#f6b13b' : '#9eb6bd';
  post(0, h - 0.06, 0, len, 0.12, 0.12, colour);
  post(0, h * 0.5, 0, len, 0.053, 0.08, INK);
  post(0, 0.06, 0, len, 0.12, 0.12, INK);
  for (let i = 0; i <= n; i++) {
    const u = (i / n - 0.5) * (len - 0.1);
    post(u, h / 2, 0, 0.1, h, 0.11, INK);
    if (!i || i === n) lit.box(...offset(x, y, z, a, u, h - 0.22, 0), 0.108, 0.1, 0.12, colour, a);
  }
}

function freight({ detail, gfx, low }: SceneKit, b: BrushDef, yaw: number) {
  const [x, y, z] = b.p,
    [w, h, d] = b.s,
    frame = detail.frame(x, y, z, yaw);
  const steel = '#354558',
    edge = '#aaafad';
  for (const top of [0.08, h - 0.08]) frame(0, top, 0, w + 0.058, 0.13, d + 0.052, steel);
  for (const s of [-1, 1])
    for (const t of [-1, 1]) {
      frame((w / 2 - 0.048) * s, h / 2, (d / 2 - 0.048) * t, 0.163, h, 0.163, steel);
      if (!low) for (const v of [0.12, h - 0.12]) frame((w / 2 - 0.048) * s, v, (d / 2 - 0.048) * t, 0.182, 0.205, 0.182, edge);
    }
  for (const { at, angle, len } of sides(x, y, z, w, d, yaw)) {
    if (len > 3) {
      gfx.wall('freight', '', ...at(0, h * 0.5, 0.037), angle, w * 0.53, 0.76);
      if (!low) gfx.wall('stripe', '', ...at(w * 0.338, h - 0.32, 0.037), angle, 1.08, 0.22, MILK);
    } else {
      detail.plane(...at(0, h / 2, 0.033), 0.044, h - 0.25, angle, steel);
      for (const s of [-1, 1]) {
        const u = s * len * 0.16;
        detail.box(...at(u, h / 2, 0.031), 0.055, h - 0.24, 0.056, edge, angle);
        detail.box(...at(u + 0.09 * s, 0.8, 0.059), 0.31, 0.064, 0.043, steel, angle);
      }
    }
  }
}

function crate({ detail, gfx, low }: SceneKit, b: BrushDef, yaw: number) {
  const [x, y, z] = b.p,
    [w, h, d] = b.s;
  if (Math.min(w, h, d) < 0.65) return;
  // Steel corner protectors, a label and a dark shoe keep this cover distinct
  // from the rounded, illuminated, hinged cases a runner can actually open.
  const frame = detail.frame(x, y, z, yaw);
  frame(0, 0.052, 0, w + 0.033, 0.104, d + 0.033, '#543936');
  for (const { at, len, angle } of sides(x, y, z, w, d, yaw)) {
    if (!low)
      for (const s of [-1, 1]) {
        detail.plane(...at(s * (len * 0.5 - 0.093), h - 0.072, 0.029), 0.181, 0.14, angle, '#574448');
        detail.plane(...at(s * (len * 0.5 - 0.093), h - 0.065, 0.033), 0.048, 0.05, angle, '#ccb78e');
      }
    gfx.wall('emblem', '', ...at(len * 0.26, h * 0.71, 0.028), angle, 0.175, 0.175, '#ffdca2');
  }
}

export function fittings(kit: SceneKit, supplies: readonly number[]) {
  const { map, gfx } = kit;
  for (const b of map.brushes) {
    if ((b.flags ?? 0) & (BF.INVISIBLE | BF.DECOR)) continue;
    const yaw = ((b.yaw ?? 0) * Math.PI) / 180;
    if ((b.flags ?? 0) & BF.JUMPPAD) {
      if (!map.trial?.difficulty) pad(kit, b);
    } else if (b.shape === 'ramp') ramp(kit, b);
    else if (rail(b)) railing(kit, b);
    else if (b.mat.startsWith('container_') && b.s[0] >= 3) freight(kit, b, yaw);
    else if (b.mat.startsWith('crate')) crate(kit, b, yaw);
  }
  if (map.royale) {
    for (const [i, { x, y, z, gold }] of map.royale.chests.entries()) {
      const yaw = supplies[i],
        k = gold ? CHEST_SCALE.gold : CHEST_SCALE.common;
      // A dark sole grounds the case on elevated roofs and on the Low preset.
      const at = (u: number, v: number) => offset(x, y, z, yaw, u * k, 0.027, v * k);
      kit.detail.face([at(-0.829, 0.571), at(0.829, 0.571), at(0.829, -0.571), at(-0.829, -0.571)], '#423243');
      gfx.floor('pallet', '', x, y + 0.042, z, yaw, 2.68 * k, 2.05 * k, gold ? '#ffbb3c' : MILK);
    }
  }
}
