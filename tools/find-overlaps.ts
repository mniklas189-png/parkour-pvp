/**
 * Finds visible brush faces that lie in the same plane as another brush's face (z-fighting) for
 * every map, including rotated boxes and ramps. Run: npx tsx tools/find-overlaps.ts [mapId]
 */
import { MAPS, BF, buildBrush, Brush, coplanarLift } from '../packages/shared/src/index';

const only = process.argv[2];
const STEP = 0.2;
const EPS = 0.004;

function inside(b: Brush, x: number, y: number, z: number, skip: number, tol: number) {
  for (let k = 0; k < b.planes.length; k++) {
    if (k === skip) continue;
    const p = b.planes[k];
    if (p.n.x * x + p.n.y * y + p.n.z * z > p.d + tol) return false;
  }
  return true;
}

for (const map of Object.values(MAPS)) {
  if (only && map.id !== only) continue;
  const lifts = coplanarLift(map.brushes);
  const all = map.brushes.map((d, i) => buildBrush(d, i));
  const vis = all.filter((b) => !(b.flags & BF.INVISIBLE) && !b.def.model && b.def.mat !== 'clip');
  const solid = all.filter((b) => b.def.mat !== 'clip' && !(b.flags & BF.INVISIBLE) && !b.def.model);
  // coarse grid of AABBs
  const G = 8, grid = new Map<string, Brush[]>();
  const key = (x: number, z: number) => `${x},${z}`;
  for (const b of solid) for (let gx = Math.floor(b.min.x / G); gx <= Math.floor(b.max.x / G); gx++) for (let gz = Math.floor(b.min.z / G); gz <= Math.floor(b.max.z / G); gz++) {
    let c = grid.get(key(gx, gz)); if (!c) grid.set(key(gx, gz), (c = [])); c.push(b);
  }
  const near = (x: number, z: number) => grid.get(key(Math.floor(x / G), Math.floor(z / G))) ?? [];
  const pairs = new Map<string, { a: Brush; b: Brush; area: number; at: [number, number, number] }>();
  for (const a of vis) {
    // only the real faces (bevel planes are axial extras appended after the shape planes)
    const nFaces = (a.def.shape ?? 'box') === 'box' ? 6 : 5;
    for (let f = 0; f < nFaces; f++) {
      const pl = a.planes[f];
      if (pl.n.y < -0.5) continue; // bottoms are rarely seen
      // face basis
      const n = pl.n;
      const t = Math.abs(n.y) > 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
      // u = t x n, v = n x u
      const u = { x: t.y * n.z - t.z * n.y, y: t.z * n.x - t.x * n.z, z: t.x * n.y - t.y * n.x };
      const ul = Math.hypot(u.x, u.y, u.z); u.x /= ul; u.y /= ul; u.z /= ul;
      const v = { x: n.y * u.z - n.z * u.y, y: n.z * u.x - n.x * u.z, z: n.x * u.y - n.y * u.x };
      const onFace = a.verts.filter((p) => Math.abs(n.x * p.x + n.y * p.y + n.z * p.z - pl.d) < 1e-4);
      if (onFace.length < 3) continue;
      const c = onFace.reduce((s, p) => ({ x: s.x + p.x / onFace.length, y: s.y + p.y / onFace.length, z: s.z + p.z / onFace.length }), { x: 0, y: 0, z: 0 });
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const p of onFace) {
        const du = (p.x - c.x) * u.x + (p.y - c.y) * u.y + (p.z - c.z) * u.z, dv = (p.x - c.x) * v.x + (p.y - c.y) * v.y + (p.z - c.z) * v.z;
        u0 = Math.min(u0, du); u1 = Math.max(u1, du); v0 = Math.min(v0, dv); v1 = Math.max(v1, dv);
      }
      const step = Math.max(STEP, Math.sqrt(((u1 - u0) * (v1 - v0)) / 1500));
      for (let su = u0 + step / 2; su < u1; su += step) for (let sv = v0 + step / 2; sv < v1; sv += step) {
        const x = c.x + u.x * su + v.x * sv, y = c.y + u.y * su + v.y * sv, z = c.z + u.z * su + v.z * sv;
        if (!inside(a, x, y, z, f, 1e-4)) continue; // outside a triangle/ramp side
        // exposed? (a little in front of the face must be open air)
        const ox = x + n.x * 0.03, oy = y + n.y * 0.03, oz = z + n.z * 0.03;
        const cand = near(x, z);
        let hidden = false;
        for (const o of cand) if (o !== a && inside(o, ox, oy, oz, -1, -1e-3)) { hidden = true; break; }
        if (hidden) continue;
        for (const b of cand) {
          if (b === a || (b.flags & BF.INVISIBLE)) continue;
          if (x < b.min.x - EPS || x > b.max.x + EPS || y < b.min.y - EPS || y > b.max.y + EPS || z < b.min.z - EPS || z > b.max.z + EPS) continue;
          const nf = (b.def.shape ?? 'box') === 'box' ? 6 : 5;
          for (let g = 0; g < nf; g++) {
            const q = b.planes[g];
            if (q.n.x * n.x + q.n.y * n.y + q.n.z * n.z < 0.999) continue;
            if (Math.abs(q.n.x * x + q.n.y * y + q.n.z * z - q.d) > EPS) continue;
            if (!inside(b, x, y, z, g, -1e-3)) continue;
            if ((lifts.get(a.index) ?? 0) !== (lifts.get(b.index) ?? 0)) continue; // already separated at render time
            const k = a.index < b.index ? `${a.index}-${b.index}` : `${b.index}-${a.index}`;
            let e = pairs.get(k);
            if (!e) pairs.set(k, (e = { a: a.index < b.index ? a : b, b: a.index < b.index ? b : a, area: 0, at: [+x.toFixed(1), +y.toFixed(1), +z.toFixed(1)] }));
            e.area += step * step / 2; // counted from both sides
          }
        }
      }
    }
  }
  const list = [...pairs.values()].filter((p) => p.area > 0.05).sort((p, q) => q.area - p.area);
  console.log(`\n[${map.id}] ${list.length} coplanar overlaps (total ${list.reduce((s, p) => s + p.area, 0).toFixed(1)} m²)`);
  for (const p of list.slice(0, only ? 400 : 12)) console.log(`  #${p.a.index} ${p.a.def.mat}${p.a.def.yaw ? '@' + p.a.def.yaw : ''}${p.a.flags & BF.DECOR ? ' decor' : ''}  vs  #${p.b.index} ${p.b.def.mat}${p.b.def.yaw ? '@' + p.b.def.yaw : ''}${p.b.flags & BF.DECOR ? ' decor' : ''}  ${p.area.toFixed(2)} m² at [${p.at}]`);
}
