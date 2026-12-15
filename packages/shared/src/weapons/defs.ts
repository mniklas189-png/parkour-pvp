/**
 * Weapon definitions are pure data. To add a weapon: add an entry here,
 * a viewmodel recipe in apps/client/src/render/viewmodels.ts and a sound
 * recording (gun_<id>.mp3) in apps/client/public/sfx. See docs/ADDING_CONTENT.md.
 */
export type WeaponId = 'kestrel' | 'halberd' | 'wisp' | 'breaker' | 'longbow' | 'p9' | 'rook' | 'vandal' | 'talon' | 'hornet' | 'knife' | 'helix' | 'quasar' | 'stratus' | 'relay';
export type WeaponClass = 'AR' | 'SMG' | 'SHOTGUN' | 'SNIPER' | 'PISTOL' | 'LMG' | 'DMR' | 'MELEE' | 'PULSE' | 'ARC';
export type FireMode = 'auto' | 'semi' | 'burst' | 'pump' | 'bolt';

export interface SpreadDef {
  /** Cone half-angles in degrees. */
  hip: number;
  ads: number;
  /** Added at full sprint speed (scaled by horizontal speed). Multiplied by adsMoveMul when aiming. */
  move: number;
  air: number;
  slide: number;
  /** Added per shot, decays at bloomDecay deg/s, capped at bloomMax. */
  bloom: number;
  bloomMax: number;
  bloomDecay: number;
  adsMoveMul: number;
}

export interface WeaponDef {
  id: WeaponId;
  name: string;
  cls: WeaponClass;
  slot: 'primary' | 'secondary' | 'melee';
  mode: FireMode;
  /** Seconds between shots (or bursts). */
  interval: number;
  burstCount?: number;
  burstInterval?: number;
  damage: number;
  pellets: number;
  headMul: number;
  legMul: number;
  falloffStart: number;
  falloffEnd: number;
  falloffMin: number;
  range: number;
  mag: number;
  reload: number;
  reloadEmpty: number;
  /** Shotguns reload shell by shell. */
  perShell?: number;
  adsTime: number;
  /** Camera FOV multiplier while fully aimed. */
  adsFov: number;
  switchTime: number;
  spread: SpreadDef;
  /** Recoil kicks per consecutive shot [pitchUpDeg, yawRightDeg]. Last 4 entries loop. */
  recoil: [number, number][];
  recoilRandom: number;
  /** Fraction of accumulated recoil returned when you stop firing. */
  recoilRecover: number;
  adsRecoilMul: number;
  /** Movement multiplier while ADS (scales input). */
  adsMoveSpeed: number;
  /** Short description shown in the loadout screen. */
  blurb: string;
}

