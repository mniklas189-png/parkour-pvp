import { v3, Vec3 } from '../math/vec3';
import { World, newTrace } from '../physics/world';
import { BF } from '../physics/brush';
import { MOVE } from '../movement/config';
import { HULL_MINS, HULL_STAND } from '../movement/controller';
import { MapDef } from '../maps/types';

export const enum Link { Walk = 0, Jump = 1, DoubleJump = 2, Drop = 3, Gap = 4 }

export interface NavGraph {
  x: Float32Array; y: Float32Array; z: Float32Array;
  /** adjacency: for node i, edges in [start[i], start[i+1]) */
  start: Int32Array;
  to: Int32Array;
  kind: Uint8Array;
  cost: Float32Array;
  count: number;
  /** spatial hash for nearest-node queries */
  cells: Map<number, number[]>;
}

const SPACING = 2.2;
const CELL = 4;
const tr = newTrace();
const a3 = v3(), b3 = v3(), ZERO = v3();
const key = (x: number, z: number) => ((Math.floor(x / CELL) + 4096) << 13) | (Math.floor(z / CELL) + 4096);

/** Build a navigation graph by sampling walkable brush tops and linking reachable neighbours. */
export function buildNavGraph(world: World, map: MapDef): NavGraph {
  const xs: number[] = [], ys: number[] = [], zs: number[] = [];
  const cells = new Map<number, number[]>();
  const addNode = (x: number, y: number, z: number) => {
    // dedupe
    for (const k of [key(x, z)]) {
      const list = cells.get(k);
      if (list) for (const i of list) if (Math.abs(xs[i] - x) < 1.1 && Math.abs(zs[i] - z) < 1.1 && Math.abs(ys[i] - y) < 0.25) return;
    }
    const i = xs.length;
    xs.push(x); ys.push(y); zs.push(z);
    const k = key(x, z);
    let l = cells.get(k); if (!l) cells.set(k, (l = [])); l.push(i);
  };
  const bMin = world.bounds.min, bMax = world.bounds.max;
  for (const b of world.brushes) {
    if (b.flags & (BF.DECOR | BF.PLAYER_CLIP | BF.JUMPPAD)) continue;
    const w = b.max.x - b.min.x, d = b.max.z - b.min.z;
    if (Math.min(w, d) < 0.45 || Math.max(w, d) < 0.9) continue;
    const nx = w < 1.6 ? 1 : Math.max(1, Math.floor((w - 0.8) / SPACING) + 1), nz = d < 1.6 ? 1 : Math.max(1, Math.floor((d - 0.8) / SPACING) + 1);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = nx === 1 ? (b.min.x + b.max.x) / 2 : b.min.x + 0.4 + ((w - 0.8) * i) / (nx - 1);
      const z = nz === 1 ? (b.min.z + b.max.z) / 2 : b.min.z + 0.4 + ((d - 0.8) * j) / (nz - 1);
      a3.x = x; a3.y = b.max.y + 0.6; a3.z = z;
      b3.x = x; b3.y = b.min.y - 0.1; b3.z = z;
      world.trace(tr, a3, b3, HULL_MINS, HULL_STAND);
      if (tr.startSolid || tr.fraction >= 1 || tr.normal.y < MOVE.walkableNormal) continue;
      if (tr.brush !== b.index && Math.abs(tr.end.y - b.max.y) > 0.5) continue;
      const y = tr.end.y;
      if (y < map.killY + 1 || x < bMin.x || x > bMax.x || z < bMin.z || z > bMax.z) continue;
      addNode(x, y, z);
    }
  }
  const count = xs.length;
  const start = new Int32Array(count + 1);
  const to: number[] = [], kind: number[] = [], cost: number[] = [];
  const hull = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
    a3.x = ax; a3.y = ay; a3.z = az; b3.x = bx; b3.y = by; b3.z = bz;
    world.trace(tr, a3, b3, HULL_MINS, HULL_STAND);
    return tr.fraction >= 1 && !tr.startSolid;
  };
  const groundBelow = (x: number, y: number, z: number, depth: number) => {
    a3.x = x; a3.y = y + 0.3; a3.z = z; b3.x = x; b3.y = y - depth; b3.z = z;
    world.trace(tr, a3, b3, ZERO, ZERO);
    return tr.fraction < 1;
  };
  for (let i = 0; i < count; i++) {
    start[i] = to.length;
    const ax = xs[i], ay = ys[i], az = zs[i];
    const cx = Math.floor(ax / CELL), cz = Math.floor(az / CELL);
    for (let gx = cx - 2; gx <= cx + 2; gx++) for (let gz = cz - 2; gz <= cz + 2; gz++) {
      const list = cells.get(((gx + 4096) << 13) | (gz + 4096));
      if (!list) continue;
      for (const j of list) {
        if (j === i) continue;
        const bx = xs[j], by = ys[j], bz = zs[j];
        const hd = Math.hypot(bx - ax, bz - az);
        const dy = by - ay;
        if (hd > 6.5) continue;
        if (Math.abs(dy) <= 0.5 && hd <= SPACING * 1.5) {
          const top = Math.max(ay, by) + MOVE.stepSize + 0.02;
          if (hull(ax, top, az, bx, top, bz) && groundBelow((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, 1.0)) {
            to.push(j); kind.push(Link.Walk); cost.push(hd + Math.abs(dy));
            continue;
          }
        }
        // Short climbs may span a little more ground, so the top of a ramp links to the roof it serves.
        if (dy > 0.5 && dy <= 3.2 && hd <= (dy <= 2.2 ? 3.7 : 3.2)) {
          // climb: rise above the ledge then move across
          // climb straight up then across; if a low parapet is in the way, try hopping over it
          for (const lift of [0.15, 1.15]) {
            const top = by + lift;
            if (top - ay > 3.4) break;
            const k = top - ay <= MOVE.mantleMaxHeight + 1.0 ? Link.Jump : Link.DoubleJump;
            if (hull(ax, ay + 0.1, az, ax, top, az) && hull(ax, top, az, bx, top, bz)) {
              to.push(j); kind.push(k); cost.push(hd + dy * 2 + (k === Link.DoubleJump ? 3 : 1));
              break;
            }
          }
          continue;
        }
        if (dy < -0.5 && dy >= -9 && hd >= 1 && hd <= 4.5) {
          if (hull(ax, ay + 0.1, az, bx, ay + 0.1, bz) && hull(bx, ay + 0.1, bz, bx, by + 0.1, bz)) {
            to.push(j); kind.push(Link.Drop); cost.push(hd + 0.5);
          }
          continue;
        }
        if (Math.abs(dy) <= 0.8 && hd > SPACING * 1.4 && hd <= 6.0) {
          // gap jump: no ground in between but a clear arc
          const mid = Math.max(ay, by) + 0.9;
          if (!groundBelow((ax + bx) / 2, Math.min(ay, by), (az + bz) / 2, 1.5) && hull(ax, ay + 0.1, az, ax, mid, az) && hull(ax, mid, az, bx, mid, bz)) {
            to.push(j); kind.push(Link.Gap); cost.push(hd + 3);
          }
        }
      }
    }
  }
  start[count] = to.length;
  return {
    x: Float32Array.from(xs), y: Float32Array.from(ys), z: Float32Array.from(zs), start,
    to: Int32Array.from(to), kind: Uint8Array.from(kind), cost: Float32Array.from(cost), count, cells,
  };
}

