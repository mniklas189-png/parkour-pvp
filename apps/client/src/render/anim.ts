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
// Continuous velocity through intermediate poses. Limit the tangent at a
// reversal so neither the hand nor the trail overshoots a designed extreme.
function tangent(prev: number[], key: number[], next: number[], j: number) {
  const a = (key[j]-prev[j]) / (key[0]-prev[0]);
  const b = (next[j]-key[j]) / (next[0]-key[0]);
  return a*b <= 0 ? 0 : 2*a*b / (a+b);
}
export function swingPose(t: number, rows: number[][], out: number[]) {
  let i = 0;
  while (i < rows.length - 2 && t > rows[i+1][0]) i++;
  const a = rows[i], b = rows[i+1], dt = b[0]-a[0], k = seg(t, a[0], b[0]);
  for (let j = 1; j <= 6; j++) {
    const m0 = i > 0 ? tangent(rows[i-1], a, b, j) : 0;
    const m1 = i+2 < rows.length ? tangent(a, b, rows[i+2], j) : 0;
    out[j-1] = mix(a[j], b[j], smooth(k)) + dt*k*(1-k)*((1-k)*m0 - k*m1);
  }
}
export const KNIFE_SWING_TIME = 0.48;
export const KNIFE_SWINGS: KnifeSwing[] = [
  { name: 'slash', hit: [0.16, 0.5], keys: [
    [0, 0, 0, 0, 0, 0, 0], [0.18, 0.07, 0.03, 0.03, 0.05, -0.45, -0.35], [0.32, -.126, .082, -.128, .06, .08, .68], [0.46, -.29, .026, -.17, -.12, .38, 1.41],
    [0.62, -.26, -.016, -.135, -.19, .32, 1.16], [.86, -.055, -.04, -.04, -.1, .05, .06], [1, 0, 0, 0, 0, 0, 0]] },
  { name: 'backhand', hit: [0.18, 0.52], keys: [
    [0, 0, 0, 0, 0, 0, 0], [0.2, -0.17, 0.06, -0.09, 0.1, 0.3, 1.6], [.32, -.024, .085, -.15, .16, -.06, 1.4], [.47, .128, -.012, -.115, -.06, -.46, 1.18],
    [.67, .091, -.052, -.082, -.19, -.36, .86], [.88, .008, -.02, -.01, -.045, -.07, -.06], [1, 0, 0, 0, 0, 0, 0]] },
  { name: 'chop', hit: [0.18, 0.5], keys: [
    [0, 0, 0, 0, 0, 0, 0], [.2, .028, .122, .012, .54, .08, .31], [.33, -.082, .045, -.164, .01, .19, .6], [.47, -.16, -.086, -.175, -.73, .25, .71],
    [.68, -.096, -.058, -.085, -.49, .24, .3], [1, 0, 0, 0, 0, 0, 0]] },
  { name: 'stab', hit: [0.22, 0.48], keys: [
    [0, 0, 0, 0, 0, 0, 0], [0.22, 0.02, -0.03, 0.09, 0.25, -0.1, -0.15], [0.42, -0.06, 0.03, -0.3, -0.55, 0.12, 0.2],
    [.61, -.08, -.01, -.245, -.46, .18, .34], [.85, -.032, -.021, .014, -.045, .076, .075], [1, 0, 0, 0, 0, 0, 0]] },
  { name: 'rising', hit: [0.18, 0.5], keys: [
    [0, 0, 0, 0, 0, 0, 0], [0.2, -0.1, -0.13, 0, -0.45, 0.3, 1.0], [.33, -.03, .025, -.123, .07, .06, .25], [.46, .074, .1, -.126, .52, -.24, -.25],
    [.64, .094, .068, -.06, .38, -.21, -.34], [.84, .016, -.009, -.012, .08, -.03, -.09], [1, 0, 0, 0, 0, 0, 0]] },
];

/** Pick the next swing from the shot's seed, never the same one twice in a row (every viewer agrees). */
export function nextSwing(seed: number, prev: number): number {
  const n = KNIFE_SWINGS.length;
  let v = (seed >>> 0) % n;
  if (v === prev) v = (v + 1 + ((seed >>> 8) % (n - 1))) % n;
  return v;
}
