import {
  ArtKind, CATALOG, CRATES, CatalogItem, CrateDef, CrateId, FINISH_BY_ID, FLUX_SKINS, ItemKind, RARITIES, SKIN_BY_ID,
  crateDef, crateItems, crateOdds, rollCrate,
} from '@vr/shared';
import {
  buyOffer, claimDaily, dailyGift, equipBlade, equipFinish, equipSkin, offers, openCrate, owns, wallet, Offer, CrateResult,
  DAILY_MAX_STEPS,
} from '../game/shop';
import { finishSwatch } from '../render/finish';
import { crateThumb, itemThumb, ThumbOpts } from '../render/thumbs';
import { settings } from '../engine/settings';
import { audio } from '../audio/audio';
import { h, clear } from './dom';
import { ICONS } from './icons';

/** Everything the storefront needs from the app shell. */
export interface StoreHooks {
  /** Open the catalog on a category, optionally with one item selected. */
  catalog(kind: ItemKind, id?: string): void;
  useArt(kind: ArtKind, id: string): void;
  toast(msg: string): void;
  /** A purchase changed what is owned or equipped: sync the loadout to the running session. */
  changed(): void;
  /** Hover sounds for freshly built buttons. */
  sounds(root: HTMLElement): void;
  /** Where overlays are mounted. This must be inside the menu root so controller navigation can reach it. */
  mount(): HTMLElement;
  /** Move controller focus to a control. */
  focus(el: HTMLElement): void;
}

export const RARITY_COLOR: Record<string, string> = { common: '#9aa0a8', rare: '#7a9cc0', epic: '#b48ad6', legendary: '#e0a84a' };
export const KIND_LABEL: Record<ItemKind, string> = {
  portrait: 'PROFILE PICTURE', background: 'LOBBY BACKGROUND',
  weapon: 'GUN', finish: 'WEAPON FINISH', skin: 'CHARACTER', emote: 'DANCE', knife: 'KNIFE FINISH', blade: 'KNIFE',
};
const CRATE_NAME: Record<CrateId, string> = { supply: 'SUPPLY CRATE', prime: 'PRIME CRATE', apex: 'APEX CRATE' };
export const crateLabel = (id: CrateId) => CRATE_NAME[id];

/** Flat colour swatch for an item: the placeholder while its render loads, and the corner chip on wraps. */
function swatch(kind: ItemKind, id: string): string | null {
  if (kind === 'finish') { const f = FINISH_BY_ID[id]; return f ? finishSwatch(f) : null; }
  if (kind === 'skin') {
    const s = SKIN_BY_ID[id];
    return s ? s.pattern ? finishSwatch({ pattern: s.pattern, colors: s.patternColors ?? [s.armor] })
      : `linear-gradient(135deg, ${s.armor} 0 55%, ${s.armorDark} 55% 78%, ${s.suit} 78%)` : null;
  }
  if (kind === 'knife') {
    const s = FLUX_SKINS.find(k => k.id === id);
    return s ? id === 'prism' ? 'linear-gradient(90deg,#ffdf40,#ff337a,#8431ff,#45eaff)' : `linear-gradient(90deg,${s.colors.join(',')})` : null;
  }
  return null;
}

/**
 * Picture of a shop item rendered from the game model: guns and knives on a diagonal, wraps painted on
 * a gun, knife finishes on the knife and characters wearing the skin. Wraps also get a colour chip.
 */
export function itemArt(kind: ItemKind, id: string, cls = 'st-art', opts: ThumbOpts = {}): HTMLElement {
  const base = import.meta.env.BASE_URL, bg = swatch(kind, id);
  const wrap = h('span', { class: `art ${cls}` });
  const fallback = kind === 'weapon' ? h('img', { class: 'art-wait', src: `${base}models/thumbs/${id}.webp`, alt: '', draggable: false })
    : kind === 'blade' ? h('img', { class: 'art-wait', src: `${base}models/blades/${id}.webp`, alt: '', draggable: false })
    : h('i', { class: 'art-wait swatch', style: `background:${bg ?? '#42464d'}` });
  wrap.append(fallback);
  if (bg && (kind === 'finish' || kind === 'knife')) wrap.append(h('i', { class: 'art-chip', style: `background:${bg}`, title: 'Finish colours' }));
  itemThumb(kind, id, opts, wrap)?.then(url => {
    const img = h('img', { class: 'art-img', src: url, alt: '', draggable: false });
    img.addEventListener('load', () => { wrap.classList.add('ready'); fallback.remove(); }, { once: true });
    wrap.prepend(img);
  }).catch(() => {});
  return wrap;
}