export function nearestNode(g: NavGraph, p: Vec3, maxDy = 2.5): number {
  let best = -1, bd = Infinity;
  const cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL);
  for (let r = 0; r <= 3 && best < 0; r++) {
    for (let gx = cx - r; gx <= cx + r; gx++) for (let gz = cz - r; gz <= cz + r; gz++) {
      if (Math.max(Math.abs(gx - cx), Math.abs(gz - cz)) !== r) continue;
      const list = g.cells.get(((gx + 4096) << 13) | (gz + 4096));
      if (!list) continue;
      for (const i of list) {
        const dy = g.y[i] - p.y;
        if (dy > maxDy || dy < -maxDy * 2) continue;
        const d = (g.x[i] - p.x) ** 2 + (g.z[i] - p.z) ** 2 + dy * dy * 4;
        if (d < bd) { bd = d; best = i; }
      }
    }
  }
  return best;
}

/** A* over the nav graph. Returns node indices from start to goal (inclusive) or null. */
/** `weight` above 1 trades a little path length for far fewer expanded nodes (long routes on big maps). */
export function findPath(g: NavGraph, from: number, goal: number, maxIter = 6000, weight = 1): number[] | null {
  if (from < 0 || goal < 0) return null;
  const n = g.count;
  const gScore = new Float32Array(n).fill(Infinity);
  const came = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const heap: number[] = []; const fh: number[] = [];
  const push = (i: number, f: number) => {
    heap.push(i); fh.push(f);
    let c = heap.length - 1;
    while (c > 0) { const p = (c - 1) >> 1; if (fh[p] <= fh[c]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; [fh[p], fh[c]] = [fh[c], fh[p]]; c = p; }
  };
  const pop = () => {
    const top = heap[0];
    const li = heap.pop()!, lf = fh.pop()!;
    if (heap.length) {
      heap[0] = li; fh[0] = lf;
      let c = 0;
      for (;;) {
        const l = c * 2 + 1, r = l + 1; let m = c;
        if (l < heap.length && fh[l] < fh[m]) m = l;
        if (r < heap.length && fh[r] < fh[m]) m = r;
        if (m === c) break;
        [heap[m], heap[c]] = [heap[c], heap[m]]; [fh[m], fh[c]] = [fh[c], fh[m]]; c = m;
      }
    }
    return top;
  };
  const h = (i: number) => weight * Math.hypot(g.x[i] - g.x[goal], g.y[i] - g.y[goal], g.z[i] - g.z[goal]);
  gScore[from] = 0; push(from, h(from));
  let iter = 0;
  while (heap.length && iter++ < maxIter) {
    const cur = pop();
    if (cur === goal) {
      const path = [cur];
      let c = cur;
      while (came[c] >= 0) { c = came[c]; path.push(c); }
      return path.reverse();
    }
    if (closed[cur]) continue;
    closed[cur] = 1;
    for (let e = g.start[cur]; e < g.start[cur + 1]; e++) {
      const nb = g.to[e];
      if (closed[nb]) continue;
      const t = gScore[cur] + g.cost[e];
      if (t < gScore[nb]) { gScore[nb] = t; came[nb] = cur; push(nb, t + h(nb)); }
    }
  }
  return null;
}

/** Edge kind between two adjacent nodes (Walk if not found). */
export function linkKind(g: NavGraph, a: number, b: number): Link {
  for (let e = g.start[a]; e < g.start[a + 1]; e++) if (g.to[e] === b) return g.kind[e] as Link;
  return Link.Walk;
}
