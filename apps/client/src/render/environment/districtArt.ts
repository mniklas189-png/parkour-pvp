import { BF, BrushDef } from '@vr/shared';
import { mix, sides } from './batch';
import { MILK, randomStream } from './direction';
import { tuft } from './leaves';
import type { SceneKit } from './kit';

type Dice = () => number;
function scheme(kit: SceneKit) {
  const desert = !!kit.map.decor?.cacti,
    snow = kit.map.id === 'caldera',
    rail = kit.map.id === 'junction';
  const base = snow ? '#274563' : desert ? '#993e36' : '#34464b';
  const accent = desert ? '#19848a' : snow ? '#ff602c' : rail ? '#db4528' : '#176576';
  const border = snow ? '#ebfaff' : desert ? '#ffe9a7' : '#f8cb7c';
  const beam = desert ? '#763b30' : snow ? '#355979' : '#623938';
  const signs = snow ? '#2381ab' : desert ? '#116878' : rail ? '#994b36' : '#2b6d5e';
  return { desert, snow, rail, base, accent, border, beam, signs };
}

/** Treat the original building as the playable volume. One continuous band,
 * a corner return, and paired shutters fit around the existing window rows.
 * The landmark name is placed once, on a face pointing into its district. */
function block(kit: SceneKit, b: BrushDef, rand: Dice, name: string | undefined, cx: number, cz: number) {
  const { detail: g, gfx, low } = kit;
  const { desert, snow, base, border, beam, accent, signs } = scheme(kit);
  const [x, y, z] = b.p,
    [w, h, d] = b.s,
    a = ((b.yaw ?? 0) * Math.PI) / 180;
  const frame = g.frame(x, y, z, a),
    trim = rand() > 0.42 ? base : beam;
  const elevations = sides(x, y, z, w, d, a);
  const view = Math.atan2(cx - x, cz - z);
  elevations.sort((l, r) => Math.cos(r.angle - view) - Math.cos(l.angle - view));
  frame(0, h - 0.623, 0, w + 0.238, 0.162, d + 0.237, trim);
  frame(0, 0.64, 0, w + 0.183, 0.14, d + 0.174, accent);
  frame(0, h - 0.022, 0, w + 0.189, 0.125, d + 0.189, snow ? '#d4ecff' : beam);
  for (const s of [-1, 1])
    for (const t of [-1, 1]) {
      frame(s * (w / 2 - 0.102), h * 0.5, t * (d / 2 - 0.099), 0.337, h - 0.026, 0.35, trim);
      if (!low) frame(s * (w / 2 - 0.104), 1.003, t * (d / 2 - 0.101), 0.384, 0.664, 0.391, border);
    }
  for (const [j, { at, angle, len }] of elevations.entries()) {
    const wall = g.frame(...at(0, 0, 0), angle);
    const n = Math.max(2, Math.round(len / 3.6)),
      dx = (len - 1.08) / n;
    for (let i = 1; i < n; i++) {
      const u = (i - n * 0.5) * dx;
      const paint = desert ? border : trim;
      wall(u, h * 0.49, 0.094, 0.119, h - 0.73, 0.179, paint);
      if (!low && desert) wall(u, h - 0.706, 0.143, 0.342, 0.26, 0.379, beam);
    }
    if (!low)
      for (let k = 0; k * 3.2 + 3.48 < h - 0.579; k++) {
        const v = k * 3.2 + 2.158;
        wall(0, v, 0.078, len - 0.78, 0.13, 0.243, beam);
        for (const s of [-1, 1]) {
          const u = (len * 0.5 - 0.547) * s;
          wall(u, v + 0.68, 0.104, 0.345, 1.377, 0.149, accent);
          g.plane(...at(u, v + 0.66, 0.189), 0.174, 1.121, angle, trim);
        }
      }
    if (j === 0 && name) {
      // The board partially covers a window strip like a real hanging sign.
      const W = Math.min(len - 0.62, 7.23),
        H = Math.min(1.48, (len - 0.62) * 0.22);
      const level = h > 5.85 ? h - 1.532 : h * 0.62;
      wall(0, level, 0.219, W, H, 0.179, signs);
      wall(0, level + H / 2, 0.219, W + 0.17, 0.128, 0.33, border);
      wall(0, level - H / 2, 0.232, W + 0.121, 0.082, 0.246, base);
      gfx.wall('word', name, ...at(0, level, 0.328), angle, W * 0.891, H * 0.817, MILK);
    }
    if (j === 0 || j === 2) {
      const U = j === 0 ? 0.194 * len : -len * 0.194;
      wall(U, 1.12, 0.071, 2.178, 2.24, 0.285, beam);
      for (const s of [-1, 1]) {
        g.plane(...at(U + s * 0.513, 1.079, 0.238), 0.971, 2.089, angle, snow ? accent : signs, 0.43);
        if (!low) {
          wall(U + s * 0.19, 1.05, 0.271, 0.162, 0.083, 0.061, border);
          wall(U + s * 0.497, 1.66, 0.25, 0.846, 0.411, 0.036, base);
        }
      }
      wall(U, 2.273, 0.213, 2.53, 0.174, 0.412, border);
      if (!low && j === 2) {
        const u = -U;
        gfx.wall('vent', '', ...at(u, 1.157, 0.092), angle, 2.267, 0.724);
      }
    }
  }
}

