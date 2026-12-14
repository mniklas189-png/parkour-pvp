import { WeaponId, WEAPONS } from './weapons/defs';

/**
 * Cosmetics & shop catalogue (pure data, shared so the server can validate what clients send).
 * Purchases are stored locally on each player's device; online, the server only relays which
 * skin/finish someone has equipped so everyone sees it.
 */
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';
/**
 * Items flagged with a crate can only be won from crates, never bought. The tier names the lowest
 * crate that can contain the item; Apex crates hold nothing but exclusives.
 */
export type CrateId = 'supply' | 'prime' | 'apex';
export type Pattern = 'solid' | 'camo' | 'digital' | 'tiger' | 'carbon' | 'hex' | 'fade' | 'damascus';

export interface FinishDef {
  id: string;
  name: string;
  price: number;
  rarity: Rarity;
  pattern: Pattern;
  /** Base + pattern colours (hex). */
  colors: string[];
  /** Pattern size in metres (weapon space). */
  scale?: number;
  /** Paint metalness / roughness. */
  metal?: number;
  rough?: number;
  /** 'full' also paints the metal parts (precious-metal finishes). */
  full?: boolean;
  /** Pattern glow (emissive multiplier on the 2nd colour). */
  glow?: number;
  crate?: CrateId;
}

export interface FluxSkin {
  id: string;
  name: string;
  rarity: Rarity;
  price: number;
  /** Shadow, face, trail, luminous edge. */
  colors: [string, string, string, string];
  blurb: string;
  crate?: CrateId;
}

export const FLUX_SKINS: FluxSkin[] = [
  { id: 'factory', name: 'Solar Flare', rarity: 'common', price: 0, colors: ['#9b1d08','#ff5213','#ff872d','#fff8c0'], blurb: 'The original Flux in glowing amber.' },
  { id: 'glacier', name: 'Glacier', rarity: 'rare', price: 0, colors: ['#143995','#178eee','#32dcff','#eefeff'], blurb: 'Fractured ice with a bright cyan wake.' },
  { id: 'viper', name: 'Viper', rarity: 'rare', price: 350, colors: ['#06242a','#009d65','#99ff35','#f2ffc4'], blurb: 'Acid green chevrons over a deep jade core.' },
  { id: 'sakura', name: 'Sakura', rarity: 'epic', price: 550, colors: ['#6c124e','#ec3980','#ff89bb','#fff0e2'], blurb: 'Cherry blossoms scattered over a rose gradient.' },
  { id: 'nebula', name: 'Nebula', rarity: 'epic', price: 700, colors: ['#1c105d','#6831d6','#be68ff','#7ffaff'], blurb: 'A violet star field streaked with blue light.' },
  { id: 'eclipse', name: 'Eclipse', rarity: 'legendary', price: 950, crate: 'prime', colors: ['#131223','#3b3149','#ffb22f','#fff2ab'], blurb: 'Midnight glass traced with golden rings.' },
  { id: 'prism', name: 'Prism Shift', rarity: 'legendary', price: 1200, crate: 'apex', colors: ['#5b22e8','#ff3588','#4bffda','#ffffff'], blurb: 'A full spectrum of color split across crystalline facets.' },
  { id: 'toxin', name: 'Toxin', rarity: 'rare', price: 400, crate: 'supply', colors: ['#10260c','#3ccb18','#b9ff4c','#f4ffd9'], blurb: 'Radioactive green bleeding out of a dark core.' },
  { id: 'inferno', name: 'Inferno', rarity: 'epic', price: 800, crate: 'prime', colors: ['#2a0505','#e8330c','#ff9a1f','#fff1b8'], blurb: 'A blade left too long in the furnace.' },
  { id: 'voidwave', name: 'Void Wave', rarity: 'legendary', price: 1300, crate: 'apex', colors: ['#050510','#2b1a66','#4aa8ff','#e8f6ff'], blurb: 'Deep-space ink with a cold blue shockwave.' },
  { id: 'goldrush', name: 'Gold Rush', rarity: 'legendary', price: 1300, crate: 'apex', colors: ['#3b2204','#c68a1a','#ffd75c','#fffbe6'], blurb: 'Hammered gold that throws a molten wake.' },
];
export const fluxSkin = (id?: string) => FLUX_SKINS.find(s => s.id === id) ?? FLUX_SKINS[0];

export interface SkinDef {
  id: string;
  name: string;
  price: number;
  rarity: Rarity;
  armor: string;
  armorDark: string;
  suit: string;
  suitDark: string;
  /** Optional pattern painted on the armour plates. */
  pattern?: Pattern;
  patternColors?: string[];
  metal?: number;
  rough?: number;
  blurb: string;
  crate?: CrateId;
}

