import { BLADE_MODELS, CrateId, FINISHES, FLUX_SKINS, Rarity, SKINS, WEAPON_PRICES } from './cosmetics';
import { WEAPONS, WeaponId } from './weapons/defs';

/**
 * Shop catalogue and crate rules (pure data, no randomness unless a roll function is called).
 * Everything that can be owned is a CatalogItem; crates draw from the same list the Catalog shows.
 */
export type ArtKind = 'portrait' | 'background';
export type ItemKind = ArtKind | 'weapon' | 'finish' | 'skin' | 'emote' | 'knife' | 'blade';

export interface CatalogItem {
  kind: ItemKind;
  id: string;
  name: string;
  rarity: Rarity;
  /** Listed price. Crate exclusives keep a nominal value but are never sold. */
  price: number;
  /** Exclusive to crates, starting at this tier. */
  crate?: CrateId;
  /** Also sold in the catalog, with drops starting at this tier. */
  dropTier?: CrateId;
}

export const RARITIES: Rarity[] = ['common', 'rare', 'epic', 'legendary'];

/** Guns carry a rarity based on what they cost. */
export function weaponRarity(id: WeaponId): Rarity {
  const price = WEAPON_PRICES[id] ?? 0;
  return price < 700 ? 'common' : price < 1000 ? 'rare' : price < 1500 ? 'epic' : 'legendary';
}

// A portrait is independent of the playable skin with the same name.
export const PROFILE_ART: Record<ArtKind, CatalogItem[]> = {
  portrait: [
    ...['ash', 'nightfall', 'regent', 'warden', 'oni', 'voltage', 'phantom', 'tundra'].map((id): CatalogItem =>
      ({ kind: 'portrait', id, name: SKINS.find(s => s.id === id)!.name, price: 0, rarity: 'common' })),
    { kind: 'portrait', id: 'scout', name: 'Scout', price: 500, rarity: 'rare', crate: 'supply' },
    { kind: 'portrait', id: 'cinder', name: 'Cinder', price: 900, rarity: 'epic', crate: 'prime' },
    { kind: 'portrait', id: 'specter', name: 'Specter', price: 900, rarity: 'epic', crate: 'prime' },
    { kind: 'portrait', id: 'valkyrie', name: 'Valkyrie', price: 1500, rarity: 'legendary', crate: 'apex' },
  ],
  background: [
    { kind: 'background', id: 'afterglow', name: 'Blue Hour', price: 0, rarity: 'common' },
    { kind: 'background', id: 'urban', name: 'Meridian', price: 0, rarity: 'common' },
    { kind: 'background', id: 'riptide', name: 'Riptide', price: 500, rarity: 'rare', dropTier: 'supply' },
    { kind: 'background', id: 'solstice', name: 'Solstice', price: 500, rarity: 'rare', dropTier: 'supply' },
    { kind: 'background', id: 'sundial', name: 'Sundial', price: 900, rarity: 'epic', dropTier: 'prime' },
    { kind: 'background', id: 'orbit', name: 'Event Horizon', price: 1500, rarity: 'legendary', dropTier: 'apex' },
  ],
};

/** Every item that costs something or comes from a crate. Starter items are not listed. */
export const CATALOG: CatalogItem[] = [
  ...Object.values(PROFILE_ART).flat().filter(i => i.price > 0),
  ...(Object.keys(WEAPON_PRICES) as WeaponId[]).map((id): CatalogItem =>
    ({ kind: 'weapon', id, name: WEAPONS[id].name, rarity: weaponRarity(id), price: WEAPON_PRICES[id]! })),
  ...FINISHES.filter(f => f.price > 0 || f.crate).map((f): CatalogItem =>
    ({ kind: 'finish', id: f.id, name: f.name, rarity: f.rarity, price: f.price, crate: f.crate })),
  ...SKINS.filter(s => s.price > 0 || s.crate).map((s): CatalogItem =>
    ({ kind: 'skin', id: s.id, name: s.name, rarity: s.rarity, price: s.price, crate: s.crate })),
  ...FLUX_SKINS.filter(s => s.price > 0 || s.crate).map((s): CatalogItem =>
    ({ kind: 'knife', id: s.id, name: s.name, rarity: s.rarity, price: s.price, crate: s.crate })),
  ...BLADE_MODELS.filter(b => b.price > 0 || b.crate).map((b): CatalogItem =>
    ({ kind: 'blade', id: b.id, name: b.name, rarity: b.rarity, price: b.price, crate: b.crate })),
];

