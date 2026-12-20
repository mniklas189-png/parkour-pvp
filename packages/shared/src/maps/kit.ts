import { BrushDef, BF } from '../physics/brush';

/**
 * Level-design kit: small composable builders that output brushes.
 * Everything is authored on a 0.5m grid with y = bottom of the brush.
 */
export type B = BrushDef[];

export const box = (x: number, y: number, z: number, w: number, h: number, d: number, mat: string, flags = 0, yaw = 0): BrushDef =>
  ({ p: [x, y, z], s: [w, h, d], mat, flags: flags || undefined, yaw: yaw || undefined });

export const ramp = (x: number, y: number, z: number, w: number, h: number, d: number, yaw: number, mat: string, flags = 0): BrushDef =>
  ({ shape: 'ramp', p: [x, y, z], s: [w, h, d], yaw, mat, flags: flags || undefined });

export const decor = (x: number, y: number, z: number, w: number, h: number, d: number, mat: string, yaw = 0): BrushDef =>
  box(x, y, z, w, h, d, mat, BF.DECOR, yaw);

/** Invisible player-only wall (map boundary). */
export const clip = (x: number, y: number, z: number, w: number, h: number, d: number): BrushDef =>
  box(x, y, z, w, h, d, 'clip', BF.PLAYER_CLIP | BF.INVISIBLE | BF.NO_WALLRUN);

export const pad = (x: number, y: number, z: number, strength = 15, dir?: [number, number], mat = 'pad'): B => [
  { p: [x, y, z], s: [2.4, 0.25, 2.4], mat, flags: BF.JUMPPAD | BF.NO_WALLRUN, pad: strength, padDir: dir },
  decor(x, y + 0.25, z, 1.4, 0.02, 1.4, 'neon_pad'),
];

/** Straight staircase rising along +Z (local), rotated by yaw around its start point. */
export function stairs(x: number, y: number, z: number, w: number, rise: number, run: number, steps: number, yaw: number, mat: string): B {
  const out: B = [];
  const r = (yaw * Math.PI) / 180;
  const c = Math.cos(r), s = Math.sin(r);
  for (let i = 0; i < steps; i++) {
    const lz = run * i + run / 2;
    const px = x + lz * s, pz = z + lz * c;
    out.push(box(px, y, pz, w, rise * (i + 1), run, mat, BF.NO_WALLRUN, yaw));
  }
  return out;
}

/**
 * A wall segment along X or Z with rectangular openings (doors/windows).
 * axis 'x': wall runs from x0..x1 at z=c. axis 'z': runs z0..z1 at x=c.
 */
export function wall(axis: 'x' | 'z', a0: number, a1: number, c: number, y: number, h: number, t: number, mat: string,
  openings: { at: number; w: number; y0?: number; y1?: number }[] = [], flags = 0): B {
  const out: B = [];
  const mk = (s0: number, s1: number, yy: number, hh: number) => {
    if (s1 - s0 < 0.01 || hh < 0.01) return;
    const mid = (s0 + s1) / 2, len = s1 - s0;
    out.push(axis === 'x' ? box(mid, yy, c, len, hh, t, mat, flags) : box(c, yy, mid, t, hh, len, mat, flags));
  };
  const ops = [...openings].sort((p, q) => p.at - q.at);
  let cur = a0;
  for (const o of ops) {
    const s0 = o.at - o.w / 2, s1 = o.at + o.w / 2;
    mk(cur, s0, y, h);
    const oy0 = o.y0 ?? 0, oy1 = o.y1 ?? Math.min(h, 2.6);
    mk(s0, s1, y, oy0); // below window
    mk(s0, s1, y + oy1, h - oy1); // lintel
    cur = s1;
  }
  mk(cur, a1, y, h);
  return out;
}

/**
 * Solid building block with architectural detailing: plinth, storey bands, window bands with
 * sills & lintels, pilasters on long facades, cornice and parapet coping. Detail brushes are
 * decorative (no collision) so the gameplay silhouette stays a clean, predictable box.
 */
