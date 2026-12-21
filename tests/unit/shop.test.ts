import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PROFILE_ART, CATALOG, CRATES, DUPLICATE_REFUND, RARITIES, WEAPON_PRICES, crateItems, crateOdds, crateOnly, itemKey, rollCrate,
  FINISHES, SKINS, FLUX_SKINS, BLADE_MODELS, sanitizeCosmetics,
} from '@vr/shared';

/** A tiny seeded generator so the odds tests are repeatable. */
function seeded(seed: number) { return () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296; }

describe('crates', () => {
  it('lists every exclusive in at least one crate and never sells it', () => {
    const exclusive = CATALOG.filter(i => i.crate);
    expect(exclusive.length).toBeGreaterThan(20);
    for (const item of exclusive) {
      expect(CRATES.some(c => crateItems(c.id).includes(item)), item.name).toBe(true);
      expect(crateOnly(item.kind, item.id)).toBe(item.crate);
    }
    // Skins, finishes, knives and knife finishes all have exclusives.
    for (const kind of ['skin', 'finish', 'knife', 'blade'] as const) expect(exclusive.some(i => i.kind === kind), kind).toBe(true);
  });

  it('keeps Flux, the factory finish and the starter character free', () => {
    expect(CATALOG.find(i => i.kind === 'blade' && i.id === 'flux')).toBeUndefined();
    expect(BLADE_MODELS.filter(b => b.price === 0).map(b => b.id)).toEqual(['flux']);
    expect(Object.keys(WEAPON_PRICES)).toHaveLength(12);
  });

  it('respects each crate\'s rarity floor and exclusivity', () => {
    const random = seeded(7);
    for (const crate of CRATES) {
      const counts: Record<string, number> = {};
      for (let i = 0; i < 3000; i++) {
        const { item } = rollCrate(crate.id, () => false, random);
        counts[item.rarity] = (counts[item.rarity] ?? 0) + 1;
        expect(crateItems(crate.id)).toContain(item);
        if (crate.tieredOnly) expect(item.crate ?? item.dropTier).toBeDefined();
        expect(crate.odds[item.rarity]).toBeGreaterThan(0);
      }
      for (const r of RARITIES) if (crate.odds[r] > 0) expect(counts[r] ?? 0, `${crate.id} ${r}`).toBeGreaterThan(0);
      expect(crateOdds(crate.id).reduce((n, [, pct]) => n + pct, 0)).toBeGreaterThanOrEqual(99);
    }
  });

  it('rerolls duplicates and pays credits when nothing new is left', () => {
    const owned = new Set<string>();
    const have = (i: { kind: any; id: string }) => owned.has(itemKey(i.kind, i.id));
    const random = seeded(3);
    const fresh = rollCrate('supply', have, random);
    expect(fresh.duplicate).toBe(false);
    expect(fresh.refund).toBe(0);
    for (const i of crateItems('apex')) owned.add(itemKey(i.kind, i.id));
    const dupe = rollCrate('apex', have, random);
    expect(dupe.duplicate).toBe(true);
    expect(dupe.refund).toBe(DUPLICATE_REFUND[dupe.item.rarity]);
  });

  it('only sends cosmetics the server knows how to draw', () => {
    const cos = sanitizeCosmetics({ skin: 'oni', blade: 'zenith', fin: { kestrel: 'obsidian', knife: 'voidwave' } });
    expect(cos).toMatchObject({ skin: 'oni', blade: 'zenith', fin: { kestrel: 'obsidian', knife: 'voidwave' } });
    for (const f of FINISHES) expect(f.colors.length).toBeGreaterThanOrEqual(f.id === 'factory' ? 0 : 1);
    expect(new Set(SKINS.map(s => s.id)).size).toBe(SKINS.length);
    expect(new Set(FLUX_SKINS.map(s => s.id)).size).toBe(FLUX_SKINS.length);
  });
});

/** Fresh copy of the wallet module on top of a fake localStorage. */
async function loadShop(stored?: object) {
  const data = new Map<string, string>();
  if (stored) data.set('vr.shop.v1', JSON.stringify(stored));
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) });
  vi.resetModules();
  const shop = await import('../../apps/client/src/game/shop');
  return { shop, data };
}