export const itemKey = (kind: ItemKind, id: string) => `${kind}:${id}`;
export const catalogItem = (kind: ItemKind, id: string) => CATALOG.find(i => i.kind === kind && i.id === id);
/** Which crate (if any) an item is locked behind. Undefined means it can be bought. */
export const crateOnly = (kind: ItemKind, id: string): CrateId | undefined => catalogItem(kind, id)?.crate;

export interface CrateDef {
  id: CrateId;
  name: string;
  cost: number;
  /** Accent colour used by the shop. */
  color: string;
  blurb: string;
  /** Relative odds for each rarity. */
  odds: Record<Rarity, number>;
  /** Apex draws from tiered rewards, including wallpapers. */
  tieredOnly: boolean;
}

export const CRATES: CrateDef[] = [
  { id: 'supply', name: 'Supply Crate', cost: 450, color: '#c4864a', tieredOnly: false,
    blurb: 'Guns, finishes, characters, knives, profile pictures and lobby backgrounds.',
    odds: { common: 55, rare: 32, epic: 11, legendary: 2 } },
  { id: 'prime', name: 'Prime Crate', cost: 1100, color: '#5aa8ff', tieredOnly: false,
    blurb: 'Rare or better every time. Holds Prime exclusives you cannot buy.',
    odds: { common: 0, rare: 50, epic: 40, legendary: 10 } },
  { id: 'apex', name: 'Apex Crate', cost: 2400, color: '#ffb338', tieredOnly: true,
    blurb: 'Epic and legendary rewards, including exclusive gear and animated wallpapers.',
    odds: { common: 0, rare: 0, epic: 60, legendary: 40 } },
];
export const crateDef = (id: CrateId) => CRATES.find(c => c.id === id)!;

const TIER: Record<CrateId, number> = { supply: 0, prime: 1, apex: 2 };

/** Items a crate can hand out. */
export function crateItems(id: CrateId): CatalogItem[] {
  const def = crateDef(id), tier = TIER[id];
  return CATALOG.filter(item => {
    const minimum = item.crate ?? item.dropTier;
    return def.odds[item.rarity] > 0 && (minimum ? TIER[minimum] <= tier : !def.tieredOnly);
  });
}

/** Credits returned when a crate drops something already owned. */
export const DUPLICATE_REFUND: Record<Rarity, number> = { common: 80, rare: 200, epic: 450, legendary: 1000 };

export interface CrateRoll { item: CatalogItem; duplicate: boolean; refund: number }

/**
 * Roll one crate. A duplicate is rerolled twice before it is accepted, so new players rarely see them.
 * `random` is injectable for tests. Duplicates pay credits by rarity.
 */
export function rollCrate(id: CrateId, owns: (item: CatalogItem) => boolean, random: () => number = Math.random): CrateRoll {
  const def = crateDef(id), pool = crateItems(id);
  const total = RARITIES.reduce((n, k) => n + def.odds[k], 0);
  const pickRarity = () => {
    let r = random() * total, last = 0;
    for (const [i, k] of RARITIES.entries()) {
      if (!def.odds[k]) continue;
      last = i;
      if ((r -= def.odds[k]) < 0) return i;
    }
    return last;
  };
  const draw = (): CatalogItem => {
    // A rarity with nothing in it falls back to the nearest one that has items.
    const at = pickRarity();
    for (let d = 0; d < RARITIES.length; d++) {
      for (const i of d ? [at - d, at + d] : [at]) {
        const bucket = pool.filter(item => item.rarity === RARITIES[i]);
        if (bucket.length) return bucket[Math.floor(random() * bucket.length)];
      }
    }
    return pool[Math.floor(random() * pool.length)];
  };
  let item = draw();
  for (let tries = 0; tries < 2 && owns(item); tries++) item = draw();
  const duplicate = owns(item);
  return { item, duplicate, refund: duplicate ? DUPLICATE_REFUND[item.rarity] : 0 };
}

/** Odds as whole percentages for display. */
export function crateOdds(id: CrateId): [Rarity, number][] {
  const odds = crateDef(id).odds, total = RARITIES.reduce((n, k) => n + odds[k], 0);
  return RARITIES.filter(k => odds[k] > 0).map(k => [k, Math.round(odds[k] / total * 100)]);
}