/** Rendered crate (closed, with the open state stacked behind it for the reveal). */
export function crateArt(id: CrateId): HTMLElement {
  const pic = h('span', { class: 'crate-pic', innerHTML: crateSvg(id) });
  const closed = h('img', { class: 'ci-closed', alt: '', draggable: false }), open = h('img', { class: 'ci-open', alt: '', draggable: false });
  Promise.all([crateThumb(id, false, pic), crateThumb(id, true, pic)]).then(([a, b]) => {
    closed.src = a; open.src = b;
    closed.addEventListener('load', () => pic.classList.add('ready'), { once: true });
    pic.append(closed, open);
  }).catch(() => {});
  return pic;
}

export function hours(ms: number) {
  const m = Math.max(0, Math.floor(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
}

/** Flat crate drawing shown until the rendered crate is ready. */
function crateSvg(id: CrateId, open = false) {
  const p = {
    supply: { wood: '#a5723f', dark: '#6a4524', lid: '#b98450', metal: '#c3ccd6', gem: '#ffcf8a' },
    prime: { wood: '#3d5a7b', dark: '#22364c', lid: '#4b6d94', metal: '#d6e8ff', gem: '#82c4ff' },
    apex: { wood: '#b4802c', dark: '#704b14', lid: '#cf9a3b', metal: '#fff0a8', gem: '#ffd65c' },
  }[id];
  const planks = [100, 124, 148].map(y => `<path d="M36 ${y}h128" stroke="${p.dark}" stroke-width="2.4" opacity=".55"/>`).join('');
  const rivets = [[56, 92], [56, 146], [144, 92], [144, 146], [56, 120], [144, 120]]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6" fill="${p.dark}"/>`).join('');
  return `<svg class="crate-svg${open ? ' open' : ''}" viewBox="0 0 200 190" aria-hidden="true">
    <ellipse cx="100" cy="176" rx="82" ry="9" fill="#000" opacity=".4"/>
    <path d="M30 84h140l-6 82H36z" fill="${p.wood}"/>${planks}
    <rect x="46" y="82" width="20" height="86" fill="${p.metal}"/><rect x="134" y="82" width="20" height="86" fill="${p.metal}"/>
    <rect x="46" y="82" width="20" height="86" fill="#000" opacity=".12"/><rect x="134" y="82" width="20" height="86" fill="#000" opacity=".12"/>
    ${rivets}
    <g class="crate-lid"><path d="M24 54Q100 30 176 54l-4 32H28z" fill="${p.lid}"/>
      <rect x="46" y="48" width="20" height="38" fill="${p.metal}"/><rect x="134" y="48" width="20" height="38" fill="${p.metal}"/>
      <path d="M24 54Q100 30 176 54" fill="none" stroke="${p.dark}" stroke-width="3" opacity=".6"/></g>
    <rect x="86" y="74" width="28" height="34" rx="4" fill="${p.metal}"/><rect x="86" y="74" width="28" height="34" rx="4" fill="none" stroke="${p.dark}" stroke-width="2"/>
    <circle cx="100" cy="88" r="5" fill="${p.gem}"/><rect x="97.5" y="90" width="5" height="12" fill="${p.dark}"/>
  </svg>`;
}

function coinsArt() {
  const coin = (x: number, y: number, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><ellipse cx="0" cy="6" rx="34" ry="12" fill="#a8480f"/>
    <ellipse cx="0" cy="0" rx="34" ry="12" fill="#ff9a3a"/><ellipse cx="0" cy="-1" rx="25" ry="7.5" fill="#ffd27a"/><path d="M-5 -4h10v6h-10z" fill="#c95a14"/></g>`;
  return `<svg class="coins-svg" viewBox="0 0 160 120" aria-hidden="true">${coin(80, 92, 1.1)}${coin(80, 72, 1.1)}${coin(80, 52, 1.1)}${coin(52, 100, .8)}${coin(112, 98, .8)}</svg>`;
}

function section(id: string, title: string, sub: string | null) {
  const timer = h('span', { class: 'st-timer mono' }, sub);
  return { timer, head: h('header', { class: 'st-head' }, h('h2', null, title), sub !== null ? timer : null), id };
}

// Listen on the entire menu so the gutters outside the shelf still scroll it.
// Keep the listener scoped to this screen so it disappears on navigation.
export function scrollAtEdges(screen: HTMLElement, rail: HTMLElement) {
  let speed = 0, raf = 0, last = 0;
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    rail.classList.remove('gliding');
  };
  const step = (now: number) => {
    const end = rail.scrollWidth - rail.clientWidth;
    if (!rail.isConnected || (speed > 0 ? rail.scrollLeft >= end - 1 : rail.scrollLeft <= 1)) {
      stop();
      return;
    }
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    rail.scrollLeft += speed * dt;
    raf = requestAnimationFrame(step);
  };
  screen.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || e.buttons || rail.scrollWidth <= rail.clientWidth) return stop();
    const r = rail.getBoundingClientRect();
    if (e.clientY < r.top || e.clientY > r.bottom) return stop();
    const zone = Math.min(140, r.width * .14);
    const left = Math.max(0, e.clientX - r.left), right = Math.max(0, r.right - e.clientX);
    if (Math.min(left, right) >= zone) return stop();
    speed = (right < left ? 1 : -1) * (120 + 780 * (1 - Math.min(left, right) / zone));
    if (raf) return;
    last = performance.now();
    rail.classList.add('gliding');
    raf = requestAnimationFrame(step);
  });
  screen.addEventListener('pointerleave', stop);
  screen.addEventListener('pointerdown', stop);
}

/** The shop home: a horizontally scrolling shelf of today's gift, offers, crates and the catalog. */
export function storefront(hooks: StoreHooks): HTMLElement {
  const rail = h('div', { class: 'store-rail' });
  const tabs = h('nav', { class: 'store-tabs', 'aria-label': 'Shop sections' });
  const root = h('div', { class: 'store' }, rail, tabs);
  const sections = new Map<string, HTMLElement>();
  let confirm = '';
  const timers: { el: HTMLElement; text: () => string }[] = [];

  const build = () => {
    const keepScroll = rail.scrollLeft;
    clear(rail); timers.length = 0; sections.clear();
    const gift = dailyGift();

    // ---- daily gift
    const g = section('gift', 'DAILY GIFT', gift.claimed ? `NEXT IN ${hours(dailyGift().msLeft)}` : 'READY');
    timers.push({ el: g.timer, text: () => { const d = dailyGift(); return d.claimed ? `NEXT IN ${hours(d.msLeft)}` : 'READY'; } });
    const days = Array.from({ length: DAILY_MAX_STEPS + 1 }, (_, i) => h('i', { class: i < gift.streak - (gift.claimed ? 0 : 1) ? 'on' : i === gift.streak - 1 && !gift.claimed ? 'next' : '' }));
    const claim = h('button', { class: `btn primary st-claim${gift.claimed ? ' disabled' : ''}`, 'data-id': 'claim', disabled: gift.claimed, onclick: () => {
      const n = claimDaily();
      if (!n) return;
      audio.play('kill', .7, 1.3, 'ui');
      hooks.toast(`Daily gift: +${n} CR`);
      build();
    } }, gift.claimed ? 'CLAIMED' : 'CLAIM FREE');
    rail.append(h('section', { class: 'st-sec st-gift', 'data-sec': 'gift' }, g.head,
      h('div', { class: 'st-gift-card' }, h('div', { class: 'st-gift-art', innerHTML: coinsArt() }),
        h('b', { class: 'st-gift-amt mono' }, '+' + gift.reward + ' CR'),
        h('div', { class: 'st-streak', 'aria-label': `Day ${gift.streak} streak` }, ...days),
        h('small', null, gift.claimed ? `Day ${gift.streak} · come back tomorrow for more` : gift.streak > 1 ? `Day ${gift.streak} streak · gifts grow each day` : 'Claim every day for a bigger gift'),
        claim)));

    // ---- special offers
    const list = offers();
    const o = section('offers', 'SPECIAL OFFERS', `RESETS IN ${hours(gift.msLeft)}`);
    timers.push({ el: o.timer, text: () => `RESETS IN ${hours(dailyGift().msLeft)}` });
    rail.append(h('section', { class: 'st-sec st-offers', 'data-sec': 'offers' }, o.head,
      h('div', { class: 'st-offer-row' }, ...list.map(offer => offerCard(offer)))));

    // ---- crates
    const c = section('crates', 'CRATES', 'EXCLUSIVES INSIDE');
    rail.append(h('section', { class: 'st-sec st-crates', 'data-sec': 'crates' }, c.head,
      h('div', { class: 'st-crate-row' }, ...CRATES.map(def => crateCard(def)))));

    // ---- catalog
    const owned = CATALOG.filter(i => owns(i.kind, i.id)).length;
    const k = section('catalog', 'CATALOG', `${owned} / ${CATALOG.length} COLLECTED`);
    rail.append(h('section', { class: 'st-sec st-catalog', 'data-sec': 'catalog' }, k.head,
      h('button', { class: 'st-cat-card', 'data-id': 'catalog', onclick: () => hooks.catalog('weapon') },
        h('div', { class: 'st-cat-grid' }, ...sample().map(i => h('span', { class: owns(i.kind, i.id) ? 'own' : '', style: `--rar:${RARITY_COLOR[i.rarity]}` }, itemArt(i.kind, i.id, 'st-mini', { blade: wallet.blade })))),
        h('div', { class: 'st-cat-foot' }, h('b', null, 'EXPLORE WEAPONS, SKINS, EMOTES & WALLPAPERS'),
          h('span', { class: 'btn primary' }, 'VIEW CATALOG')))));

    for (const sec of rail.querySelectorAll<HTMLElement>('[data-sec]')) sections.set(sec.dataset.sec!, sec);
    clear(tabs);
    tabs.append(...([['gift', 'Daily gift'], ['offers', 'Offers'], ['crates', 'Crates'], ['catalog', 'Catalog']] as const).map(([id, label]) =>
      h('button', { 'data-tab': id, onclick: () => { sections.get(id)?.scrollIntoView({ behavior: settings.reduceMotion ? 'auto' : 'smooth', inline: 'start', block: 'nearest' }); } }, label)));
    hooks.sounds(root);
    rail.scrollLeft = keepScroll;
    syncTabs();
  };

  const syncTabs = () => {
    const x = rail.scrollLeft + rail.clientWidth * .3;
    let active = 'gift';
    for (const [id, el] of sections) if (el.offsetLeft - rail.offsetLeft <= x) active = id;
    if (rail.scrollLeft > 0 && rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 1) active = 'catalog';
    tabs.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === active));
  };
  rail.addEventListener('scroll', syncTabs, { passive: true });
  // Vertical wheel motion scrolls the shelf sideways.
  rail.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { rail.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });

  function sample(): CatalogItem[] {
    const by = new Map<ItemKind, CatalogItem[]>();
    for (const i of [...CATALOG].sort((a, b) => RARITIES.indexOf(b.rarity) - RARITIES.indexOf(a.rarity))) by.set(i.kind, [...(by.get(i.kind) ?? []), i]);
    const out: CatalogItem[] = [];
    for (let n = 0; out.length < 12 && n < 12; n++) for (const list of by.values()) if (list[n * 2] && out.length < 12) out.push(list[n * 2]);
    return out;
  }

  function offerCard(offer: Offer) {
    const key = offer.kind + ':' + offer.id, have = owns(offer.kind, offer.id), confirming = confirm === key;
    const can = wallet.credits >= offer.sale;
    return h('div', { class: `st-offer${have ? ' owned' : ''}`, style: `--rar:${RARITY_COLOR[offer.rarity]}` },
      h('span', { class: 'st-ribbon mono' }, `-${offer.percent}%`),
      h('button', { class: 'st-offer-art', 'aria-label': `View ${offer.name}`, onclick: () => hooks.catalog(offer.kind, offer.id) }, itemArt(offer.kind, offer.id, 'st-art', { shape: 'tall', blade: wallet.blade })),
      h('div', { class: 'st-kind mono' }, `${offer.rarity.toUpperCase()} · ${KIND_LABEL[offer.kind]}`),
      h('div', { class: 'st-name' }, offer.name),
      have ? h('div', { class: 'st-own mono' }, 'OWNED') : h('div', { class: 'st-prices' }, h('s', null, offer.price.toLocaleString()), h('b', null, offer.sale.toLocaleString() + ' CR')),
      have ? null : h('button', { class: `btn primary small${can ? '' : ' disabled'}`, 'data-id': 'offer-' + offer.id, disabled: !can, onclick: () => {
        if (confirm !== key) { confirm = key; build(); return; }
        confirm = '';
        if (buyOffer(offer)) {
          audio.play('kill', .7, 1.2, 'ui');
          if (offer.kind === 'skin') equipSkin(offer.id);
          if (offer.kind === 'knife') equipFinish('knife', offer.id);
          if (offer.kind === 'blade') equipBlade(offer.id);
          hooks.toast(`${offer.name} unlocked`);
          hooks.changed();
        }
        build();
      } }, can ? (confirming ? `Confirm · ${offer.sale.toLocaleString()} CR` : `Buy · ${offer.sale.toLocaleString()} CR`) : `Need ${(offer.sale - wallet.credits).toLocaleString()} more`));
  }

  function crateCard(def: CrateDef) {
    const items = crateItems(def.id), exclusive = items.filter(i => i.crate).length;
    return h('button', { class: 'st-crate', 'data-id': 'crate-' + def.id, style: `--crate:${def.color}`, 'aria-label': `${def.name}, ${def.cost} credits`,
      onclick: () => openCrateOverlay(def.id, hooks, build) },
      h('div', { class: 'st-crate-art' }, crateArt(def.id)),
      h('b', { class: 'st-crate-name' }, def.name),
      h('span', { class: 'st-crate-sub mono' }, `${items.length} ITEMS · ${exclusive} EXCLUSIVE`),
      h('span', { class: 'st-crate-cost mono' }, h('i', { innerHTML: ICONS.credit }), def.cost.toLocaleString()));
  }

  build();
  const tick = setInterval(() => {
    if (!root.isConnected) { clearInterval(tick); return; }
    for (const t of timers) t.el.textContent = t.text();
    if (dailyGift().msLeft < 1000) build();
  }, 1000);
  return root;
}

/** The opening reel: this many tiles, with the prize at REEL_WIN so a few more are still to come after it. */
const REEL_TILES = 58, REEL_WIN = 51, REEL_MS = 6200;
/** Stinger played when the reel lands, by the prize's rarity. */
const STINGER: Record<string, string> = { common: 'reveal_rare', rare: 'reveal_rare', epic: 'reveal_epic', legendary: 'reveal_legendary' };
const NOTE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9 3v10.6A4 4 0 1 0 11 17V7.5h5V3z"/></svg>';

/** Filler items for the reel, weighted by the crate's odds and drawn from at most `unique` different items (each needs a render). */
function reelFillers(id: CrateId, count: number, unique = 12): CatalogItem[] {
  const set: CatalogItem[] = [], out: CatalogItem[] = [];
  for (let n = 0; out.length < count && n < count * 20; n++) {
    const { item } = rollCrate(id, () => false);
    if (!set.includes(item)) { if (set.length >= unique) continue; set.push(item); }
    out.push(item);
  }
  while (out.length < count) out.push(set[out.length % Math.max(1, set.length)] ?? crateItems(id)[0]);
  return out;
}

/** Start rendering the art for these items, in order, so the reel shows renders instead of placeholders. */
function warmArt(items: CatalogItem[]) {
  for (const i of new Set(items)) itemThumb(i.kind, i.id, { blade: wallet.blade })?.catch(() => {});
}

/** One reel tile: the item's art, a rarity glow and bar, and its name. */
function reelTile(item: CatalogItem): HTMLElement {
  const art = item.kind === 'emote' ? h('span', { class: 'art roll-art roll-emote', innerHTML: NOTE_SVG })
    : itemArt(item.kind, item.id, 'roll-art', { blade: wallet.blade });
  return h('div', { class: `roll-tile ${item.rarity}`, style: `--rar:${RARITY_COLOR[item.rarity]}` }, art,
    h('div', { class: 'roll-cap' }, h('small', { class: 'mono' }, KIND_LABEL[item.kind]), h('b', null, item.name)));
}

/**
 * Crate details, then the opening: the crate shakes and its latch pops, then a reel of items spins
 * past a marker, ticking on every tile, and slows to land on the prize (decided before it starts),
 * then the prize card.
 */
export function openCrateOverlay(id: CrateId, hooks: StoreHooks, refresh: () => void = () => {}) {
  document.querySelector('.crate-overlay')?.remove();
  const def = crateDef(id);
  const root = h('div', { class: 'crate-overlay', role: 'dialog', 'aria-label': def.name, style: `--crate:${def.color}` });
  const stage = h('div', { class: 'crate-stage' });
  root.append(stage);
  hooks.mount().append(root);
  let busy = false;
  /** Jumps a spinning reel to its end while one is running. */
  let skipper: (() => void) | null = null;
  /** Bumped by every opening, so timers and frames from an earlier one stop. */
  let token = 0, raf = 0;
  /** Filler items picked ahead of time, so their art can render before the reel needs it. */
  let fillers: CatalogItem[] | null = null;
  const warm = () => { fillers = reelFillers(id, REEL_TILES); warmArt(fillers); };
  const close = () => {
    token++; cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey, true);
    root.remove();
    refresh();
  };
  const onKey = (e: KeyboardEvent) => {
    // The menu may have been rebuilt underneath (which removes the overlay): stop listening.
    if (!root.isConnected) { window.removeEventListener('keydown', onKey, true); return; }
    if (skipper && (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter')) {
      e.stopImmediatePropagation(); e.preventDefault();
      skipper();
      return;
    }
    if (e.code !== 'Escape') return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (!busy) close();
  };
  window.addEventListener('keydown', onKey, true);
  root.addEventListener('pointerdown', e => { if (e.target === root && !busy) close(); });

  const details = () => {
    clear(stage);
    const items = crateItems(id), exclusives = items.filter(i => i.crate);
    const left = items.filter(i => !owns(i.kind, i.id)).length;
    const can = wallet.credits >= def.cost;
    const open = h('button', { class: `btn primary${can ? '' : ' disabled'}`, 'data-id': 'open-crate', disabled: !can, onclick: () => run() },
      can ? `Open · ${def.cost.toLocaleString()} CR` : `Need ${(def.cost - wallet.credits).toLocaleString()} more CR`);
    stage.append(
      h('div', { class: 'crate-hero' }, h('div', { class: 'crate-glow' }), h('div', { class: 'crate-art' }, crateArt(id))),
      h('div', { class: 'crate-info' },
        h('div', { class: 'mono crate-crumb' }, 'SHOP / CRATES'),
        h('h2', null, def.name),
        h('p', null, def.blurb),
        h('div', { class: 'crate-odds' }, ...crateOdds(id).map(([rarity, pct]) => h('div', { style: `--rar:${RARITY_COLOR[rarity]}` },
          h('span', { class: 'mono' }, rarity.toUpperCase()), h('i', null, h('b', { style: `width:${pct}%` })), h('em', { class: 'mono' }, pct + '%')))),
        h('p', { class: 'crate-meta mono' }, `${items.length} POSSIBLE ITEMS · ${exclusives.length} CRATE EXCLUSIVES · ${left} NOT OWNED YET`),
        h('p', { class: 'crate-meta mono dim' }, 'DUPLICATES REFUND CREDITS BY RARITY.'),
        h('div', { class: 'crate-strip' }, ...items.filter(i => (i.crate ?? i.dropTier) === id || def.tieredOnly).slice(0, 7).map(i =>
          h('span', { class: owns(i.kind, i.id) ? 'own' : '', title: i.name, style: `--rar:${RARITY_COLOR[i.rarity]}` }, itemArt(i.kind, i.id, 'st-mini', { blade: wallet.blade })))),
        h('div', { class: 'row' }, open, h('button', { class: 'btn', 'data-id': 'crate-close', onclick: close }, 'Close'))));
    hooks.sounds(stage);
    hooks.focus(can ? open : stage.querySelector<HTMLElement>('[data-id=crate-close]')!);
    if (can) warm();
  };

  const reveal = (res: CrateResult, fromReel = false) => {
    const { item } = res, color = RARITY_COLOR[item.rarity];
    clear(stage);
    const can = wallet.credits >= def.cost;
    stage.append(h('div', { class: `crate-reveal ${item.rarity}`, style: `--rar:${color}` },
      h('div', { class: 'crate-flash' }),
      h('div', { class: 'prize' },
        h('span', { class: 'prize-tag mono' }, res.duplicate ? 'DUPLICATE' : 'NEW'),
        h('div', { class: 'prize-art' }, itemArt(item.kind, item.id, 'st-art big', { shape: 'square', blade: wallet.blade })),
        h('div', { class: 'st-kind mono' }, `${item.rarity.toUpperCase()} · ${KIND_LABEL[item.kind]}`),
        h('h2', null, item.name),
        res.duplicate ? h('p', { class: 'prize-note mono' }, `ALREADY OWNED · +${res.refund.toLocaleString()} CR BACK`)
          : item.kind === 'skin' ? h('p', { class: 'prize-note mono' }, 'MATCHING PROFILE PICTURE UNLOCKED')
          : item.crate ? h('p', { class: 'prize-note mono' }, `CRATE EXCLUSIVE · ${crateLabel(item.crate)} TIER`) : null,
        h('div', { class: 'row' },
          h('button', { class: `btn primary${can ? '' : ' disabled'}`, 'data-id': 'open-again', disabled: !can, onclick: () => run() }, can ? `Open another · ${def.cost.toLocaleString()} CR` : 'Not enough CR'),
          h('button', { class: 'btn', 'data-id': 'view-item', onclick: () => {
            close();
            if (item.kind === 'portrait' || item.kind === 'background') hooks.useArt(item.kind, item.id);
            else hooks.catalog(item.kind, item.id);
          } }, item.kind === 'portrait' ? 'Use picture' : item.kind === 'background' ? 'Use background' : res.duplicate ? 'View in catalog' : 'Equip in catalog'),
          h('button', { class: 'btn', 'data-id': 'crate-done', onclick: close }, 'Done')))));
    hooks.sounds(stage);
    // The reel already played the stinger when it landed.
    if (!fromReel) audio.play(STINGER[item.rarity], 1, 1, 'ui');
    hooks.changed();
    hooks.focus(stage.querySelector<HTMLElement>('[data-id=crate-done]')!);
    if (can) warm();
  };

  function run() {
    if (busy) return;
    const res = openCrate(id);
    if (!res) { hooks.toast('Not enough credits'); return; }
    busy = true;
    const my = ++token;
    cancelAnimationFrame(raf);
    const alive = () => my === token && root.isConnected;
    const later = (ms: number, fn: () => void) => setTimeout(() => { if (alive()) fn(); }, ms);
    clear(stage);
    if (settings.reduceMotion) { busy = false; reveal(res); return; }

    // Lay out the reel now: the prize, maybe a better item just past it, and fillers. Its art renders first.
    const { item } = res;
    const tiles = (fillers ?? reelFillers(id, REEL_TILES)).slice(0, REEL_TILES);
    fillers = null;
    tiles[REEL_WIN] = item;
    const better = crateItems(id).filter(i => RARITIES.indexOf(i.rarity) > RARITIES.indexOf(item.rarity));
    if (better.length && Math.random() < .45) tiles[REEL_WIN + 1] = better[Math.floor(Math.random() * better.length)];
    warmArt([item, tiles[REEL_WIN + 1], ...tiles]);

    // 1. The crate rattles, the latch pops and light bursts out.
    const art = h('div', { class: 'crate-art big shake quick' }, crateArt(id));
    stage.append(h('div', { class: 'crate-opening' }, h('div', { class: 'crate-glow strong' }), art));
    later(560, () => {
      const pic = art.querySelector('.crate-pic');
      pic?.classList.add('open'); pic?.querySelector('.crate-svg')?.classList.add('open');
      art.classList.add('burst');
      audio.play('crate_unlock', 1, 1, 'ui');
    });
    later(900, () => art.classList.add('away'));
    later(1180, () => spin(tiles, res, alive, later));
  }

  /** 2. The reel spins and slows onto the prize at REEL_WIN, landing a little off centre like a real reel. */
  function spin(tiles: CatalogItem[], res: CrateResult, alive: () => boolean, later: (ms: number, fn: () => void) => void) {
    const { item } = res;
    const strip = h('div', { class: 'roll-strip' }, ...tiles.map(reelTile));
    const view = h('div', { class: 'roll-window' }, strip, h('div', { class: 'roll-marker' }, h('i'), h('i')));
    const skip = h('button', { class: 'btn small', 'data-id': 'crate-skip' }, 'Skip');
    const roll = h('div', { class: 'crate-roll', style: `--hot:${RARITY_COLOR[tiles[0].rarity]}` },
      h('div', { class: 'roll-head mono' }, h('b', null, def.name.toUpperCase()), ' · UNLOCKING'), view, h('div', { class: 'roll-foot' }, skip));
    clear(stage);
    stage.append(roll);
    hooks.sounds(roll);
    hooks.focus(skip);
    audio.play('emote_whoosh', .45, 1.25, 'ui');

    const els = Array.from(strip.children) as HTMLElement[];
    const tileW = els[0].offsetWidth, step = els[1].offsetLeft - els[0].offsetLeft, mid = view.clientWidth / 2;
    const jitter = (Math.random() * 2 - 1) * tileW * .36;
    const x0 = view.clientWidth * .12, x1 = mid - (REEL_WIN * step + tileW / 2 + jitter);
    const blurOk = settings.quality !== 'low';
    let t0 = performance.now(), last = -1, lastTick = 0, blur = -1, done = false;
    const at = (x: number) => { strip.style.transform = `translate3d(${x.toFixed(1)}px,0,0)`; };
    at(x0);

    skipper = () => { t0 = -1e9; };
    skip.addEventListener('click', () => skipper?.());
    view.addEventListener('click', () => skipper?.());

    const frame = (now: number) => {
      if (!alive()) return;
      const t = Math.min(1, (now - t0) / REEL_MS), skipped = t0 < 0;
      // Quartic ease-out: very fast at first, then a long crawl onto the prize.
      const x = x0 + (x1 - x0) * (1 - (1 - t) ** 4), idx = Math.floor((mid - x) / step);
      at(x);
      // Motion blur while it races (in tiles per second), in half-pixel steps so it rarely re-rasterizes.
      const speed = Math.abs(x1 - x0) * 4 * (1 - t) ** 3 / (REEL_MS / 1000) / step;
      const b = blurOk && !skipped ? Math.min(2.5, Math.floor(speed / 6) * .5) : 0;
      if (b !== blur) { blur = b; strip.style.filter = b ? `blur(${b}px)` : ''; }
      if (idx !== last) {
        els[last]?.classList.remove('hot');
        els[idx]?.classList.add('hot');
        // One tick per frame at most, so a slow frame that skips several tiles does not stutter.
        if (last >= 0 && !skipped && now - lastTick > 26) { audio.play('crate_tick', .6, .97 + Math.random() * .06, 'ui'); lastTick = now; }
        last = idx;
        roll.style.setProperty('--hot', RARITY_COLOR[tiles[idx]?.rarity ?? 'common']);
      }
      if (t < 1) { raf = requestAnimationFrame(frame); return; }
      if (!done) { done = true; land(); }
    };
    raf = requestAnimationFrame(frame);

    // 3. Landed: the prize lights up in its rarity, the rest dims, then the prize card.
    const land = () => {
      skipper = null;
      skip.disabled = true; skip.classList.add('disabled');
      strip.style.filter = '';
      els.forEach(e => e.classList.remove('hot'));
      els[REEL_WIN].classList.add('win');
      roll.classList.add('landed', item.rarity);
      roll.style.setProperty('--hot', RARITY_COLOR[item.rarity]);
      audio.play(STINGER[item.rarity], 1, 1, 'ui');
      if (item.rarity === 'epic' || item.rarity === 'legendary') {
        const n = item.rarity === 'legendary' ? 36 : 18;
        roll.append(h('div', { class: 'roll-sparks', style: `--rar:${RARITY_COLOR[item.rarity]}` }, ...Array.from({ length: n }, () => {
          const a = Math.random() * Math.PI * 2, d = 110 + Math.random() * 280;
          return h('i', { style: `--dx:${(Math.cos(a) * d).toFixed(0)}px;--dy:${(Math.sin(a) * d * .55).toFixed(0)}px;animation-delay:${(Math.random() * .12).toFixed(2)}s` });
        })));
      }
      later(260, () => {
        // Settle onto the middle of the prize.
        strip.style.transition = 'transform .5s cubic-bezier(.3, .8, .3, 1)';
        at(x1 + jitter);
      });
      later(item.rarity === 'legendary' ? 1500 : item.rarity === 'epic' ? 1200 : 1000, () => { busy = false; reveal(res, true); });
    };
  }

  details();
}