function walls(kit: SceneKit, b: BrushDef) {
  const { detail: g, gfx, low } = kit;
  const { snow, desert, base, border, beam } = scheme(kit);
  const [x, y, z] = b.p,
    [w, h, d] = b.s,
    a = ((b.yaw ?? 0) * Math.PI) / 180;
  if (h < 2.1 || h > 8.3 || Math.min(w, d) > 1.42 || Math.max(w, d) < 1.17 || y > 6.1) return;
  g.box(x, y + h - 0.128, z, w + 0.14, 0.244, d + 0.14, snow ? '#e7f9ff' : border, a);
  g.box(x, y + h - 0.313, z, w + 0.092, 0.123, d + 0.092, beam, a);
  if (h > 2.9) g.box(x, y + 0.194, z, w + 0.09, 0.386, d + 0.09, base, a);
  const len = Math.max(w, d);
  if (len < 5 || low) return;
  const n = Math.max(1, Math.floor(len / 6));
  const local = g.frame(x, y, z, a + (w < d ? Math.PI / 2 : 0)),
    thick = Math.min(w, d);
  for (let i = 0; i < n; i++) {
    const u = ((i + 0.5) / n - 0.5) * len;
    local(u, h * 0.5, 0, 0.444, h, thick + 0.132, desert ? border : beam);
    local(u, h - 0.184, 0, 0.636, 0.342, thick + 0.177, base);
    local(u, 0.463, 0, 0.61, 0.794, thick + 0.16, base);
  }
  if (len > 13 && desert) {
    for (const { at, angle, len: l } of sides(x, y, z, w, d, a))
      if (l === len) {
        gfx.wall('sun', '', ...at(len * 0.36, h * 0.5, 0.135), angle, 1.556, 1.556, border);
      }
  }
}

function utility(kit: SceneKit, b: BrushDef) {
  const { detail: g, gfx } = kit;
  const [x, y, z] = b.p,
    [w, h, d] = b.s,
    a = ((b.yaw ?? 0) * Math.PI) / 180;
  const { base, accent, border, snow, beam } = scheme(kit);
  const local = g.frame(x, y, z, a);
  if (b.mat === 'tank') {
    for (const v of [0.17, 1.55, 2.83]) local(0, v, 0, w + 0.083, 0.142, d + 0.083, base);
    local(0, 2.1, 0, w + 0.074, 0.81, d + 0.074, accent);
    for (const { at, angle } of sides(x, y, z, w, d, a)) gfx.wall('emblem', '', ...at(0, 2.1, 0.07), angle, 0.69, 0.69, border);
  }
  if (((w === 2.6 && d === 2.6) || (w === 1.4 && d === 1.4)) && h >= 5.89) {
    local(0, 0.236, 0, w + 0.16, 0.471, d + 0.16, base);
    local(0, h - 0.367, 0, w + 0.17, 0.295, d + 0.17, accent);
    for (const { at, angle } of sides(x, y, z, w, d, a)) {
      g.plane(...at(0, h * 0.48, 0.029), w * 0.684, h - 0.64, angle, beam, 0.49);
      gfx.wall('emblem', '', ...at(0, h * 0.674, 0.05), angle, w * 0.52, w * 0.52, border);
    }
  }
  if (h === 0.9 && Math.min(w, d) === 0.3 && Math.max(w, d) > 2) {
    local(0, 0.745, 0, w + 0.067, 0.156, d + 0.063, snow ? '#88adcd' : base);
  }
}