export const FINISHES: FinishDef[] = [
  { id: 'factory', name: 'Factory', price: 0, rarity: 'common', pattern: 'solid', colors: [] },
  { id: 'arctic', name: 'Arctic', price: 300, rarity: 'common', pattern: 'solid', colors: ['#d9dcdf'], rough: 0.6 },
  { id: 'sand', name: 'Dune', price: 300, rarity: 'common', pattern: 'solid', colors: ['#a08a68'], rough: 0.7 },
  { id: 'olive', name: 'Field Olive', price: 300, rarity: 'common', pattern: 'solid', colors: ['#545a44'], rough: 0.72 },
  { id: 'woodland', name: 'Woodland', price: 600, rarity: 'rare', pattern: 'camo', colors: ['#4d5340', '#2f3328', '#6d6449', '#1c1d19'], scale: 0.09 },
  { id: 'urban', name: 'Urban Digital', price: 600, rarity: 'rare', pattern: 'digital', colors: ['#7b8087', '#4b5057', '#a9adb2', '#2c2f33'], scale: 0.012 },
  { id: 'tiger', name: 'Tiger', price: 800, rarity: 'rare', pattern: 'tiger', colors: ['#b0662e', '#1b1714'], scale: 0.05 },
  { id: 'carbon', name: 'Carbon', price: 900, rarity: 'epic', pattern: 'carbon', colors: ['#2a2c30', '#141517'], scale: 0.006, metal: 0.3, rough: 0.28 },
  { id: 'circuit', name: 'Circuit', price: 1100, rarity: 'epic', pattern: 'hex', colors: ['#1c2027', '#4f86c4'], scale: 0.011, glow: 0.9 },
  { id: 'ember', name: 'Ember Fade', price: 1100, rarity: 'epic', pattern: 'fade', colors: ['#1d1a19', '#d9542b'], scale: 0.5, glow: 0.4 },
  { id: 'cobalt', name: 'Cobalt', price: 1200, rarity: 'epic', pattern: 'solid', colors: ['#2d4f86'], metal: 0.85, rough: 0.25, full: true },
  { id: 'damascus', name: 'Damascus', price: 1800, rarity: 'legendary', crate: 'prime', pattern: 'damascus', colors: ['#8d9196', '#3a3d42'], scale: 0.03, metal: 1, rough: 0.22, full: true },
  { id: 'gold', name: 'Gilded', price: 2400, rarity: 'legendary', crate: 'apex', pattern: 'solid', colors: ['#d4a64a'], metal: 1, rough: 0.18, full: true },
  { id: 'frost', name: 'Frostbite', price: 500, rarity: 'rare', crate: 'supply', pattern: 'camo', colors: ['#dfeaf2', '#9db8cc', '#6f8fa8', '#3b5166'], scale: 0.08 },
  { id: 'savanna', name: 'Savanna', price: 700, rarity: 'rare', crate: 'supply', pattern: 'tiger', colors: ['#c8a24a', '#2a1d0c'], scale: 0.045 },
  { id: 'toxic', name: 'Toxic Circuit', price: 1000, rarity: 'epic', crate: 'prime', pattern: 'hex', colors: ['#14210f', '#7cff2d'], scale: 0.011, glow: 1 },
  { id: 'aurora', name: 'Aurora', price: 1100, rarity: 'epic', crate: 'prime', pattern: 'fade', colors: ['#0c1c3a', '#37f0c0'], scale: 0.5, glow: 0.6 },
  { id: 'crimson', name: 'Crimson Carbon', price: 1000, rarity: 'epic', crate: 'prime', pattern: 'carbon', colors: ['#3a0a10', '#e01b3c'], scale: 0.006, metal: 0.35, rough: 0.26 },
  { id: 'obsidian', name: 'Obsidian', price: 2000, rarity: 'legendary', crate: 'apex', pattern: 'solid', colors: ['#17111f'], metal: 1, rough: 0.12, full: true },
  { id: 'solar', name: 'Solar Flare', price: 2200, rarity: 'legendary', crate: 'apex', pattern: 'fade', colors: ['#ff4d1a', '#ffe06a'], scale: 0.45, glow: 1.1 },
  { id: 'holo', name: 'Holo Hex', price: 2200, rarity: 'legendary', crate: 'apex', pattern: 'hex', colors: ['#1b1230', '#ff4fd8'], scale: 0.011, glow: 1.2, metal: 0.4, rough: 0.3 },
];