export function tower(x: number, z: number, w: number, d: number, h: number, mat: string, opts: {
  parapet?: number; trim?: string; windows?: string; roof?: string; bands?: number; y?: number; detail?: boolean;
} = {}): B {
  const y = opts.y ?? 0;
  const out: B = [box(x, y, z, w, h, d, mat)];
  const roof = opts.roof ?? 'roof';
  out.push(box(x, y + h, z, w - 0.6, 0.1, d - 0.6, roof, BF.NO_WALLRUN));
  const p = opts.parapet ?? 0.9;
  const trim = opts.trim ?? 'trim';
  const detail = opts.detail !== false;
  if (p > 0) {
    out.push(box(x, y + h, z - d / 2 + 0.15, w, p, 0.3, trim));
    out.push(box(x, y + h, z + d / 2 - 0.15, w, p, 0.3, trim));
    out.push(box(x - w / 2 + 0.15, y + h, z, 0.3, p, d - 0.6, trim));
    out.push(box(x + w / 2 - 0.15, y + h, z, 0.3, p, d - 0.6, trim));
    if (detail) {
      // coping on top of the parapet
      out.push(decor(x, y + h + p, z - d / 2 + 0.15, w + 0.1, 0.06, 0.42, 'trim_dark'), decor(x, y + h + p, z + d / 2 - 0.15, w + 0.1, 0.06, 0.42, 'trim_dark'));
      out.push(decor(x - w / 2 + 0.15, y + h + p, z, 0.42, 0.06, d - 0.6, 'trim_dark'), decor(x + w / 2 - 0.15, y + h + p, z, 0.42, 0.06, d - 0.6, 'trim_dark'));
    }
  }
  if (detail && h >= 3) {
    // plinth (darker base course) and cornice
    out.push(decor(x, y, z, w + 0.16, 0.7, d + 0.16, 'concrete_dark'));
    out.push(decor(x, y + h - 0.45, z, w + 0.24, 0.3, d + 0.24, trim));
    // storey bands
    for (let sy = y + 3.6; sy < y + h - 1.2; sy += 3.2) out.push(decor(x, sy - 0.12, z, w + 0.08, 0.12, d + 0.08, trim));
    // pilasters every ~7 m along long facades
    const pil = (len: number, along: 'x' | 'z') => {
      const n = Math.floor(len / 7);
      for (let i = 1; i < n; i++) {
        const t = -len / 2 + (len * i) / n;
        if (along === 'x') { out.push(decor(x + t, y + 0.7, z - d / 2 - 0.06, 0.45, h - 1.2, 0.12, trim), decor(x + t, y + 0.7, z + d / 2 + 0.06, 0.45, h - 1.2, 0.12, trim)); }
        else { out.push(decor(x - w / 2 - 0.06, y + 0.7, z + t, 0.12, h - 1.2, 0.45, trim), decor(x + w / 2 + 0.06, y + 0.7, z + t, 0.12, h - 1.2, 0.45, trim)); }
      }
    };
    if (w >= 14) pil(w, 'x');
    if (d >= 14) pil(d, 'z');
  }
  if (opts.windows) {
    const bands = opts.bands ?? Math.max(1, Math.floor((h - 2) / 3.2));
    for (let i = 0; i < bands; i++) {
      const wy = y + 2.2 + i * 3.2;
      if (wy + 1.3 > y + h - 0.6) break;
      out.push(decor(x, wy, z - d / 2 - 0.03, w - 1.2, 1.3, 0.06, opts.windows));
      out.push(decor(x, wy, z + d / 2 + 0.03, w - 1.2, 1.3, 0.06, opts.windows));
      out.push(decor(x - w / 2 - 0.03, wy, z, 0.06, 1.3, d - 1.2, opts.windows));
      out.push(decor(x + w / 2 + 0.03, wy, z, 0.06, 1.3, d - 1.2, opts.windows));
      if (detail) {
        // sills below and lintels above each window band
        out.push(decor(x, wy - 0.1, z - d / 2 - 0.08, w - 1.0, 0.1, 0.16, 'trim'), decor(x, wy - 0.1, z + d / 2 + 0.08, w - 1.0, 0.1, 0.16, 'trim'));
        out.push(decor(x - w / 2 - 0.08, wy - 0.1, z, 0.16, 0.1, d - 1.0, 'trim'), decor(x + w / 2 + 0.08, wy - 0.1, z, 0.16, 0.1, d - 1.0, 'trim'));
        out.push(decor(x, wy + 1.3, z - d / 2 - 0.05, w - 1.1, 0.08, 0.1, 'trim_dark'), decor(x, wy + 1.3, z + d / 2 + 0.05, w - 1.1, 0.08, 0.1, 'trim_dark'));
        out.push(decor(x - w / 2 - 0.05, wy + 1.3, z, 0.1, 0.08, d - 1.1, 'trim_dark'), decor(x + w / 2 + 0.05, wy + 1.3, z, 0.1, 0.08, d - 1.1, 'trim_dark'));
      }
    }
  }
  return out;
}

