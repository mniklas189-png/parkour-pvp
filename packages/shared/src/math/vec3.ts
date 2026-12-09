/**
 * Minimal allocation-free vector math on plain objects.
 * Kept engine-agnostic so the simulation can be ported (e.g. to Unity/C#) 1:1.
 */
export interface Vec3 { x: number; y: number; z: number }

export const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
export const set = (o: Vec3, x: number, y: number, z: number): Vec3 => { o.x = x; o.y = y; o.z = z; return o; };
export const copy = (o: Vec3, a: Vec3): Vec3 => { o.x = a.x; o.y = a.y; o.z = a.z; return o; };
export const clone = (a: Vec3): Vec3 => ({ x: a.x, y: a.y, z: a.z });
export const add = (o: Vec3, a: Vec3, b: Vec3): Vec3 => { o.x = a.x + b.x; o.y = a.y + b.y; o.z = a.z + b.z; return o; };
export const sub = (o: Vec3, a: Vec3, b: Vec3): Vec3 => { o.x = a.x - b.x; o.y = a.y - b.y; o.z = a.z - b.z; return o; };
export const scale = (o: Vec3, a: Vec3, s: number): Vec3 => { o.x = a.x * s; o.y = a.y * s; o.z = a.z * s; return o; };
/** o = a + b * s */
export const madd = (o: Vec3, a: Vec3, b: Vec3, s: number): Vec3 => { o.x = a.x + b.x * s; o.y = a.y + b.y * s; o.z = a.z + b.z * s; return o; };
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const len = (a: Vec3): number => Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
export const lenXZ = (a: Vec3): number => Math.sqrt(a.x * a.x + a.z * a.z);
export const dist = (a: Vec3, b: Vec3): number => { const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z; return Math.sqrt(dx * dx + dy * dy + dz * dz); };
export const cross = (o: Vec3, a: Vec3, b: Vec3): Vec3 => {
  const x = a.y * b.z - a.z * b.y, y = a.z * b.x - a.x * b.z, z = a.x * b.y - a.y * b.x;
  o.x = x; o.y = y; o.z = z; return o;
};
export const normalize = (o: Vec3, a: Vec3): Vec3 => {
  const l = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
  if (l > 1e-9) { o.x = a.x / l; o.y = a.y / l; o.z = a.z / l; } else { o.x = 0; o.y = 0; o.z = 0; }
  return o;
};
export const lerp = (o: Vec3, a: Vec3, b: Vec3, t: number): Vec3 => {
  o.x = a.x + (b.x - a.x) * t; o.y = a.y + (b.y - a.y) * t; o.z = a.z + (b.z - a.z) * t; return o;
};

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerpN = (a: number, b: number, t: number) => a + (b - a) * t;
export const DEG = Math.PI / 180;
/** Move `cur` toward `target` by at most `maxDelta`. */
export const approach = (cur: number, target: number, maxDelta: number) =>
  cur < target ? Math.min(cur + maxDelta, target) : Math.max(cur - maxDelta, target);
/** Wrap angle into (-PI, PI]. */
export const wrapAngle = (a: number) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };

/** View direction from yaw/pitch (radians). Yaw 0 looks down -Z, positive yaw turns left (three.js convention). */
export const forwardFromAngles = (o: Vec3, yaw: number, pitch: number): Vec3 => {
  const cp = Math.cos(pitch);
  o.x = -Math.sin(yaw) * cp; o.y = Math.sin(pitch); o.z = -Math.cos(yaw) * cp; return o;
};

/** Deterministic hash-based RNG (mulberry32). Same seed => same sequence on client & server. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hash2 = (a: number, b: number) => (Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35)) >>> 0;