export const SKINS: SkinDef[] = [
  { id: 'runner', name: 'Runner', price: 0, rarity: 'common', armor: '#eee8db', armorDark: '#434862', suit: '#262941', suitDark: '#151624', blurb: 'Ivory racing plates over a midnight suit.' },
  { id: 'ash', name: 'Ash', price: 500, rarity: 'common', armor: '#a9adb1', armorDark: '#6c7177', suit: '#3e4248', suitDark: '#26292d', blurb: 'Light grey ceramic plating.' },
  { id: 'scout', name: 'Scout', price: 500, rarity: 'common', armor: '#7a7158', armorDark: '#4f4a3b', suit: '#3c3a31', suitDark: '#262520', blurb: 'Desert field kit.' },
  { id: 'vanguard', name: 'Vanguard', price: 900, rarity: 'rare', armor: '#d6d3cc', armorDark: '#2d4f86', suit: '#23272d', suitDark: '#15171a', blurb: 'Off-white plates over a navy rig.' },
  { id: 'warden', name: 'Warden', price: 900, rarity: 'rare', armor: '#4d5340', armorDark: '#2f3328', suit: '#262820', suitDark: '#181914', pattern: 'camo', patternColors: ['#4d5340', '#2f3328', '#6d6449', '#1c1d19'], blurb: 'Woodland-pattern armour.' },
  { id: 'nightfall', name: 'Nightfall', price: 1400, rarity: 'epic', armor: '#1c1f24', armorDark: '#121417', suit: '#0d0e10', suitDark: '#08090a', metal: 0.4, rough: 0.35, blurb: 'Matte-black stealth plating.' },
  { id: 'cinder', name: 'Cinder', price: 1400, rarity: 'epic', crate: 'prime', armor: '#2b2523', armorDark: '#5e2a1c', suit: '#1a1716', suitDark: '#100e0d', pattern: 'fade', patternColors: ['#2b2523', '#c4522a'], blurb: 'Heat-scorched plates with a molten fade.' },
  { id: 'specter', name: 'Specter', price: 2000, rarity: 'legendary', crate: 'prime', armor: '#8d9196', armorDark: '#3a3d42', suit: '#1d2024', suitDark: '#131518', pattern: 'damascus', patternColors: ['#9a9ea3', '#3a3d42'], metal: 0.9, rough: 0.25, blurb: 'Forged-steel plating, each plate unique.' },
  { id: 'regent', name: 'Regent', price: 2600, rarity: 'legendary', crate: 'apex', armor: '#d4a64a', armorDark: '#2a2c30', suit: '#1b1c1f', suitDark: '#111214', metal: 1, rough: 0.2, blurb: 'Gilded plate for those who have nothing to prove.' },
  { id: 'tundra', name: 'Tundra', price: 700, rarity: 'rare', crate: 'supply', armor: '#c6d4de', armorDark: '#5d7a93', suit: '#2b3a47', suitDark: '#1b2630', blurb: 'Frost-white plates built for the high valleys.' },
  { id: 'phantom', name: 'Phantom', price: 1500, rarity: 'epic', crate: 'prime', armor: '#2a2147', armorDark: '#15102a', suit: '#0f0c1c', suitDark: '#08070f', pattern: 'fade', patternColors: ['#2a2147', '#8a5cff'], blurb: 'Smoked violet plating that fades into the dark.' },
  { id: 'voltage', name: 'Voltage', price: 1500, rarity: 'epic', crate: 'prime', armor: '#1d1f24', armorDark: '#0f1114', suit: '#141519', suitDark: '#0a0b0d', pattern: 'hex', patternColors: ['#1d1f24', '#f2e43a'], blurb: 'Hazard-yellow circuitry over blackened armour.' },
  { id: 'oni', name: 'Oni', price: 2800, rarity: 'legendary', crate: 'apex', armor: '#a3141f', armorDark: '#1a0b0d', suit: '#120708', suitDark: '#0a0405', pattern: 'damascus', patternColors: ['#c4202c', '#2a0b0e'], metal: 0.8, rough: 0.28, blurb: 'Lacquered crimson plate. The mask grins back.' },
  { id: 'valkyrie', name: 'Valkyrie', price: 2800, rarity: 'legendary', crate: 'apex', armor: '#f3ecd8', armorDark: '#b8892f', suit: '#2a2f3d', suitDark: '#171a23', metal: 0.9, rough: 0.22, blurb: 'Polished ivory armour edged in gold.' },
];

/** Weapons that must be bought in the shop (everything else is free). */
export const WEAPON_PRICES: Partial<Record<WeaponId, number>> = {
  stratus: 950, relay: 600, helix: 850, quasar: 650, halberd: 1000, wisp: 750,
  breaker: 900, longbow: 1250, rook: 550, vandal: 1500, talon: 1800, hornet: 1200,
};

