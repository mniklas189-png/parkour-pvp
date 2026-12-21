import {
  bladeModel, fluxSkin, EMOTES, Cosmetics, FINISH_BY_ID, SKIN_BY_ID, WEAPON_PRICES, WeaponId, WEAPONS, BLADE_MODELS,
  PROFILE_ART, CATALOG, CatalogItem, CrateId, CrateRoll, ItemKind, crateDef, crateOnly, itemKey, rollCrate,
} from '@vr/shared';

/**
 * Shop wallet: credits earned by playing, owned items and equipped cosmetics (stored on this device).
 * Finishes are bought once and can be applied to any weapon. Crate exclusives can only be won.
 */
export type { ItemKind };
export interface Wallet {
  credits: number;
  /** Lifetime credits earned (profile stat). */
  earned: number;
  owned: string[];
  fin: Partial<Record<WeaponId, string>>;
  blade: string;
  skin: string;
  wheel: string[];
  /** Save format. Versions below 2 predate crates and starter-only loadouts. */
  ver: number;
  /** UTC day of the last daily gift and the current run of consecutive days. */
  daily: { day: number; streak: number };
  /** Crates opened so far. */
  opened: number;
  /** Credits refunded by the loadout reset, shown once. */
  resetRefund?: number;
}

const KEY = 'vr.shop.v1';
export const START_CREDITS = 1500;
/** Bump when the saved wallet needs another one-time migration. */
const WALLET_VERSION = 2;

export const WHEEL_SIZE = 8;
const defaultWheel = EMOTES.slice(0, WHEEL_SIZE).map(e => e.id);
/**
 * One-time loadout reset: everyone goes back to Kestrel, P9 and the Flux knife, and every other gun or
 * knife has to be bought or won again. Credits spent on guns are refunded in full.
 */
function resetLoadout(w: Wallet) {
  let refund = 0;
  w.owned = w.owned.filter(k => {
    if (!k.startsWith('weapon:')) return true;
    refund += WEAPON_PRICES[k.slice(7) as WeaponId] ?? 0;
    return false;
  });
  w.credits += refund;
  w.blade = 'flux';
  w.resetRefund = refund;
}

const fresh = (): Wallet => ({ credits: START_CREDITS, earned: 0, owned: [], fin: {}, blade: 'flux', skin: 'runner', wheel: [...defaultWheel],
  ver: WALLET_VERSION, daily: { day: 0, streak: 0 }, opened: 0 });

/** Check and migrate a saved wallet (from this device or from an account). */
function normalize(parsed: any): Wallet {
  const base = fresh();
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return base;
  const saved: Wallet = { ...base, ...parsed, ver: Number(parsed.ver) || 1 };
  if (!Array.isArray(saved.owned) || !Number.isFinite(saved.credits)) return base;
  saved.owned = saved.owned.filter(k => typeof k === 'string');
  if (!Number.isFinite(saved.earned)) saved.earned = 0;
  if (!Number.isFinite(saved.opened)) saved.opened = 0;
  if (!saved.fin || typeof saved.fin !== 'object') saved.fin = {};
  if (!saved.daily || !Number.isFinite(saved.daily.day) || !Number.isFinite(saved.daily.streak)) saved.daily = base.daily;
  if (saved.ver < WALLET_VERSION) {
    resetLoadout(saved);
    saved.ver = WALLET_VERSION;
  }
  if (!Array.isArray(saved.wheel) || saved.wheel.length !== WHEEL_SIZE || new Set(saved.wheel).size !== WHEEL_SIZE ||
      !saved.wheel.every(id => EMOTES.some(e => e.id === id && (!e.price || saved.owned.includes('emote:' + id))))) saved.wheel = base.wheel;
  const model = bladeModel(saved.blade);
  saved.blade = model.price === 0 || saved.owned.includes(itemKey('blade', model.id)) ? model.id : 'flux';
  if (typeof saved.skin !== 'string') saved.skin = 'runner';
  return saved;
}

function load(): Wallet {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh();
    const parsed = JSON.parse(raw);
    const saved = normalize(parsed);
    // Persist a migration right away so another open tab reads the migrated wallet instead of repeating it.
    if ((Number(parsed?.ver) || 1) < WALLET_VERSION) try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* */ }
    return saved;
  } catch { return fresh(); }
}
export const wallet: Wallet = load();
const listeners = new Set<(external?: boolean) => void>();
export function onWallet(fn: (external?: boolean) => void) { listeners.add(fn); return () => listeners.delete(fn); }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(wallet)); } catch { /* */ }
  for (const f of listeners) f();
}