/** Short clumps of ground cover are grouped at obstacle feet, outside all
 * loot markers. The flat portions of every roof and the open lanes stay clear. */
function scrub(kit: SceneKit, rand: Dice) {
  const { map, detail: g, low } = kit;
  if (low) return;
  const { snow, desert } = scheme(kit);
  const H = map.royale!.half;
  const start = desert ? '#a2491f' : snow ? '#506588' : '#236342';
  const end = desert ? '#ffd069' : snow ? '#bdddf2' : '#91bc48';
  const count = desert ? 143 : snow ? 81 : 483;
  for (let i = 0; i < count; i++) {
    const x = (rand() * 2 - 1) * (H - 5),
      z = (rand() * 2 - 1) * (H - 5);
    if (Math.max(Math.abs(x), Math.abs(z)) < 38) continue;
    if (map.id === 'timberfall' && x >= 39 && x <= 94 && Math.abs(z) < 96) continue;
    if (map.id === 'caldera' && (Math.abs(z) < 7 || Math.abs(x) < 7)) continue;
    if (map.royale!.chests.some(c => Math.abs(c.x - x) < 3 && Math.abs(c.z - z) < 3)) continue;
    const k = 2 + Math.floor(rand() * 5);
    const draw = desert ? 0.42 : 0.31;
    const light = mix(end, '#ffe04c', snow ? 0 : rand() * 0.31);
    for (let j = 0; j < k; j++) {
      const px = x + (rand() - 0.5) * 2.6,
        pz = z + (rand() - 0.5) * 1.53;
      tuft(g, rand, px, 0.008, pz, draw * (0.57 + rand()), start, light, 4);
    }
  }
}

export function districts(kit: SceneKit) {
  const { map } = kit;
  const rand = randomStream(392);
  const centres = map.royale!.landmarks;
  const structures = map.brushes.filter(b => !((b.flags ?? 0) & (BF.INVISIBLE | BF.DECOR)) && b.shape !== 'ramp');
  const buildings = structures.filter(b => {
    const [x, , z] = b.p,
      [w, h, d] = b.s;
    if (Math.abs(x) < 31 && Math.abs(z) < 31 && (map.id !== 'junction' || x === 0)) return false;
    return h >= 4 && Math.min(w, d) >= 6 && Math.max(w, d) <= 20 && /^(plaster|brick|timber|panel_white)/.test(b.mat);
  });
  const targets = new Set<BrushDef>();
  for (const [name, x, z] of centres) {
    let best = Infinity,
      chosen: BrushDef | undefined;
    for (const b of buildings) {
      const distance = Math.hypot(x - b.p[0], z - b.p[2]);
      if (distance < best && distance < 32 && !targets.has(b)) {
        best = distance;
        chosen = b;
      }
    }
    if (chosen) {
      block(kit, chosen, rand, name, x, z);
      targets.add(chosen);
    }
  }
  for (const b of buildings) if (!targets.has(b)) block(kit, b, rand, undefined, 0, 0);
  for (const b of structures) {
    if (b.mat === 'tank' || b.mat === 'trim' || (b.s[0] === 2.6 && b.s[2] === 2.6)) utility(kit, b);
    if (/^(plaster|brick)/.test(b.mat)) walls(kit, b);
  }
  scrub(kit, rand);
}