/** Elevated walkway between two points along an axis, with railings and support legs to the ground. */
export function catwalk(axis: 'x' | 'z', a0: number, a1: number, c: number, y: number, w: number, opts: {
  mat?: string; rail?: boolean; legs?: number; legMat?: string; groundY?: number; railSides?: ('a' | 'b')[];
} = {}): B {
  const mat = opts.mat ?? 'grate';
  const len = a1 - a0, mid = (a0 + a1) / 2;
  const out: B = [];
  const t = 0.2;
  out.push(axis === 'x' ? box(mid, y - t, c, len, t, w, mat, BF.NO_WALLRUN) : box(c, y - t, mid, w, t, len, mat, BF.NO_WALLRUN));
  if (opts.rail !== false) {
    const sides = opts.railSides ?? ['a', 'b'];
    for (const sd of sides) {
      const off = (sd === 'a' ? -1 : 1) * (w / 2 - 0.05);
      out.push(axis === 'x' ? box(mid, y, c + off, len, 1.0, 0.1, 'rail', BF.BULLET_PASS) : box(c + off, y, mid, 0.1, 1.0, len, 'rail', BF.BULLET_PASS));
    }
  }
  const legs = opts.legs ?? Math.max(2, Math.ceil(len / 8) + 1);
  const gy = opts.groundY ?? 0;
  if (legs > 0 && y - t - gy > 0.1) {
    for (let i = 0; i < legs; i++) {
      const a = a0 + 0.3 + ((len - 0.6) * i) / (legs - 1);
      for (const sd of [-1, 1]) {
        const off = sd * (w / 2 - 0.15);
        out.push(axis === 'x' ? box(a, gy, c + off, 0.25, y - t - gy, 0.25, opts.legMat ?? 'metal_dark', BF.NO_WALLRUN)
          : box(c + off, gy, a, 0.25, y - t - gy, 0.25, opts.legMat ?? 'metal_dark', BF.NO_WALLRUN));
      }
    }
  }
  return out;
}

/** Shipping container (6 x 2.6 x 2.4). Long axis along X when yaw=0. */
export function container(x: number, y: number, z: number, yaw: number, mat: string): B {
  return [
    box(x, y, z, 6, 2.6, 2.4, mat, 0, yaw),
    decor(x, y + 2.6, z, 5.6, 0.04, 2.0, mat + '_roof', yaw),
  ];
}

export function crate(x: number, y: number, z: number, s = 1.2, mat = 'crate', yaw = 0): BrushDef {
  return box(x, y, z, s, s, s, mat, BF.NO_WALLRUN, yaw);
}

/** Thin emissive strip (decor). */
export const strip = (x: number, y: number, z: number, w: number, h: number, d: number, mat = 'neon_a'): BrushDef => decor(x, y, z, w, h, d, mat);

/** Mirror a list of brushes across X=0 and Z=0 (point symmetry), for symmetric arena layouts. */
export function mirrorXZ(bs: B): B {
  return bs.map((b) => ({ ...b, p: [-b.p[0], b.p[1], -b.p[2]] as [number, number, number], padDir: b.padDir && [-b.padDir[0], -b.padDir[1]], yaw: ((b.yaw ?? 0) + 180) % 360 }));
}
export function mirrorX(bs: B): B {
  return bs.map((b) => ({ ...b, p: [-b.p[0], b.p[1], b.p[2]] as [number, number, number], padDir: b.padDir && [-b.padDir[0], b.padDir[1]], yaw: b.yaw ? -b.yaw : (b.shape === 'ramp' ? 0 : undefined) }));
}