const key = itemKey;
/** Listed value, including crate exclusives (which are never sold). */
export function listPrice(kind: ItemKind, id: string): number {
  if (kind === 'portrait' || kind === 'background') return PROFILE_ART[kind].find(i => i.id === id)?.price ?? Infinity;
  if (kind === 'knife') return fluxSkin(id).id === id ? fluxSkin(id).price : Infinity;
  if (kind === 'emote') return EMOTES.find(e => e.id === id)?.price ?? 0;
  if (kind === 'weapon') return WEAPON_PRICES[id as WeaponId] ?? 0;
  if (kind === 'finish') return FINISH_BY_ID[id]?.price ?? 0;
  if (kind === 'blade') return BLADE_MODELS.find(b => b.id === id)?.price ?? Infinity;
  return SKIN_BY_ID[id]?.price ?? Infinity;
}
/** What it costs to buy right now. Infinity means it cannot be bought (crate exclusive). */
export function price(kind: ItemKind, id: string): number {
  if (kind === 'portrait' && SKIN_BY_ID[id]?.price) return Infinity;
  return crateOnly(kind, id) ? Infinity : listPrice(kind, id);
}
export function owns(kind: ItemKind, id: string): boolean {
  // Retain standalone portraits won before they were bundled with skins.
  if (wallet.owned.includes(key(kind, id))) return true;
  if (kind === 'portrait' && Object.hasOwn(SKIN_BY_ID, id)) return owns('skin', id);
  return price(kind, id) === 0;
}
export { crateOnly };
export const weaponUnlocked = (id: WeaponId) => owns('weapon', id);

// Older saved profiles could equip any of the formerly free guns.
export function ownedLoadout(slots: readonly string[]): [WeaponId, WeaponId] {
  const valid = (slot:number, type:'primary'|'secondary', starter:WeaponId) => {
    const id = slots[slot] as WeaponId;
    return WEAPONS[id]?.slot === type && weaponUnlocked(id) ? id : starter;
  };
  return [valid(0,'primary','kestrel'),valid(1,'secondary','p9')];
}

function grant(kind: ItemKind, id: string) {
  wallet.owned.push(key(kind, id));
  if (kind === 'emote') {
    const freeSlot = wallet.wheel.findIndex(e => defaultWheel.includes(e));
    wallet.wheel[Math.max(0, freeSlot)] = id;
  }
}

export function buy(kind: ItemKind, id: string, cost = price(kind, id)): boolean {
  if (kind === 'emote' && !EMOTES.some(e => e.id === id)) return false;
  if (owns(kind, id)) return true;
  // Crate exclusives are never sold, and a custom cost is only honoured for today's offers.
  if (!Number.isFinite(price(kind, id)) || wallet.credits < cost) return false;
  if (cost !== price(kind, id) && !offers().some(o => o.kind === kind && o.id === id && o.sale === cost)) return false;
  wallet.credits -= cost;
  grant(kind, id);
  save();
  return true;
}

// ---- crates
export interface CrateResult extends CrateRoll { crate: CrateId }
/** Pay for a crate and open it. Returns null if you cannot afford it. */
export function openCrate(id: CrateId): CrateResult | null {
  const def = crateDef(id);
  if (wallet.credits < def.cost) return null;
  wallet.credits -= def.cost;
  const roll = rollCrate(id, it => owns(it.kind, it.id));
  if (roll.duplicate) wallet.credits += roll.refund;
  else grant(roll.item.kind, roll.item.id);
  wallet.opened++;
  save();
  return { ...roll, crate: id };
}

// ---- daily gift and rotating offers
const DAY = 86_400_000;
export const utcDay = (now = Date.now()) => Math.floor(now / DAY);
export const msToNextDay = (now = Date.now()) => (utcDay(now) + 1) * DAY - now;
export const DAILY_BASE = 100, DAILY_STEP = 25, DAILY_MAX_STEPS = 6;

