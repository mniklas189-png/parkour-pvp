import { Cosmetics, FINISH_BY_ID, SKIN_BY_ID, WEAPON_PRICES, WeaponId, WEAPONS } from '@vr/shared';

/**
 * Shop wallet: credits earned by playing, owned items and equipped cosmetics (stored on this device).
 * Finishes are bought once and can be applied to any weapon.
 */
export type ItemKind = 'weapon' | 'finish' | 'skin';
export interface Wallet {
  credits: number;
  /** Lifetime credits earned (profile stat). */
  earned: number;
  owned: string[];
  fin: Partial<Record<WeaponId, string>>;
  skin: string;
}

const KEY = 'vr.shop.v1';
export const START_CREDITS = 1500;

function load(): Wallet {
  const base: Wallet = { credits: START_CREDITS, earned: 0, owned: [], fin: {}, skin: 'runner' };
  try { const raw = localStorage.getItem(KEY); if (raw) return { ...base, ...JSON.parse(raw) }; } catch { /* */ }
  return base;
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
  if (kind === 'weapon') return WEAPON_PRICES[id as WeaponId] ?? 0;
  if (kind === 'finish') return FINISH_BY_ID[id]?.price ?? 0;
  return SKIN_BY_ID[id]?.price ?? 0;
}
export function owns(kind: ItemKind, id: string) { return price(kind, id) === 0 || wallet.owned.includes(key(kind, id)); }
export const weaponUnlocked = (id: WeaponId) => owns('weapon', id);

export function buy(kind: ItemKind, id: string): boolean {
  if (owns(kind, id)) return true;
  const p = price(kind, id);
  if (wallet.credits < p) return false;
  wallet.credits -= p;
  wallet.owned.push(key(kind, id));
  save();
  return true;
}

export function equipFinish(w: WeaponId, finishId: string) {
  if (!WEAPONS[w] || !owns('finish', finishId)) return;
  if (finishId === 'factory') delete wallet.fin[w]; else wallet.fin[w] = finishId;
  save();
}
export function equipSkin(id: string) { if (owns('skin', id)) { wallet.skin = id; save(); } }
export const equippedFinish = (w: WeaponId): string => wallet.fin[w] ?? 'factory';
export const cosmetics = (): Cosmetics => ({ skin: wallet.skin, fin: { ...wallet.fin } });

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
