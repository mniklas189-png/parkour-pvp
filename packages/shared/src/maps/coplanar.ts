import { BrushDef, BF, buildBrush, Brush, Plane } from '../physics/brush';

/** Number of real faces of a brush (the planes after these are axial bevels). */
export const faceCount = (b: Brush) => ((b.def.shape ?? 'box') === 'box' ? 6 : 5);

const inside = (b: Brush, x: number, y: number, z: number, skip: number, tol: number) => {
  for (let k = 0; k < b.planes.length; k++) {
    if (k === skip) continue;
    const p = b.planes[k];
    if (p.n.x * x + p.n.y * y + p.n.z * z > p.d + tol) return false;
  }
  return true;
};

/**
 * Finds visible faces that share a plane with another brush's face (they would z-fight / flicker:
 * every brush gets its own tint and texture orientation, so even same-material overlaps shimmer).
 * Works for rotated boxes and ramps. One brush of every such pair is drawn slightly inflated, the
 * smaller one first (markings, trims, ring segments over a deck); chains of overlaps (a ring of
 * segments) get alternating levels. Render-only: collision is unchanged.
 * Returns brush index -> inflation in metres.
 */
export function coplanarLift(defs: BrushDef[], amount = 0.02): Map<number, number> {
  const all = defs.map((d, i) => buildBrush(d, i));
  const solid = all.filter((b) => b.def.mat !== 'clip' && !(b.flags & BF.INVISIBLE) && !b.def.model);
  const G = 8, grid = new Map<number, Brush[]>();
  const cell = (x: number, z: number) => (Math.floor(x / G) + 4096) * 8192 + Math.floor(z / G) + 4096;
  for (const b of solid) for (let gx = Math.floor(b.min.x / G); gx <= Math.floor(b.max.x / G); gx++) for (let gz = Math.floor(b.min.z / G); gz <= Math.floor(b.max.z / G); gz++) {
    const k = (gx + 4096) * 8192 + gz + 4096;
    let c = grid.get(k); if (!c) grid.set(k, (c = [])); c.push(b);
  }
  const near = (x: number, z: number) => grid.get(cell(x, z)) ?? [];
  const EPS = 0.004;
  const conflicts = new Map<number, Set<number>>();
  const link = (a: number, b: number) => {
    let s = conflicts.get(a); if (!s) conflicts.set(a, (s = new Set())); s.add(b);
    let t = conflicts.get(b); if (!t) conflicts.set(b, (t = new Set())); t.add(a);
  };
  const seen = new Set<number>();
  for (const a of solid) {
    seen.clear();
    for (let gx = Math.floor(a.min.x / G); gx <= Math.floor(a.max.x / G); gx++) for (let gz = Math.floor(a.min.z / G); gz <= Math.floor(a.max.z / G); gz++) {
      for (const b of grid.get((gx + 4096) * 8192 + gz + 4096) ?? []) {
        if (b.index <= a.index || seen.has(b.index)) continue;
        seen.add(b.index);
        if (a.min.x > b.max.x + EPS || a.max.x < b.min.x - EPS || a.min.y > b.max.y + EPS || a.max.y < b.min.y - EPS || a.min.z > b.max.z + EPS || a.max.z < b.min.z - EPS) continue;
        if (sharesFace(a, b)) link(a.index, b.index);
      }
    }
  }

  function sharesFace(a: Brush, b: Brush): boolean {
    for (let f = 0; f < faceCount(a); f++) {
      const n = a.planes[f].n, d = a.planes[f].d;
      if (n.y < -0.5) continue; // bottoms are not seen
      for (let g = 0; g < faceCount(b); g++) {
        const q = b.planes[g];
        if (q.n.x * n.x + q.n.y * n.y + q.n.z * n.z < 0.999 || Math.abs(q.d - d) > EPS) continue;
        if (sharedArea(a, f, b, g) > 0.05) return true;
      }
    }
    return false;
  }

  /** Visible area (m²) where face f of a lies on face g of b, by sampling a's face. */
  function sharedArea(a: Brush, f: number, b: Brush, g: number): number {
    const pl = a.planes[f], n = pl.n;
    const t = Math.abs(n.y) > 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
    const u = { x: t.y * n.z - t.z * n.y, y: t.z * n.x - t.x * n.z, z: t.x * n.y - t.y * n.x };
    const ul = Math.hypot(u.x, u.y, u.z); u.x /= ul; u.y /= ul; u.z /= ul;
    const v = { x: n.y * u.z - n.z * u.y, y: n.z * u.x - n.x * u.z, z: n.x * u.y - n.y * u.x };
    const on = a.verts.filter((p) => Math.abs(n.x * p.x + n.y * p.y + n.z * p.z - pl.d) < 1e-4);
    if (on.length < 3) return 0;
    let cx = 0, cy = 0, cz = 0;
    for (const p of on) { cx += p.x / on.length; cy += p.y / on.length; cz += p.z / on.length; }
    // restrict the sampled rectangle to where b's face can be (its vertices projected on the plane)
    const range = (vs: typeof on) => {
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const p of vs) {
        const du = (p.x - cx) * u.x + (p.y - cy) * u.y + (p.z - cz) * u.z, dv = (p.x - cx) * v.x + (p.y - cy) * v.y + (p.z - cz) * v.z;
        u0 = Math.min(u0, du); u1 = Math.max(u1, du); v0 = Math.min(v0, dv); v1 = Math.max(v1, dv);
      }
      return [u0, u1, v0, v1];
    };
    const ra = range(on);
    const rb = range(b.verts.filter((p) => Math.abs(b.planes[g].n.x * p.x + b.planes[g].n.y * p.y + b.planes[g].n.z * p.z - b.planes[g].d) < 1e-4));
    const u0 = Math.max(ra[0], rb[0]), u1 = Math.min(ra[1], rb[1]), v0 = Math.max(ra[2], rb[2]), v1 = Math.min(ra[3], rb[3]);
    if (u1 - u0 < 0.02 || v1 - v0 < 0.02) return 0;
    const step = Math.max(0.1, Math.sqrt(((u1 - u0) * (v1 - v0)) / 200));
    let area = 0;
    for (let su = u0 + step / 2; su < u1; su += step) for (let sv = v0 + step / 2; sv < v1; sv += step) {
      const x = cx + u.x * su + v.x * sv, y = cy + u.y * su + v.y * sv, z = cz + u.z * su + v.z * sv;
      if (!inside(a, x, y, z, f, 1e-4) || !inside(b, x, y, z, g, 1e-4)) continue;
      // exposed: just in front of the face is open air
      const ox = x + n.x * 0.03, oy = y + n.y * 0.03, oz = z + n.z * 0.03;
      let hidden = false;
      for (const o of near(x, z)) if (o !== a && o !== b && inside(o, ox, oy, oz, -1, -1e-3)) { hidden = true; break; }
      if (!hidden) area += step * step;
      if (area > 0.05) return area;
    }
    return area;
  }

  // Bigger brushes stay put; each smaller one takes the lowest level its overlapping neighbours left free.
  const vol = (b: Brush) => (b.max.x - b.min.x) * (b.max.y - b.min.y) * (b.max.z - b.min.z);
  const order = [...conflicts.keys()].sort((p, q) => vol(all[q]) - vol(all[p]) || p - q);
  const level = new Map<number, number>();
  for (const i of order) {
    const used = new Set<number>();
    for (const j of conflicts.get(i)!) if (level.has(j)) used.add(level.get(j)!);
    let l = 0;
    while (used.has(l)) l++;
    level.set(i, l);
  }
  const out = new Map<number, number>();
  for (const [i, l] of level) if (l > 0) out.set(i, l * amount);
  return out;
}