export function dailyGift(now = Date.now()) {
  const day = utcDay(now), claimed = wallet.daily.day === day;
  const streak = claimed ? wallet.daily.streak : wallet.daily.day === day - 1 ? wallet.daily.streak + 1 : 1;
  return { claimed, streak, reward: DAILY_BASE + DAILY_STEP * Math.min(DAILY_MAX_STEPS, streak - 1), msLeft: msToNextDay(now) };
}
export function claimDaily(now = Date.now()): number {
  const gift = dailyGift(now);
  if (gift.claimed) return 0;
  wallet.daily = { day: utcDay(now), streak: gift.streak };
  wallet.credits += gift.reward;
  save();
  return gift.reward;
}

export interface Offer extends CatalogItem { sale: number; percent: number }
/** Four discounted items, one per category, chosen from the day number so everyone sees the same ones. */
export function offers(now = Date.now()): Offer[] {
  let seed = (utcDay(now) * 2654435761) >>> 0;
  const rand = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const kinds = (['weapon', 'finish', 'skin', 'knife', 'blade'] as ItemKind[]).sort(() => rand() - 0.5).slice(0, 4);
  const out: Offer[] = [];
  for (const kind of kinds) {
    const pool = CATALOG.filter(i => i.kind === kind && !i.crate);
    if (!pool.length) continue;
    const item = pool[Math.floor(rand() * pool.length)], percent = [20, 25, 30, 40, 50][Math.floor(rand() * 5)];
    out.push({ ...item, percent, sale: Math.max(10, Math.round(item.price * (100 - percent) / 1000) * 10) });
  }
  return out;
}
export const buyOffer = (o: Offer) => buy(o.kind, o.id, o.sale);

export function equippedEmotes() {
  return wallet.wheel.map(id => EMOTES.findIndex(e => e.id === id));
}

export function equipEmote(id: string, slot: number) {
  if (!EMOTES.some(e => e.id === id) || !owns('emote', id) || !wallet.wheel[slot]) return;
  const old = wallet.wheel.indexOf(id);
  if (old >= 0) wallet.wheel[old] = wallet.wheel[slot];
  wallet.wheel[slot] = id;
  save();
}

if (typeof window !== 'undefined') window.addEventListener('storage', e => {
  if (e.key === KEY) {
    Object.assign(wallet, load());
    for (const f of listeners) f(true);
  }
});

export function equipFinish(w: WeaponId, finishId: string) {
  if (!WEAPONS[w] || !owns(w === 'knife' ? 'knife' : 'finish', finishId)) return;
  if (finishId === 'factory') delete wallet.fin[w]; else wallet.fin[w] = finishId;
  save();
}
export function equipBlade(id: string) { if (owns('blade', id)) { wallet.blade = bladeModel(id).id; save(); } }
export function equipSkin(id: string) { if (owns('skin', id)) { wallet.skin = id; save(); } }
export const equippedFinish = (w: WeaponId): string => wallet.fin[w] ?? 'factory';
export const cosmetics = (): Cosmetics => ({ blade: wallet.blade, skin: wallet.skin, fin: { ...wallet.fin } });

/** Swap in another wallet (an account's, or the guest one when signing out). Null starts fresh. */
export function replaceWallet(data: unknown) {
  const next = normalize(data);
  for (const k of Object.keys(wallet)) delete (wallet as unknown as Record<string, unknown>)[k];
  Object.assign(wallet, next);
  save();
}
/** A plain copy of the wallet for the cloud save. */
export function walletData(): Record<string, unknown> {
  const { resetRefund: _, ...rest } = wallet;
  return JSON.parse(JSON.stringify(rest));
}

/** The reset notice is shown once. */
export function clearResetNotice() { delete wallet.resetRefund; save(); }

/** Grant credits; returns the amount actually granted. */
export function award(amount: number): number {
  const n = Math.max(0, Math.round(amount));
  if (!n) return 0;
  wallet.credits += n;
  wallet.earned += n;
  save();
  return n;
}

/** Match payout: kills, headshots, finishing and winning. */
export function matchReward(r: { mode: string; kills: number; headshots: number; won: boolean; rounds?: number }): number {
  if (r.mode === 'duel') return 40 + (r.rounds ?? 0) * 25 + r.kills * 5 + (r.won ? 150 : 0);
  return 40 + r.kills * 12 + r.headshots * 4 + (r.won ? 120 : 0);
}