export const FINISH_BY_ID: Record<string, FinishDef> = Object.fromEntries(FINISHES.map((f) => [f.id, f]));
export const SKIN_BY_ID: Record<string, SkinDef> = Object.fromEntries(SKINS.map((s) => [s.id, s]));

export interface BladeModel {
  id: string; name: string; style: string; tip: readonly [number, number];
  price: number; rarity: Rarity; crate?: CrateId;
}
/** Flux is the only knife you start with. The rest are bought or won from crates. */
export const BLADE_MODELS: readonly BladeModel[] = [
  { id: 'flux', name: 'Flux', style: 'LIGHT EDGE', tip: [-.027, .377], price: 0, rarity: 'common' },
  { id: 'crescent', name: 'Crescent', style: 'HALO GUARD', tip: [-.135, .32], price: 400, rarity: 'common' },
  { id: 'forklight', name: 'Forklight', style: 'TWIN FANGS', tip: [-.059, .374], price: 400, rarity: 'common' },
  { id: 'raven', name: 'Raven', style: 'TALON RING', tip: [-.168, .301], price: 650, rarity: 'rare' },
  { id: 'razor', name: 'Razor', style: 'AXE FIN', tip: [-.135, .331], price: 650, rarity: 'rare' },
  { id: 'shard', name: 'Shard', style: 'CRYSTAL CLUSTER', tip: [.034, .362], price: 1000, rarity: 'epic', crate: 'prime' },
  { id: 'zenith', name: 'Zenith', style: 'STAR GLASS', tip: [0, .395], price: 1400, rarity: 'legendary', crate: 'apex' },
];
export const bladeModel = (id?: string) => BLADE_MODELS.find(m => m.id === id) ?? BLADE_MODELS[0];

const modelFinishes: Record<string, [string,FluxSkin['colors']]> = {
  raven:['Night Talon',['#0a0c1a','#191d33','#8960ff','#bc97ff']],
  crescent:['Moonrise',['#13265e','#2872ca','#a0eaff','#f8ffff']],
  forklight:['Twin Surge',['#072039','#126361','#19f0b9','#d2fff9']],
  shard:['Amethyst',['#28105a','#8245cd','#ff84ed','#fff0ff']],
  zenith:['Sun Crown',['#ab5206','#ffab36','#ffde75','#fffce5']],
  razor:['Red Shift',['#46041f','#c32246','#ff5262','#fff0da']],
};
export function bladeFinish(model?:string, finish?:string): FluxSkin {
  const skin=fluxSkin(finish);
  const preset=modelFinishes[bladeModel(model).id];
  return skin.id !== 'factory' || !preset ? skin :
    {...skin,name:preset[0],colors:preset[1],blurb:bladeModel(model).name+' signature finish. Included with this model.'};
}

export interface Cosmetics {
  blade?: string;
  skin: string;
  /** Equipped finish per weapon. */
  fin: Partial<Record<WeaponId, string>>;
}

export const DEFAULT_COSMETICS: Cosmetics = { skin: 'runner', fin: {} };

/** Validate untrusted cosmetics from the network. */
export function sanitizeCosmetics(c: unknown): Cosmetics {
  const out: Cosmetics = { skin: 'runner', fin: {} };
  if (!c || typeof c !== 'object') return out;
  const o = c as Record<string, unknown>;
  if (typeof o.skin === 'string' && SKIN_BY_ID[o.skin]) out.skin = o.skin;
  if (typeof o.blade === 'string' && bladeModel(o.blade).id !== 'flux') out.blade = o.blade;
  if (o.fin && typeof o.fin === 'object') {
    for (const [w, f] of Object.entries(o.fin as Record<string, unknown>)) {
      if (typeof f !== 'string' || f === 'factory' || !Object.hasOwn(WEAPONS, w)) continue;
      if (w === 'knife' ? fluxSkin(f).id === f : Object.hasOwn(FINISH_BY_ID, f)) out.fin[w as WeaponId] = f;
    }
  }
  return out;
}

/** Deterministic random-looking cosmetics for bots (so lobbies show off the shop). */
export function botCosmetics(seed: number): Cosmetics {
  const r = (n: number) => ((seed * 2654435761 + n * 40503) >>> 0) % 1000 / 1000;
  const skin = r(1) < 0.45 ? 'runner' : SKINS[1 + Math.floor(r(2) * (SKINS.length - 1))].id;
  const fin: Partial<Record<WeaponId, string>> = {};
  if (r(3) > 0.4) {
    const f = FINISHES[1 + Math.floor(r(4) * (FINISHES.length - 1))].id;
    for (const w of Object.keys(WEAPONS) as WeaponId[]) fin[w] = w === 'knife' ? FLUX_SKINS[Math.floor(r(5)*FLUX_SKINS.length)].id : f;
  }
  return { skin, fin };
}