/** Street lamp: post + arm + emissive head. `dir` points the arm (+x, -x, +z, -z). */
export function lamp(x: number, y: number, z: number, dir: 'x' | '-x' | 'z' | '-z', h = 5): B {
  const ax = dir === 'x' ? 1 : dir === '-x' ? -1 : 0, az = dir === 'z' ? 1 : dir === '-z' ? -1 : 0;
  return [
    box(x, y, z, 0.18, h, 0.18, 'metal_dark', BF.NO_WALLRUN),
    decor(x + ax * 0.6, y + h - 0.12, z + az * 0.6, ax ? 1.2 : 0.12, 0.12, az ? 1.2 : 0.12, 'metal_dark'),
    decor(x + ax * 1.05, y + h - 0.27, z + az * 1.05, 0.42, 0.15, 0.42, 'lamp'),
  ];
}

/**
 * Parked car: a Blender model (sedan / hatchback / SUV, picked from the position) with invisible
 * collision boxes fitted to it. Long axis along X at yaw 0. `mat` is the paint colour.
 * Dimensions match art/blender/cars.py.
 */
export const CAR_DIMS = {
  //       length, width, body top, cabin length, cabin centre (x), roof
  sedan: { L: 4.5, W: 1.84, belt: 0.98, cabL: 1.6, cabX: -0.34, roof: 1.44 },
  hatch: { L: 4.0, W: 1.8, belt: 0.98, cabL: 2.08, cabX: -0.74, roof: 1.5 },
  suv: { L: 4.6, W: 1.94, belt: 1.12, cabL: 2.4, cabX: -0.79, roof: 1.78 },
};
export function car(x: number, y: number, z: number, yaw: number, mat: string): B {
  const kinds = ['sedan', 'hatch', 'suv'] as const;
  const kind = kinds[Math.abs(Math.round(x * 7 + z * 13)) % 3];
  const D = CAR_DIMS[kind];
  const r = (yaw * Math.PI) / 180;
  const ox = Math.cos(r) * D.cabX, oz = -Math.sin(r) * D.cabX;
  const f = BF.NO_WALLRUN | BF.INVISIBLE;
  return [
    { p: [x, y, z], s: [D.L, D.roof, D.W], mat: 'car_dark', flags: BF.DECOR | BF.INVISIBLE, yaw: yaw || undefined, model: 'car_' + kind, tint: mat },
    box(x, y + 0.28, z, D.L - 0.05, D.belt - 0.28, D.W, mat, f, yaw),
    box(x, y, z, D.L - 0.7, 0.28, D.W - 0.2, 'car_dark', f, yaw),
    box(x + ox, y + D.belt, z + oz, D.cabL, D.roof - D.belt, D.W - 0.18, 'car_glass', f, yaw),
  ];
}

/** Tree: trunk + two canopy blocks (canopy is decorative). */
export function tree(x: number, y: number, z: number, h = 4): B {
  return [
    box(x, y, z, 0.35, h, 0.35, 'wood', BF.NO_WALLRUN),
    decor(x, y + h - 0.6, z, 2.6, 1.6, 2.6, 'foliage', 20),
    decor(x, y + h + 0.6, z, 1.7, 1.1, 1.7, 'foliage', 55),
  ];
}

/** Rooftop air-conditioning unit (vault-height cover). */
export const acUnit = (x: number, y: number, z: number, yaw = 0): B => [
  box(x, y, z, 2, 1.1, 1.4, 'metal', 0, yaw),
  decor(x, y + 1.1, z, 1.1, 0.12, 1.1, 'metal_dark', yaw),
];

/** Water tank on legs (rooftop landmark). */
export function waterTank(x: number, y: number, z: number): B {
  const out: B = [];
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) out.push(box(x + dx * 1.1, y, z + dz * 1.1, 0.25, 2.2, 0.25, 'metal_dark', BF.NO_WALLRUN));
  out.push(box(x, y + 2.2, z, 3.2, 0.25, 3.2, 'metal_dark'), box(x, y + 2.45, z, 2.8, 3, 2.8, 'tank', 0, 45));
  return out;
}

/** Dumpster (mantle helper). */
export const dumpster = (x: number, y: number, z: number, yaw = 0, mat = 'container_green'): BrushDef => box(x, y, z, 2.2, 1.4, 1.3, mat, BF.NO_WALLRUN, yaw);
