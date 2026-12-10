import { Vec3, DEG } from '../math/vec3';

/** Brush flags (bitmask). */
export const BF = {
  NONE: 0,
  /** Purely decorative: rendered but never collides. */
  DECOR: 1,
  /** Wall-running is not allowed on this brush. */
  NO_WALLRUN: 2,
  /** Jump pad: launches players upward (see BrushDef.pad). */
  JUMPPAD: 4,
  /** Intentionally hanging geometry (supported visually by cables etc.). Map validator skips "floating" check. */
  HANGING: 8,
  /** Player clip: collides with players but not bullets (invisible boundaries). */
  PLAYER_CLIP: 16,
  /** Not rendered (used with PLAYER_CLIP for invisible walls). */
  INVISIBLE: 32,
  /** Bullets pass through (glass railings, grates). Players still collide. */
  BULLET_PASS: 64,
} as const;

export type ShapeKind = 'box' | 'ramp';

/**
 * Authoring format for a world brush.
 * Position is the CENTER of the brush footprint in X/Z and the BOTTOM in Y,
 * which makes placing geometry onto floors trivial and keeps maps grid-aligned.
 */
export interface BrushDef {
  shape?: ShapeKind;       // default 'box'
  p: [number, number, number];
  s: [number, number, number];
  /** Rotation about Y in degrees. */
  yaw?: number;
  /** Material id (resolved by the renderer palette). */
  mat: string;
  flags?: number;
  /** Jump pad vertical launch speed (m/s). */
  pad?: number;
  /** Optional horizontal launch velocity for jump pads [vx, vz] (m/s). */
  padDir?: [number, number];
  /** Visual-only prop: a Blender model drawn at p/yaw (collision comes from separate brushes). */
  model?: string;
  /** Material id whose colour tints the model's paint. */
  tint?: string;
}

export interface Plane { n: Vec3; d: number }

/** Runtime collision brush: convex set of planes + bounds. */
export interface Brush {
  index: number;
  def: BrushDef;
  planes: Plane[];
  min: Vec3;
  max: Vec3;
  flags: number;
  /** Local-space corner vertices transformed to world space (for rendering & validation). */
  verts: Vec3[];
}

function rotY(x: number, z: number, yaw: number): [number, number] {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [x * c + z * s, -x * s + z * c];
}

/** Build world-space corner vertices for a brush definition. */
export function brushVerts(def: BrushDef): Vec3[] {
  const [px, py, pz] = def.p;
  const [w, h, d] = def.s;
  const yaw = (def.yaw ?? 0) * DEG;
  const hx = w / 2, hz = d / 2;
  const local: [number, number, number][] = [];
  if ((def.shape ?? 'box') === 'box') {
    for (const y of [0, h]) for (const z of [-hz, hz]) for (const x of [-hx, hx]) local.push([x, y, z]);
  } else {
    // ramp: bottom 4 corners, top edge at +z
    for (const z of [-hz, hz]) for (const x of [-hx, hx]) local.push([x, 0, z]);
    for (const x of [-hx, hx]) local.push([x, h, hz]);
  }
  return local.map(([x, y, z]) => { const [rx, rz] = rotY(x, z, yaw); return { x: px + rx, y: py + y, z: pz + rz }; });
}

export function buildBrush(def: BrushDef, index: number): Brush {
  const [px, py, pz] = def.p;
  const [w, h, d] = def.s;
  const yaw = (def.yaw ?? 0) * DEG;
  const hx = w / 2, hz = d / 2;
  const planes: Plane[] = [];
  const add = (lx: number, ly: number, lz: number, ox: number, oy: number, oz: number) => {
    // local normal & local point on plane -> world
    const l = Math.hypot(lx, ly, lz);
    const [nx, nz] = rotY(lx / l, lz / l, yaw);
    const n = { x: nx, y: ly / l, z: nz };
    const [wx, wz] = rotY(ox, oz, yaw);
    planes.push({ n, d: n.x * (px + wx) + n.y * (py + oy) + n.z * (pz + wz) });
  };
  add(0, -1, 0, 0, 0, 0);
  add(1, 0, 0, hx, 0, 0);
  add(-1, 0, 0, -hx, 0, 0);
  add(0, 0, 1, 0, 0, hz);
  if ((def.shape ?? 'box') === 'box') {
    add(0, 1, 0, 0, h, 0);
    add(0, 0, -1, 0, 0, -hz);
  } else {
    // sloped face: rises from (z=-hz,y=0) to (z=+hz,y=h)
    add(0, d, -h, 0, 0, -hz);
  }
  const verts = brushVerts(def);
  const min = { x: Infinity, y: Infinity, z: Infinity }, max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const v of verts) {
    min.x = Math.min(min.x, v.x); min.y = Math.min(min.y, v.y); min.z = Math.min(min.z, v.z);
    max.x = Math.max(max.x, v.x); max.y = Math.max(max.y, v.y); max.z = Math.max(max.z, v.z);
  }
  // Axial bevel planes: make the box-vs-brush Minkowski expansion tight for rotated brushes.
  const axial: [number, number, number, number][] = [
    [1, 0, 0, max.x], [-1, 0, 0, -min.x], [0, 1, 0, max.y], [0, -1, 0, -min.y], [0, 0, 1, max.z], [0, 0, -1, -min.z],
  ];
  for (const [x, y, z, dd] of axial) {
    if (!planes.some((p) => p.n.x * x + p.n.y * y + p.n.z * z > 0.9999)) planes.push({ n: { x, y, z }, d: dd });
  }
  return { index, def, planes, min, max, flags: def.flags ?? 0, verts };
}