describe('wallet', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-14T10:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('resets old loadouts once, refunds guns and keeps cosmetics', async () => {
    const old = { credits: 100, earned: 5, owned: ['weapon:helix', 'weapon:vandal', 'skin:ash', 'finish:arctic'], blade: 'raven', skin: 'ash', fin: { kestrel: 'arctic' }, wheel: [] };
    const { shop, data } = await loadShop(old);
    expect(shop.wallet.owned.sort()).toEqual(['finish:arctic', 'skin:ash']);
    expect(shop.wallet.credits).toBe(100 + WEAPON_PRICES.helix! + WEAPON_PRICES.vandal!);
    expect(shop.wallet.blade).toBe('flux');
    expect(shop.wallet.skin).toBe('ash');
    expect(shop.wallet.resetRefund).toBe(WEAPON_PRICES.helix! + WEAPON_PRICES.vandal!);
    expect(shop.ownedLoadout(['helix', 'quasar'])).toEqual(['kestrel', 'p9']);
    expect(shop.owns('weapon', 'helix')).toBe(false);
    // A reload must not refund again.
    const saved = JSON.parse(data.get('vr.shop.v1')!);
    expect(saved.ver).toBe(2);
    const again = await loadShop(saved);
    expect(again.shop.wallet.credits).toBe(shop.wallet.credits);
  });

  it('starts new players with 1,500 credits and only the starter kit', async () => {
    const { shop } = await loadShop();
    expect(shop.wallet.credits).toBe(1500);
    expect(shop.wallet.resetRefund).toBeUndefined();
    expect(shop.owns('blade', 'flux')).toBe(true);
    expect(shop.owns('blade', 'crescent')).toBe(false);
    expect(shop.owns('weapon', 'kestrel')).toBe(true);
    expect(shop.owns('weapon', 'vandal')).toBe(false);
    shop.equipBlade('raven');
    expect(shop.wallet.blade).toBe('flux');
  });

  it('refuses to sell crate exclusives, even to a rich player', async () => {
    const { shop } = await loadShop();
    shop.wallet.credits = 1e6;
    for (const item of CATALOG.filter(i => i.crate)) {
      expect(shop.price(item.kind, item.id)).toBe(Infinity);
      expect(shop.buy(item.kind, item.id)).toBe(false);
      expect(shop.owns(item.kind, item.id)).toBe(false);
    }
    expect(shop.wallet.credits).toBe(1e6);
    shop.equipSkin('regent');
    expect(shop.wallet.skin).toBe('runner');
  });

  it('sells the same wallpapers awarded by crates without charging owners again', async () => {
    const { shop } = await loadShop();
    const { selectArt } = await import('../../apps/client/src/game/profile');
    for (const { id, price, dropTier, crate } of PROFILE_ART.background) {
      if (crate) {
        expect(shop.buy('background', id)).toBe(false);
        expect(shop.price('background', id)).toBe(Infinity);
        continue;
      }
      expect(shop.price('background', id)).toBe(price);
      if (!price) { expect(shop.owns('background', id)).toBe(true); continue; }
      expect(dropTier).toBeDefined();
      shop.wallet.credits = price - 1;
      expect(shop.buy('background', id)).toBe(false);
      shop.wallet.credits = price;
      expect(shop.buy('background', id)).toBe(true);
      expect(shop.wallet.credits).toBe(0);
      expect(selectArt('background', id)).toBe(true);
      expect(shop.owns('background', id)).toBe(true);
      shop.wallet.credits = price;
      expect(shop.buy('background', id)).toBe(true);
      expect(shop.wallet.credits).toBe(price);
    }
  });

  it('starts with one portrait and includes a portrait with every skin, including existing saves', async () => {
    const { shop } = await loadShop();
    const { profile, selectArt, replaceProfile } = await import('../../apps/client/src/game/profile');
    const unlocked = () => PROFILE_ART.portrait.filter(i => shop.owns('portrait', i.id)).map(i => i.id);
    expect(unlocked()).toEqual(['runner']);
    expect(profile.portrait).toBe('runner');
    expect(shop.buy('portrait', 'ash')).toBe(false);
    expect(selectArt('portrait', 'ash')).toBe(false);
    expect(shop.buy('skin', 'ash')).toBe(true);
    expect(unlocked()).toEqual(['runner', 'ash']);
    for (const skin of SKINS) {
      expect(PROFILE_ART.portrait.some(item => item.id === skin.id)).toBe(true);
      expect(CATALOG.some(item => item.kind === 'portrait' && item.id === skin.id)).toBe(false);
      shop.replaceWallet({ ver: 2, owned: ['skin:' + skin.id] });
      expect(selectArt('portrait', skin.id)).toBe(true);
      replaceProfile({ portrait: skin.id });
      expect(profile.portrait).toBe(skin.id);
    }
    shop.replaceWallet({ ver: 2, owned: ['portrait:scout', 'background:orbit'] });
    replaceProfile({ portrait: 'scout', background: 'orbit' });
    expect(profile).toMatchObject({ portrait: 'scout', background: 'orbit' });
    expect(shop.owns('skin', 'scout')).toBe(false);
    expect(unlocked()).toEqual(['runner', 'scout']);
    replaceProfile({ portrait: 'regent' });
    expect(profile.portrait).toBe('runner');
  });

  it('grants each special portrait and wallpaper through its advertised crate', async () => {
    const { shop } = await loadShop();
    const { profile, replaceProfile, selectArt } = await import('../../apps/client/src/game/profile');
    shop.wallet.credits = 100000;
    for (const kind of ['portrait', 'background'] as const) {
      expect(shop.owns(kind, 'missing')).toBe(false);
      for (const item of PROFILE_ART[kind]) {
        const { id, rarity } = item;
        const crate = item.crate ?? item.dropTier;
        if (kind === 'portrait' && !crate) continue;
        if (crate) {
          expect(selectArt(kind, id)).toBe(false);
          replaceProfile({ [kind]: id, lobbySlot: 2 });
          expect(profile[kind]).toBe(PROFILE_ART[kind][0].id);
          expect(profile.lobbySlot).toBe(0);
          const bucket = crateItems(crate).filter(i => i.rarity === rarity);
          const odds = crateOdds(crate);
          const start = odds.slice(0, odds.findIndex(([r]) => r === rarity)).reduce((n, [, pct]) => n + pct, 0);
          const random = vi.spyOn(Math, 'random').mockReturnValueOnce((start + 0.5) / 100)
            .mockReturnValueOnce((bucket.findIndex(i => i.kind === kind && i.id === id) + 0.5) / bucket.length);
          try {
            expect(shop.openCrate(crate)?.item).toEqual(item);
          } finally { random.mockRestore(); }
          if (kind === 'portrait') expect(shop.owns('skin', id)).toBe(false);
        }
        expect(selectArt(kind, id)).toBe(true);
        replaceProfile({ ...profile, lobbySlot: 1 });
        expect(profile[kind]).toBe(id);
        expect(profile.lobbySlot).toBe(1);
      }
    }
  });

  it('pays for a crate, grants a new item and counts it', async () => {
    const { shop } = await loadShop();
    const res = shop.openCrate('supply')!;
    expect(res.duplicate).toBe(false);
    expect(shop.owns(res.item.kind, res.item.id)).toBe(true);
    expect(shop.wallet.credits).toBe(1500 - 450);
    expect(shop.wallet.opened).toBe(1);
    shop.wallet.credits = 100;
    expect(shop.openCrate('supply')).toBeNull();
    expect(shop.wallet.credits).toBe(100);
  });

  it('gives a daily gift once a day with a growing streak', async () => {
    const { shop } = await loadShop();
    expect(shop.dailyGift().claimed).toBe(false);
    expect(shop.claimDaily()).toBe(shop.DAILY_BASE);
    expect(shop.claimDaily()).toBe(0);
    expect(shop.dailyGift().claimed).toBe(true);
    vi.setSystemTime(new Date('2026-12-15T09:00:00Z'));
    expect(shop.dailyGift()).toMatchObject({ claimed: false, streak: 2 });
    expect(shop.claimDaily()).toBe(shop.DAILY_BASE + shop.DAILY_STEP);
    vi.setSystemTime(new Date('2026-12-20T09:00:00Z'));
    expect(shop.dailyGift().streak).toBe(1);
  });

  it('shows the same discounted offers all day and rotates them', async () => {
    const { shop } = await loadShop();
    const morning = shop.offers();
    vi.setSystemTime(new Date('2026-12-14T23:30:00Z'));
    expect(shop.offers()).toEqual(morning);
    expect(morning).toHaveLength(4);
    expect(new Set(morning.map(o => o.kind)).size).toBe(4);
    for (const o of morning) { expect(o.crate).toBeUndefined(); expect(o.sale).toBeLessThan(o.price); expect(o.percent).toBeGreaterThanOrEqual(20); }
    const seen = new Set<string>();
    for (let d = 0; d < 8; d++) { vi.setSystemTime(new Date(Date.UTC(2026, 11, 15 + d, 12))); shop.offers().forEach(o => seen.add(o.id)); }
    expect(seen.size).toBeGreaterThan(8);
  });

  it('sells an offer at its discount and rejects invented prices', async () => {
    const { shop } = await loadShop();
    const [offer] = shop.offers();
    shop.wallet.credits = 5000;
    expect(shop.buy(offer.kind, offer.id, 1)).toBe(false);
    expect(shop.buyOffer(offer)).toBe(true);
    expect(shop.wallet.credits).toBe(5000 - offer.sale);
    expect(shop.owns(offer.kind, offer.id)).toBe(true);
  });
});
