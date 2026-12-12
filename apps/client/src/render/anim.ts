/** Small animation helpers shared by the avatars, the viewmodel and the emote effects. */
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
export const smooth = (x: number) => x * x * (3 - 2 * x);
/** Smoothstep of t over [a, b]. */
export const ss = (t: number, a: number, b: number) => smooth(seg(t, a, b));
/** 0 → 1 → 0 over [a, b]. */
export const bell = (t: number, a: number, b: number) => (t <= a || t >= b ? 0 : Math.sin(Math.PI * (t - a) / (b - a)));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Shortest equivalent angle in (-π, π]. */
export const wrapAngle = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/**
 * Keyframes: rows of [time, ...values]. Writes the smoothstep-interpolated values at `t` into `out`.
 * Before the first / after the last key the end values hold.
 */
export function keys(t: number, rows: readonly (readonly number[])[], out: number[]): number[] {
  const n = rows[0].length - 1;
  let i = 0;
  while (i < rows.length - 2 && t > rows[i + 1][0]) i++;
  const a = rows[i], b = rows[Math.min(i + 1, rows.length - 1)];
  const k = a === b ? 0 : smooth(seg(t, a[0], b[0]));
  for (let j = 0; j < n; j++) out[j] = a[j + 1] + (b[j + 1] - a[j + 1]) * k;
  return out;
}

// ---------------------------------------------------------------- knife attacks
/**
 * Flux knife swings. Keyframes over the swing (0..1): first-person offsets of the weapon root
 * [dx, dy, dz, rx, ry, rz]. The third-person avatar reuses them (scaled) for the hand and torso.
 * `hit` is the stretch of the swing that leaves a light trail.
 */
export interface KnifeSwing { name: string; keys: number[][]; hit: [number, number] }
export const KNIFE_SWING_TIME = 0.48;
export const KNIFE_SWINGS: KnifeSwing[] = [
  { name: 'slash', hit: [0.16, 0.5], keys: [
    [0, 0, 0, 0, 0, 0, 0], [0.18, 0.07, 0.03, 0.03, 0.05, -0.45, -0.35], [0.42, -0.3, 0.05, -0.18, -0.05, 0.38, 1.5],
    [0.7, -0.25, 0.03, -0.15, 0, 0.32, 1.38], [1, 0, 0, 0, 0, 0, 0]] },
  { name: 'backhand', hit: [0.18, 0.52], keys: [
    [0, 0, 0, 0, 0, 0, 0], [0.2, -0.17, 0.06, -0.09, 0.1, 0.3, 1.6], [0.45, 0.2, -0.01, -0.12, -0.05, -0.55, 1.25],
    [0.72, 0.16, 0, -0.1, 0, -0.45, 1.1], [1, 0, 0, 0, 0, 0, 0]] },
  { name: 'chop', hit: [0.18, 0.5], keys: [
    [0, 0, 0, 0, 0, 0, 0], [0.2, 0.04, 0.17, 0.05, 0.95, 0.1, 0.35], [0.44, -0.16, -0.13, -0.2, -0.85, 0.25, 0.7],
    [0.72, -0.12, -0.1, -0.16, -0.7, 0.2, 0.6], [1, 0, 0, 0, 0, 0, 0]] },
  { name: 'stab', hit: [0.22, 0.48], keys: [
    [0, 0, 0, 0, 0, 0, 0], [0.22, 0.02, -0.03, 0.09, 0.25, -0.1, -0.15], [0.42, -0.06, 0.03, -0.3, -0.55, 0.12, 0.2],
    [0.62, -0.05, 0.02, -0.26, -0.5, 0.1, 0.18], [1, 0, 0, 0, 0, 0, 0]] },
  { name: 'rising', hit: [0.18, 0.5], keys: [
    [0, 0, 0, 0, 0, 0, 0], [0.2, -0.1, -0.13, 0, -0.45, 0.3, 1.0], [0.44, 0.12, 0.13, -0.13, 0.75, -0.3, -0.25],
    [0.72, 0.1, 0.1, -0.1, 0.6, -0.25, -0.2], [1, 0, 0, 0, 0, 0, 0]] },
];

/** Pick the next swing from the shot's seed, never the same one twice in a row (every viewer agrees). */
export function nextSwing(seed: number, prev: number): number {
  const n = KNIFE_SWINGS.length;
  let v = (seed >>> 0) % n;
  if (v === prev) v = (v + 1 + ((seed >>> 8) % (n - 1))) % n;
  return v;
}
