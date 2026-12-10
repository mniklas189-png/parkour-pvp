import { MAPS, BF, buildBrush } from './packages/shared/src/index';
for (const m of Object.values(MAPS)) {
  const all = m.brushes.map((d, i) => buildBrush(d, i));
  const solidAt = (x: number, y: number, z: number, skip: Set<number>) => all.some((b) => !skip.has(b.index) && b.def.mat !== 'clip' && !(b.flags & BF.INVISIBLE) && b.planes.every((p) => p.n.x * x + p.n.y * y + p.n.z * z <= p.d - 1e-3));
  type F = { axis: number; sign: number; c: number; a0: number; a1: number; b0: number; b1: number; i: number; mat: string };
  const faces: F[] = [];
  m.brushes.forEach((d, i) => {
    if ((d.shape ?? 'box') !== 'box' || d.mat === 'clip' || ((d.flags ?? 0) & BF.INVISIBLE)) return;
    const y = (((d.yaw ?? 0) % 360) + 360) % 360; if (y % 90 !== 0) return;
    let [w, h, dd] = d.s; if (y === 90 || y === 270) [w, dd] = [dd, w];
    const x0 = d.p[0] - w / 2, x1 = d.p[0] + w / 2, y0 = d.p[1], y1 = d.p[1] + h, z0 = d.p[2] - dd / 2, z1 = d.p[2] + dd / 2;
    faces.push({ axis: 0, sign: -1, c: x0, a0: y0, a1: y1, b0: z0, b1: z1, i, mat: d.mat }, { axis: 0, sign: 1, c: x1, a0: y0, a1: y1, b0: z0, b1: z1, i, mat: d.mat });
    faces.push({ axis: 1, sign: 1, c: y1, a0: x0, a1: x1, b0: z0, b1: z1, i, mat: d.mat });
    faces.push({ axis: 2, sign: -1, c: z0, a0: x0, a1: x1, b0: y0, b1: y1, i, mat: d.mat }, { axis: 2, sign: 1, c: z1, a0: x0, a1: x1, b0: y0, b1: y1, i, mat: d.mat });
  });
  const groups = new Map<string, F[]>();
  for (const f of faces) { const k = `${f.axis}${f.sign}${Math.round(f.c * 200)}`; (groups.get(k) ?? groups.set(k, []).get(k)!).push(f); }
  const pairs = new Map<string, { n: number; ex: string }>();
  for (const g of groups.values()) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
    const a = g[i], b = g[j];
    if (a.mat === b.mat) continue;
    const A0 = Math.max(a.a0, b.a0), A1 = Math.min(a.a1, b.a1), B0 = Math.max(a.b0, b.b0), B1 = Math.min(a.b1, b.b1);
    if (A1 - A0 < 0.02 || B1 - B0 < 0.02 || (A1 - A0) * (B1 - B0) < 0.05) continue;
    const ca = (A0 + A1) / 2, cb = (B0 + B1) / 2, o = a.c + a.sign * 0.03;
    const p = a.axis === 0 ? [o, ca, cb] : a.axis === 1 ? [ca, o, cb] : [ca, cb, o];
    if (solidAt(p[0], p[1], p[2], new Set([a.i, b.i]))) continue; // covered: not visible
    const k = [a.mat, b.mat].sort().join(' / ');
    const e = pairs.get(k) ?? { n: 0, ex: `#${a.i}/#${b.i} at (${p.map((v) => v.toFixed(1)).join(', ')})` };
    e.n++; pairs.set(k, e);
  }
  const list = [...pairs.entries()].sort((x, y) => y[1].n - x[1].n);
  console.log(`[${m.id}] ${list.reduce((s, x) => s + x[1].n, 0)} visible coplanar overlaps`);
  for (const [k, v] of list.slice(0, 14)) console.log(`   ${v.n}x ${k}   e.g. ${v.ex}`);
}
