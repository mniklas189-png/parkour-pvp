import { Vec3, v3 } from '../math/vec3';
import { Brush, BrushDef, BF, buildBrush } from './brush';

export interface TraceResult {
  /** 0..1 portion of the move completed. */
  fraction: number;
  end: Vec3;
  normal: Vec3;
  startSolid: boolean;
  allSolid: boolean;
  /** Index of the hit brush, -1 if none. */
  brush: number;
}

export const newTrace = (): TraceResult => ({ fraction: 1, end: v3(), normal: v3(), startSolid: false, allSolid: false, brush: -1 });

/** Collision masks. */
export const MASK_PLAYER = 1;
export const MASK_SHOT = 2;

const DIST_EPS = 0.001;
const CELL = 8;

/**
 * Static collision world. Brushes are convex plane sets; queries are
 * box traces (Quake-style clip-box-to-brush) with a uniform XZ grid broadphase.
 */
export class World {
  brushes: Brush[] = [];
  private grid = new Map<number, number[]>();
  private stamp: Uint32Array;
  private stampId = 1;
  bounds = { min: v3(Infinity, Infinity, Infinity), max: v3(-Infinity, -Infinity, -Infinity) };

  constructor(defs: BrushDef[], readonly gravityScale = 1) {
    defs.forEach((d) => {
      const b = buildBrush(d, this.brushes.length);
      this.brushes.push(b);
      for (const k of ['x', 'y', 'z'] as const) {
        this.bounds.min[k] = Math.min(this.bounds.min[k], b.min[k]);
        this.bounds.max[k] = Math.max(this.bounds.max[k], b.max[k]);
      }
      if (b.flags & BF.DECOR) return;
      this.forCells(b.min.x, b.min.z, b.max.x, b.max.z, (key) => {
        let list = this.grid.get(key);
        if (!list) this.grid.set(key, (list = []));
        list.push(b.index);
      });
    });
    this.stamp = new Uint32Array(this.brushes.length);
  }

  private forCells(x0: number, z0: number, x1: number, z1: number, fn: (key: number) => void) {
    const cx0 = Math.floor(x0 / CELL), cz0 = Math.floor(z0 / CELL), cx1 = Math.floor(x1 / CELL), cz1 = Math.floor(z1 / CELL);
    for (let cx = cx0; cx <= cx1; cx++) for (let cz = cz0; cz <= cz1; cz++) fn(((cx + 4096) << 13) | (cz + 4096));
  }

  /**
   * Sweep an axis-aligned box (mins/maxs relative to origin) from start to end.
   * Pass zero-size mins/maxs for a ray.
   */
  trace(out: TraceResult, start: Vec3, end: Vec3, mins: Vec3, maxs: Vec3, mask = MASK_PLAYER): TraceResult {
    out.fraction = 1; out.startSolid = false; out.allSolid = false; out.brush = -1;
    out.normal.x = 0; out.normal.y = 0; out.normal.z = 0;
    const x0 = Math.min(start.x, end.x) + mins.x - 0.01, x1 = Math.max(start.x, end.x) + maxs.x + 0.01;
    const y0 = Math.min(start.y, end.y) + mins.y - 0.01, y1 = Math.max(start.y, end.y) + maxs.y + 0.01;
    const z0 = Math.min(start.z, end.z) + mins.z - 0.01, z1 = Math.max(start.z, end.z) + maxs.z + 0.01;
    const id = ++this.stampId;
    if (id === 0xffffffff) { this.stamp.fill(0); this.stampId = 1; }
    const skip = mask === MASK_SHOT ? BF.PLAYER_CLIP | BF.BULLET_PASS : 0;
    this.forCells(x0, z0, x1, z1, (key) => {
      const list = this.grid.get(key);
      if (!list || out.allSolid) return;
      for (let i = 0; i < list.length; i++) {
        const bi = list[i];
        if (this.stamp[bi] === id) continue;
        this.stamp[bi] = id;
        const b = this.brushes[bi];
        if (b.flags & skip) continue;
        if (b.max.x < x0 || b.min.x > x1 || b.max.y < y0 || b.min.y > y1 || b.max.z < z0 || b.min.z > z1) continue;
        clipBoxToBrush(out, start, end, mins, maxs, b);
        if (out.allSolid) return;
      }
    });
    const f = out.fraction;
    out.end.x = start.x + (end.x - start.x) * f;
    out.end.y = start.y + (end.y - start.y) * f;
    out.end.z = start.z + (end.z - start.z) * f;
    return out;
  }

  /** True if the box at `pos` overlaps any solid brush. */
  testBox(pos: Vec3, mins: Vec3, maxs: Vec3, mask = MASK_PLAYER): boolean {
    const t = this.trace(_tmpTrace, pos, pos, mins, maxs, mask);
    return t.startSolid;
  }
}

const _tmpTrace = newTrace();

function clipBoxToBrush(tr: TraceResult, start: Vec3, end: Vec3, mins: Vec3, maxs: Vec3, b: Brush) {
  let enterFrac = -1, leaveFrac = 1;
  let clip = -1;
  let getOut = false, startOut = false;
  const planes = b.planes;
  for (let i = 0; i < planes.length; i++) {
    const p = planes[i];
    const n = p.n;
    // Expand plane by the box: push plane out by the box corner furthest "behind" the normal.
    const ofs = (n.x < 0 ? maxs.x : mins.x) * n.x + (n.y < 0 ? maxs.y : mins.y) * n.y + (n.z < 0 ? maxs.z : mins.z) * n.z;
    const dist = p.d - ofs;
    const d1 = start.x * n.x + start.y * n.y + start.z * n.z - dist;
    const d2 = end.x * n.x + end.y * n.y + end.z * n.z - dist;
    if (d2 > 0) getOut = true;
    if (d1 > 0) startOut = true;
    if (d1 > 0 && (d2 >= DIST_EPS || d2 >= d1)) return; // completely in front of this face
    if (d1 <= 0 && d2 <= 0) continue;
    if (d1 > d2) {
      const f = (d1 - DIST_EPS) / (d1 - d2);
      if (f > enterFrac) { enterFrac = f; clip = i; }
    } else {
      const f = (d1 + DIST_EPS) / (d1 - d2);
      if (f < leaveFrac) leaveFrac = f;
    }
  }
  if (!startOut) {
    tr.startSolid = true;
    if (!getOut) { tr.allSolid = true; tr.fraction = 0; tr.brush = b.index; }
    return;
  }
  if (enterFrac < leaveFrac && enterFrac > -1 && enterFrac < tr.fraction) {
    tr.fraction = enterFrac < 0 ? 0 : enterFrac;
    const n = planes[clip].n;
    tr.normal.x = n.x; tr.normal.y = n.y; tr.normal.z = n.z;
    tr.brush = b.index;
  }
}
