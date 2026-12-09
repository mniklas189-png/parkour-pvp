import { Vec3 } from '../math/vec3';
import { MOVE } from '../movement/config';
import { HitZone } from '../weapons/system';

/** Hit test result against one player. */
export interface HitResult { t: number; zone: HitZone }

const out: HitResult = { t: 0, zone: HitZone.None };

function rayAabb(o: Vec3, d: Vec3, minx: number, miny: number, minz: number, maxx: number, maxy: number, maxz: number, maxT: number): number {
  let t0 = 0, t1 = maxT;
  const ax = [o.x, o.y, o.z], ad = [d.x, d.y, d.z], mn = [minx, miny, minz], mx = [maxx, maxy, maxz];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(ad[i]) < 1e-9) { if (ax[i] < mn[i] || ax[i] > mx[i]) return -1; continue; }
    let ta = (mn[i] - ax[i]) / ad[i], tb = (mx[i] - ax[i]) / ad[i];
    if (ta > tb) { const t = ta; ta = tb; tb = t; }
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (t0 > t1) return -1;
  }
  return t0;
}

function raySphere(o: Vec3, d: Vec3, cx: number, cy: number, cz: number, r: number, maxT: number): number {
  const ox = o.x - cx, oy = o.y - cy, oz = o.z - cz;
  const b = ox * d.x + oy * d.y + oz * d.z;
  const c = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - c;
  if (disc < 0) return -1;
  const t = -b - Math.sqrt(disc);
  return t >= 0 && t <= maxT ? t : c < 0 ? 0 : -1;
}

/**
 * Ray against a player's hitboxes (feet position + crouch flag).
 * Head: sphere. Torso & legs: boxes. Returns closest hit or null.
 */
export function rayVsPlayer(o: Vec3, d: Vec3, maxT: number, feet: Vec3, crouched: boolean): HitResult | null {
  const k = crouched ? MOVE.crouchHeight / MOVE.standHeight : 1;
  const headY = feet.y + (crouched ? MOVE.crouchEye : MOVE.standEye) + 0.02;
  let best = Infinity, zone = HitZone.None;
  const th = raySphere(o, d, feet.x, headY, feet.z, 0.21, maxT);
  if (th >= 0 && th < best) { best = th; zone = HitZone.Head; }
  const torsoTop = headY - 0.2, torsoBot = feet.y + 0.92 * k;
  const tt = rayAabb(o, d, feet.x - 0.3, torsoBot, feet.z - 0.3, feet.x + 0.3, torsoTop, feet.z + 0.3, maxT);
  if (tt >= 0 && tt < best) { best = tt; zone = HitZone.Body; }
  const tl = rayAabb(o, d, feet.x - 0.24, feet.y, feet.z - 0.24, feet.x + 0.24, torsoBot, feet.z + 0.24, maxT);
  if (tl >= 0 && tl < best) { best = tl; zone = HitZone.Legs; }
  if (zone === HitZone.None) return null;
  out.t = best; out.zone = zone;
  return out;
}