// Helpers to author recoil patterns compactly.
const climb = (n: number, up: number, drift: (i: number) => number): [number, number][] =>
  Array.from({ length: n }, (_, i) => [up * (i < 3 ? 0.8 + i * 0.15 : 1), drift(i)]);

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  kestrel: {
    id: 'kestrel', name: 'KESTREL', cls: 'AR', slot: 'primary', mode: 'auto',
    interval: 0.1, damage: 26, pellets: 1, headMul: 1.75, legMul: 0.85,
    falloffStart: 28, falloffEnd: 55, falloffMin: 0.72, range: 250,
    mag: 28, reload: 1.85, reloadEmpty: 2.3, adsTime: 0.2, adsFov: 0.72, switchTime: 0.45,
    spread: { hip: 2.3, ads: 0.12, move: 1.6, air: 3.2, slide: 1.6, bloom: 0.18, bloomMax: 1.6, bloomDecay: 6, adsMoveMul: 0.35 },
    recoil: climb(18, 0.62, (i) => (i < 6 ? 0.06 : i < 12 ? 0.32 : -0.38)).concat([[0.42, 0.3], [0.42, -0.34], [0.4, 0.28], [0.42, -0.3]]),
    recoilRandom: 0.08, recoilRecover: 0.75, adsRecoilMul: 0.8, adsMoveSpeed: 0.72,
    blurb: 'Full-auto rifle. Learnable climb that kicks right, then left.',
  },
  halberd: {
    id: 'halberd', name: 'HALBERD', cls: 'AR', slot: 'primary', mode: 'burst',
    interval: 0.4, burstCount: 3, burstInterval: 0.062, damage: 31, pellets: 1, headMul: 1.9, legMul: 0.85,
    falloffStart: 40, falloffEnd: 80, falloffMin: 0.8, range: 300,
    mag: 24, reload: 2.0, reloadEmpty: 2.4, adsTime: 0.24, adsFov: 0.6, switchTime: 0.5,
    spread: { hip: 2.6, ads: 0.05, move: 2.0, air: 3.5, slide: 2.0, bloom: 0.1, bloomMax: 0.6, bloomDecay: 5, adsMoveMul: 0.4 },
    recoil: [[0.7, 0.05], [0.8, 0.1], [0.85, 0.12]],
    recoilRandom: 0.05, recoilRecover: 0.95, adsRecoilMul: 0.7, adsMoveSpeed: 0.68,
    blurb: 'Three-round burst. Two clean bursts win mid-range duels.',
  },
  wisp: {
    id: 'wisp', name: 'WISP', cls: 'SMG', slot: 'primary', mode: 'auto',
    interval: 0.065, damage: 17, pellets: 1, headMul: 1.5, legMul: 0.9,
    falloffStart: 12, falloffEnd: 26, falloffMin: 0.6, range: 120,
    mag: 34, reload: 1.55, reloadEmpty: 1.9, adsTime: 0.15, adsFov: 0.82, switchTime: 0.38,
    spread: { hip: 1.55, ads: 0.5, move: 0.55, air: 1.1, slide: 0.0, bloom: 0.12, bloomMax: 1.1, bloomDecay: 7, adsMoveMul: 0.5 },
    recoil: climb(14, 0.36, (i) => Math.sin(i * 0.9) * 0.28).concat([[0.3, 0.24], [0.3, -0.26], [0.28, 0.2], [0.3, -0.22]]),
    recoilRandom: 0.14, recoilRecover: 0.8, adsRecoilMul: 0.85, adsMoveSpeed: 0.82,
    blurb: 'Fast SMG built for slide hip-fire. Accurate on the move.',
  },
  breaker: {
    id: 'breaker', name: 'BREAKER', cls: 'SHOTGUN', slot: 'primary', mode: 'pump',
    interval: 0.82, damage: 17, pellets: 9, headMul: 1.4, legMul: 0.9,
    falloffStart: 5, falloffEnd: 16, falloffMin: 0.25, range: 60,
    mag: 6, reload: 0.5, reloadEmpty: 0.75, perShell: 0.46, adsTime: 0.18, adsFov: 0.85, switchTime: 0.5,
    spread: { hip: 4.6, ads: 3.4, move: 0.5, air: 0.6, slide: 0.0, bloom: 0, bloomMax: 0, bloomDecay: 1, adsMoveMul: 1 },
    recoil: [[3.2, 0.3]],
    recoilRandom: 0.6, recoilRecover: 0.9, adsRecoilMul: 0.85, adsMoveSpeed: 0.8,
    blurb: 'Pump shotgun. A slide-in point-blank shot ends fights.',
  },
  longbow: {
    id: 'longbow', name: 'LONGBOW', cls: 'SNIPER', slot: 'primary', mode: 'bolt',
    interval: 1.25, damage: 118, pellets: 1, headMul: 2.6, legMul: 0.8,
    falloffStart: 200, falloffEnd: 300, falloffMin: 1, range: 400,
    mag: 5, reload: 2.6, reloadEmpty: 3.0, adsTime: 0.32, adsFov: 0.28, switchTime: 0.6,
    spread: { hip: 6.5, ads: 0.0, move: 4.0, air: 9.0, slide: 6.0, bloom: 0, bloomMax: 0, bloomDecay: 1, adsMoveMul: 0.45 },
    recoil: [[4.2, 0.4]],
    recoilRandom: 0.4, recoilRecover: 0.92, adsRecoilMul: 0.8, adsMoveSpeed: 0.55,
    blurb: 'Bolt-action. One-shot headshot at any range. Punishing on the move.',
  },
  p9: {
    id: 'p9', name: 'P9 SIDEARM', cls: 'PISTOL', slot: 'secondary', mode: 'semi',
    interval: 0.12, damage: 24, pellets: 1, headMul: 1.9, legMul: 0.85,
    falloffStart: 18, falloffEnd: 40, falloffMin: 0.7, range: 150,
    mag: 15, reload: 1.25, reloadEmpty: 1.5, adsTime: 0.14, adsFov: 0.85, switchTime: 0.28,
    spread: { hip: 1.1, ads: 0.15, move: 0.8, air: 1.8, slide: 0.8, bloom: 0.55, bloomMax: 2.4, bloomDecay: 5, adsMoveMul: 0.5 },
    recoil: [[1.0, 0.1], [1.05, -0.12]],
    recoilRandom: 0.2, recoilRecover: 0.9, adsRecoilMul: 0.8, adsMoveSpeed: 0.9,
    blurb: 'Reliable semi-auto. Rewards tapping over spamming.',
  },
  rook: {
    id: 'rook', name: 'ROOK', cls: 'PISTOL', slot: 'secondary', mode: 'semi',
    interval: 0.46, damage: 58, pellets: 1, headMul: 1.85, legMul: 0.85,
    falloffStart: 25, falloffEnd: 55, falloffMin: 0.75, range: 200,
    mag: 6, reload: 2.1, reloadEmpty: 2.1, adsTime: 0.18, adsFov: 0.75, switchTime: 0.35,
    spread: { hip: 1.4, ads: 0.0, move: 1.2, air: 2.6, slide: 1.4, bloom: 1.2, bloomMax: 2.4, bloomDecay: 4, adsMoveMul: 0.5 },
    recoil: [[3.0, 0.2]],
    recoilRandom: 0.4, recoilRecover: 0.9, adsRecoilMul: 0.85, adsMoveSpeed: 0.85,
    blurb: 'Heavy revolver. Three body shots or a head and a body.',
  },
  // ---- shop weapons (appended: weapon indices are part of the wire format)
  vandal: {
    id: 'vandal', name: 'VANDAL', cls: 'LMG', slot: 'primary', mode: 'auto',
    interval: 0.086, damage: 23, pellets: 1, headMul: 1.6, legMul: 0.85,
    falloffStart: 30, falloffEnd: 60, falloffMin: 0.75, range: 250,
    mag: 60, reload: 3.4, reloadEmpty: 4.0, adsTime: 0.3, adsFov: 0.7, switchTime: 0.7,
    spread: { hip: 3.0, ads: 0.2, move: 2.2, air: 4.2, slide: 2.6, bloom: 0.1, bloomMax: 1.4, bloomDecay: 5, adsMoveMul: 0.4 },
    recoil: climb(20, 0.42, (i) => Math.sin(i * 0.55) * 0.22).concat([[0.32, 0.18], [0.3, -0.2], [0.32, 0.16], [0.3, -0.18]]),
    recoilRandom: 0.1, recoilRecover: 0.7, adsRecoilMul: 0.7, adsMoveSpeed: 0.55,
    blurb: 'Belt-fed LMG. Sixty rounds of suppression; heavy and slow to aim.',
  },
  talon: {
    id: 'talon', name: 'TALON', cls: 'DMR', slot: 'primary', mode: 'semi',
    interval: 0.24, damage: 52, pellets: 1, headMul: 2.0, legMul: 0.85,
    falloffStart: 60, falloffEnd: 120, falloffMin: 0.85, range: 320,
    mag: 12, reload: 2.2, reloadEmpty: 2.6, adsTime: 0.26, adsFov: 0.45, switchTime: 0.55,
    spread: { hip: 3.4, ads: 0.0, move: 2.6, air: 5.0, slide: 3.6, bloom: 0.5, bloomMax: 1.6, bloomDecay: 4, adsMoveMul: 0.4 },
    recoil: [[1.9, 0.18], [2.0, -0.2]],
    recoilRandom: 0.25, recoilRecover: 0.92, adsRecoilMul: 0.75, adsMoveSpeed: 0.62,
    blurb: 'Marksman rifle with a 3x optic. Three body shots, or two to the head.',
  },
  hornet: {
    id: 'hornet', name: 'HORNET', cls: 'PISTOL', slot: 'secondary', mode: 'auto',
    interval: 0.058, damage: 15, pellets: 1, headMul: 1.5, legMul: 0.9,
    falloffStart: 10, falloffEnd: 22, falloffMin: 0.6, range: 100,
    mag: 22, reload: 1.4, reloadEmpty: 1.7, adsTime: 0.13, adsFov: 0.86, switchTime: 0.26,
    spread: { hip: 1.7, ads: 0.6, move: 0.6, air: 1.3, slide: 0.4, bloom: 0.16, bloomMax: 1.4, bloomDecay: 7, adsMoveMul: 0.5 },
    recoil: climb(12, 0.4, (i) => Math.sin(i * 1.3) * 0.34).concat([[0.36, 0.3], [0.36, -0.32], [0.34, 0.26], [0.36, -0.3]]),
    recoilRandom: 0.18, recoilRecover: 0.85, adsRecoilMul: 0.85, adsMoveSpeed: 0.9,
    blurb: 'Machine pistol. A sidearm that empties fast at close range.',
  },
  knife: {
    id: 'knife', name: 'FLUX KNIFE', cls: 'MELEE', slot: 'melee', mode: 'auto',
    interval: 0.52, damage: 75, pellets: 1, headMul: 1, legMul: 1,
    falloffStart: 2, falloffEnd: 2, falloffMin: 1, range: 2,
    mag: 0, reload: 0, reloadEmpty: 0, adsTime: 1, adsFov: 1, switchTime: 0.2,
    spread: { hip: 0, ads: 0, move: 0, air: 0, slide: 0, bloom: 0, bloomMax: 0, bloomDecay: 0, adsMoveMul: 1 },
    recoil: [[0, 0]], recoilRandom: 0, recoilRecover: 0, adsRecoilMul: 1, adsMoveSpeed: 1,
    blurb: 'A hard-light blade carried by every runner.',
  },
  helix: {
    id: 'helix', name: 'HELIX', cls: 'PULSE', slot: 'primary', mode: 'burst',
    interval: .31, burstCount: 2, burstInterval: .078, damage: 35, pellets: 1, headMul: 1.65, legMul: .9,
    falloffStart: 32, falloffEnd: 78, falloffMin: .72, range: 240,
    mag: 20, reload: 1.72, reloadEmpty: 2.12, adsTime: .19, adsFov: .68, switchTime: .43,
    spread: { hip: 1.8, ads: .08, move: 1.4, air: 2.2, slide: 1.3, bloom: .18, bloomMax: .85, bloomDecay: 4, adsMoveMul: .45 },
    recoil: [[.64, -.13], [.76, .13]], recoilRandom: .06, recoilRecover: .92, adsRecoilMul: .65, adsMoveSpeed: .75,
    blurb: 'A compact graphite frame with twin cyan stripes. Fires two pulses per tap.',
  },
  quasar: {
    id: 'quasar', name: 'QUASAR', cls: 'ARC', slot: 'secondary', mode: 'semi',
    interval: .53, damage: 15, pellets: 6, headMul: 1.35, legMul: .87,
    falloffStart: 6, falloffEnd: 24, falloffMin: .32, range: 52,
    mag: 5, reload: 1.63, reloadEmpty: 1.95, adsTime: .16, adsFov: .84, switchTime: .32,
    spread: { hip: 5, ads: 3.7, move: .8, air: 1.4, slide: .7, bloom: .4, bloomMax: .8, bloomDecay: 4, adsMoveMul: .6 },
    recoil: [[2.3, .19], [2.4, -.18]], recoilRandom: .24, recoilRecover: .88, adsRecoilMul: .85, adsMoveSpeed: .86,
    blurb: 'A bronze-trimmed sidearm that scatters six sparks in a single flash.',
  },
  stratus: {
    id:'stratus', name:'STRATUS', cls:'SMG', slot:'primary', mode:'auto',
    interval:.089, damage:22, pellets:1, headMul:1.55, legMul:.87,
    falloffStart:16, falloffEnd:49, falloffMin:.52, range:134,
    mag:26, reload:1.54, reloadEmpty:1.95, adsTime:.14, adsFov:.8, switchTime:.31,
    spread:{hip:1.35, ads:.19, move:.67, air:1, slide:.5, bloom:.16, bloomMax:1.65,bloomDecay:4.7, adsMoveMul:.51},
    recoil:[[.36,.06],[.47,-.15],[.39,.11],[.35,.04]], recoilRandom:.13,recoilRecover:.83, adsRecoilMul:.71,adsMoveSpeed:.88,
    blurb:'Lightweight and steady in the air. Built for chaining wall runs and slides.',
  },
  relay: {
    id:'relay', name:'RELAY', cls:'PISTOL', slot:'secondary', mode:'burst',
    interval:.39, burstCount:3, burstInterval:.062, damage:21, pellets:1, headMul:1.55, legMul:.85,
    falloffStart:14, falloffEnd:48, falloffMin:.55, range:114,
    mag:15, reload:1.48, reloadEmpty:1.88, adsTime:.14, adsFov:.83, switchTime:.26,
    spread:{hip:1.9, ads:.23, move:1.3, air:1.9, slide:.85, bloom:.25, bloomMax:1.6,bloomDecay:3.7, adsMoveMul:.6},
    recoil:[[.48,.09],[.61,-.14],[.69,.13]],recoilRandom:.1,recoilRecover:.88,adsRecoilMul:.73,adsMoveSpeed:.88,
    blurb:'A three-pulse sidearm with a quick draw and a short pause between bursts.',
  },
};

export const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];
export const PRIMARIES = WEAPON_IDS.filter((w) => WEAPONS[w].slot === 'primary');
export const SECONDARIES = WEAPON_IDS.filter((w) => WEAPONS[w].slot === 'secondary');
export const weaponIndex = (id: WeaponId) => WEAPON_IDS.indexOf(id);

export const MAX_HEALTH = 150;
export const REGEN_DELAY = 4.0;
export const REGEN_RATE = 38;
