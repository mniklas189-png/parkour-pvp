import { bladeModel, fluxSkin, EMOTES, Cosmetics, FINISH_BY_ID, SKIN_BY_ID, WEAPON_PRICES, WeaponId, WEAPONS } from '@vr/shared';

/**
 * Shop wallet: credits earned by playing, owned items and equipped cosmetics (stored on this device).
 * Finishes are bought once and can be applied to any weapon.
 */
export type ItemKind = 'weapon' | 'finish' | 'skin' | 'emote' | 'knife';
export interface Wallet {
  credits: number;
  /** Lifetime credits earned (profile stat). */
  earned: number;
  owned: string[];
  fin: Partial<Record<WeaponId, string>>;
  blade: string;
  skin: string;
  wheel: string[];
}

const KEY = 'vr.shop.v1';
export const START_CREDITS = 1500;

export const WHEEL_SIZE = 8;
const defaultWheel = EMOTES.slice(0, WHEEL_SIZE).map(e => e.id);
function load(): Wallet {
  const base: Wallet = { credits: START_CREDITS, earned: 0, owned: [], fin: {}, blade: 'flux', skin: 'runner', wheel: [...defaultWheel] };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const saved: Wallet = { ...base, ...JSON.parse(raw) };
    if (!Array.isArray(saved.owned) || !Number.isFinite(saved.credits)) return base;
    if (!Array.isArray(saved.wheel) || saved.wheel.length !== WHEEL_SIZE || new Set(saved.wheel).size !== WHEEL_SIZE ||
        !saved.wheel.every(id => EMOTES.some(e => e.id === id && (!e.price || saved.owned.includes('emote:' + id))))) saved.wheel = base.wheel;
    saved.blade = bladeModel(saved.blade).id;
    return saved;
  } catch { return base; }
}
export const wallet: Wallet = load();
const listeners = new Set<() => void>();
export function onWallet(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn); }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(wallet)); } catch { /* */ }
  for (const f of listeners) f();
}

const key = (kind: ItemKind, id: string) => `${kind}:${id}`;
export function price(kind: ItemKind, id: string): number {
  if (kind === 'knife') return fluxSkin(id).id === id ? fluxSkin(id).price : Infinity;
  if (kind === 'emote') return EMOTES.find(e => e.id === id)?.price ?? 0;
  if (kind === 'weapon') return WEAPON_PRICES[id as WeaponId] ?? 0;
  if (kind === 'finish') return FINISH_BY_ID[id]?.price ?? 0;
  return SKIN_BY_ID[id]?.price ?? 0;
}
export function owns(kind: ItemKind, id: string) { return price(kind, id) === 0 || wallet.owned.includes(key(kind, id)); }
export const weaponUnlocked = (id: WeaponId) => owns('weapon', id);

// Older saved profiles could equip any of the formerly free guns.
export function ownedLoadout(slots: readonly string[]): [WeaponId, WeaponId] {
  const valid = (slot:number, type:'primary'|'secondary', starter:WeaponId) => {
    const id = slots[slot] as WeaponId;
    return WEAPONS[id]?.slot === type && weaponUnlocked(id) ? id : starter;
  };
  return [valid(0,'primary','kestrel'),valid(1,'secondary','p9')];
}

export function buy(kind: ItemKind, id: string): boolean {
  if (kind === 'emote' && !EMOTES.some(e => e.id === id)) return false;
  if (owns(kind, id)) return true;
  const p = price(kind, id);
  if (wallet.credits < p) return false;
  wallet.credits -= p;
  wallet.owned.push(key(kind, id));
  if (kind === 'emote') {
    const freeSlot = wallet.wheel.findIndex(e => defaultWheel.includes(e));
    wallet.wheel[Math.max(0, freeSlot)] = id;
  }
  save();
  return true;
}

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
    for (const f of listeners) f();
  }
});

export function equipFinish(w: WeaponId, finishId: string) {
  if (!WEAPONS[w] || !owns(w === 'knife' ? 'knife' : 'finish', finishId)) return;
  if (finishId === 'factory') delete wallet.fin[w]; else wallet.fin[w] = finishId;
  save();
}
export function equipBlade(id: string) { wallet.blade = bladeModel(id).id; save(); }
export function equipSkin(id: string) { if (owns('skin', id)) { wallet.skin = id; save(); } }
export const equippedFinish = (w: WeaponId): string => wallet.fin[w] ?? 'factory';
export const cosmetics = (): Cosmetics => ({ blade: wallet.blade, skin: wallet.skin, fin: { ...wallet.fin } });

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
