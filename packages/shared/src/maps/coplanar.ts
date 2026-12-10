import { BrushDef, BF, buildBrush } from '../physics/brush';

/**
 * Finds visible coplanar overlaps between differently-textured axis-aligned boxes (they would
 * z-fight / flicker) and returns, for each, the brush that should be drawn slightly inflated
 * (the smaller one: markings, window bands, trims). Render-only: collision is unchanged.
 * Returns brush index -> inflation in metres.
 */
export function coplanarLift(defs: BrushDef[], amount = 0.02): Map<number, number> {
  const all = defs.map((d, i) => buildBrush(d, i));
  const solidAt = (x: number, y: number, z: number, a: number, b: number) => all.some((br) => br.index !== a && br.index !== b && br.def.mat !== 'clip' && !(br.flags & BF.INVISIBLE) &&
    br.planes.every((p) => p.n.x * x + p.n.y * y + p.n.z * z <= p.d - 1e-3));
  type F = { axis: number; sign: number; c: number; a0: number; a1: number; b0: number; b1: number; i: number; mat: string; area: number };
  const groups = new Map<string, F[]>();
  defs.forEach((d, i) => {
    if ((d.shape ?? 'box') !== 'box' || d.mat === 'clip' || ((d.flags ?? 0) & BF.INVISIBLE)) return;
    const y = (((d.yaw ?? 0) % 360) + 360) % 360;
    if (y % 90 !== 0) return;
    let [w, h, dd] = d.s;
    if (y === 90 || y === 270) [w, dd] = [dd, w];
    const x0 = d.p[0] - w / 2, x1 = d.p[0] + w / 2, y0 = d.p[1], y1 = d.p[1] + h, z0 = d.p[2] - dd / 2, z1 = d.p[2] + dd / 2;
    const vol = w * h * dd;
    const fs: F[] = [
      { axis: 0, sign: -1, c: x0, a0: y0, a1: y1, b0: z0, b1: z1, i, mat: d.mat, area: vol }, { axis: 0, sign: 1, c: x1, a0: y0, a1: y1, b0: z0, b1: z1, i, mat: d.mat, area: vol },
      { axis: 1, sign: 1, c: y1, a0: x0, a1: x1, b0: z0, b1: z1, i, mat: d.mat, area: vol },
      { axis: 2, sign: -1, c: z0, a0: x0, a1: x1, b0: y0, b1: y1, i, mat: d.mat, area: vol }, { axis: 2, sign: 1, c: z1, a0: x0, a1: x1, b0: y0, b1: y1, i, mat: d.mat, area: vol },
    ];
    for (const f of fs) { const k = `${f.axis}${f.sign}${Math.round(f.c * 200)}`; let g = groups.get(k); if (!g) groups.set(k, (g = [])); g.push(f); }
  });
  const out = new Map<number, number>();
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      const a = g[i], b = g[j];
      if (a.mat === b.mat) continue;
      const A0 = Math.max(a.a0, b.a0), A1 = Math.min(a.a1, b.a1), B0 = Math.max(a.b0, b.b0), B1 = Math.min(a.b1, b.b1);
      if (A1 - A0 < 0.02 || B1 - B0 < 0.02 || (A1 - A0) * (B1 - B0) < 0.05) continue;
      const ca = (A0 + A1) / 2, cb = (B0 + B1) / 2, o = a.c + a.sign * 0.03;
      const p = a.axis === 0 ? [o, ca, cb] : a.axis === 1 ? [ca, o, cb] : [ca, cb, o];
      if (solidAt(p[0], p[1], p[2], a.i, b.i)) continue;
      const lift = a.area <= b.area ? a.i : b.i;
      out.set(lift, amount);
    }
  }
  return out;
}