/**
 * Corner `i` of brush `b` pushed out by `lift` along every face it lies on, so each face moves
 * straight out and stays flat (rotated boxes and ramps included).
 */
export function inflatedVertex(b: Brush, i: number, lift: number) {
  const p = b.verts[i];
  if (!lift) return p;
  const ps: Plane[] = [];
  for (let k = 0; k < faceCount(b) && ps.length < 3; k++) {
    const q = b.planes[k];
    if (Math.abs(q.n.x * p.x + q.n.y * p.y + q.n.z * p.z - q.d) > 1e-4) continue;
    if (ps.some((o) => Math.abs(o.n.x * q.n.x + o.n.y * q.n.y + o.n.z * q.n.z) > 0.999)) continue;
    ps.push(q);
  }
  if (ps.length < 3) return p;
  const [A, B, C] = ps.map((q) => q.n), [da, db, dc] = ps.map((q) => q.d + lift);
  const det = A.x * (B.y * C.z - B.z * C.y) - A.y * (B.x * C.z - B.z * C.x) + A.z * (B.x * C.y - B.y * C.x);
  if (Math.abs(det) < 1e-6) return p;
  // Cramer's rule
  const x = (da * (B.y * C.z - B.z * C.y) - A.y * (db * C.z - B.z * dc) + A.z * (db * C.y - B.y * dc)) / det;
  const y = (A.x * (db * C.z - B.z * dc) - da * (B.x * C.z - B.z * C.x) + A.z * (B.x * dc - db * C.x)) / det;
  const z = (A.x * (B.y * dc - db * C.y) - A.y * (B.x * dc - db * C.x) + da * (B.x * C.y - B.y * C.x)) / det;
  return { x, y, z };
}
