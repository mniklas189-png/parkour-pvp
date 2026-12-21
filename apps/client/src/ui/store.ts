import {
  ArtKind, CATALOG, CRATES, CatalogItem, CrateDef, CrateId, FINISH_BY_ID, FLUX_SKINS, ItemKind, RARITIES, SKIN_BY_ID,
  crateDef, crateItems, crateOdds, rollCrate, WEAPONS, type WeaponId,
} from '@vr/shared';
import {
  buyOffer, claimDaily, dailyGift, equipBlade, equipFinish, equipSkin, offers, openCrate, owns, wallet, Offer, CrateResult,
  DAILY_MAX_STEPS,
} from '../game/shop';
import { finishSwatch } from '../render/finish';
import { crateThumb, openingCrate, loadOpening, OPENING, itemThumb, ThumbOpts } from '../render/thumbs';
import { settings, saveSettings, haptic } from '../engine/settings';
import './crate.css';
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

export const RARITY_COLOR: Record<string, string> = { common: '#b7c8dc', rare: '#59baff', epic: '#c88aff', legendary: '#ffbc45' };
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
  if (kind === 'emote') return h('span', { class: 'art roll-emote ' + cls, innerHTML: NOTE_SVG });
  const wrap = h('span', { class: `art ${cls}` });
  const fallback = kind === 'skin' ? h('img', { class: 'art-wait skin-fallback', src: `${base}portraits/${id}.webp`, alt: '', draggable: false })
    : kind === 'weapon' ? h('img', { class: 'art-wait', src: `${base}models/thumbs/${id}.webp`, alt: '', draggable: false })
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

/** Shelf and details share the closed render. Only a paid opening animates the live hinge. */
function crateArt(id: CrateId): HTMLElement {
  const pic = h('span', { class: 'crate-pic', innerHTML: crateSvg(id) });
  crateThumb(id, pic).then(url => {
    const img = h('img', { alt: '', draggable: false });
    img.addEventListener('load', () => pic.classList.add('ready'), { once: true });
    img.src = url;
    pic.append(img);
  }).catch(() => {});
  return pic;
}

export function hours(ms: number) {
  const m = Math.max(0, Math.floor(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
}

/** Flat crate drawing shown until the rendered crate is ready. */
function crateSvg(id: CrateId) {
  const p = {
    supply: { wood: '#a5723f', dark: '#6a4524', lid: '#b98450', metal: '#c3ccd6', gem: '#ffcf8a' },
    prime: { wood: '#3d5a7b', dark: '#22364c', lid: '#4b6d94', metal: '#d6e8ff', gem: '#82c4ff' },
    apex: { wood: '#b4802c', dark: '#704b14', lid: '#cf9a3b', metal: '#fff0a8', gem: '#ffd65c' },
  }[id];
  const planks = [100, 124, 148].map(y => `<path d="M36 ${y}h128" stroke="${p.dark}" stroke-width="2.4" opacity=".55"/>`).join('');
  const rivets = [[56, 92], [56, 146], [144, 92], [144, 146], [56, 120], [144, 120]]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6" fill="${p.dark}"/>`).join('');
  return `<svg class="crate-svg" viewBox="0 0 200 190" aria-hidden="true">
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

/** Free scrolling for the shop and the horizontal phone catalog. Let touch and horizontal
 * trackpads use native momentum. A wheel notch moves by its own delta, even near a section. */
export function shopScroll(screen: HTMLElement, rail: HTMLElement) {
  let edgeSpeed = 0, target = 0, position = 0, last = 0, raf = 0;
  let drag: { id: number; x: number; left: number } | null = null;
  const max = () => rail.scrollWidth - rail.clientWidth;
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = edgeSpeed = 0;
    rail.classList.remove('gliding');
  };
  const frame = (now: number) => {
    if (!rail.isConnected || max() <= 0) return stop();
    const dt = Math.max(0, Math.min(.06, (now - last) / 1000));
    last = now;
    if (edgeSpeed) {
      position += edgeSpeed * dt;
      rail.scrollLeft = position;
      if (edgeSpeed > 0 ? rail.scrollLeft >= max() - 1 : rail.scrollLeft <= 1) return stop();
    } else {
      target = Math.min(max(), target);
      const remaining = target - position;
      if (Math.abs(remaining) < 1.5 || settings.reduceMotion) { rail.scrollLeft = target; return stop(); }
      position += remaining * (1 - Math.exp(-dt * 22));
      rail.scrollLeft = position;
    }
    raf = requestAnimationFrame(frame);
  };
  const play = () => {
    if (raf) return;
    position = rail.scrollLeft;
    last = performance.now();
    rail.classList.add('gliding');
    raf = requestAnimationFrame(frame);
  };
  rail.addEventListener('wheel', e => {
    if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY) || max() <= 0) return stop();
    const scale = e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? rail.clientWidth : 1 / settings.uiScale;
    const dx = e.deltaY * scale;
    if (edgeSpeed || !raf || (target - rail.scrollLeft) * dx < 0) target = rail.scrollLeft;
    edgeSpeed = 0;
    target = Math.max(0, Math.min(max(), target + dx));
    if (target === rail.scrollLeft) return stop();
    e.preventDefault();
    if (settings.reduceMotion) { rail.scrollLeft = target; stop(); }
    else play();
  }, { passive: false });

  // Capture the mouse only after a deliberate drag so small movements still click a card.
  screen.addEventListener('pointerdown', stop);
  screen.addEventListener('keydown', stop);
  rail.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button === 0 && max() > 0 &&
        e.clientY < rail.getBoundingClientRect().top + rail.clientHeight * settings.uiScale) drag = { id: e.pointerId, x: e.clientX, left: rail.scrollLeft };
  });
  rail.addEventListener('dragstart', e => e.preventDefault());
  rail.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId || !(e.buttons & 1)) return;
    const dx = (e.clientX - drag.x) / settings.uiScale;
    if (!rail.hasPointerCapture(e.pointerId)) {
      if (Math.abs(dx) < 6) return;
      rail.setPointerCapture(e.pointerId);
      rail.classList.add('dragging');
    }
    rail.scrollLeft = drag.left - dx;
  });
  const release = () => { drag = null; rail.classList.remove('dragging'); };
  rail.addEventListener('pointerup', release);
  rail.addEventListener('pointercancel', release);
  rail.addEventListener('lostpointercapture', release);
  rail.addEventListener('pointerleave', () => { if (!rail.classList.contains('dragging')) release(); });

  // Only the very edges should move the shelf while browsing with a mouse.
  const exitEdge = () => { if (edgeSpeed) stop(); };
  screen.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || e.buttons || max() <= 0) return exitEdge();
    const r = rail.getBoundingClientRect();
    if (e.clientY < r.top || e.clientY > r.bottom) return exitEdge();
    if (!rail.classList.contains('store-rail') && (e.clientX < r.left || e.clientX > r.right)) return exitEdge();
    const zone = Math.min(42, r.width * .06);
    const left = Math.max(0, e.clientX - r.left), right = Math.max(0, r.right - e.clientX);
    if (Math.min(left, right) >= zone) return exitEdge();
    edgeSpeed = (right < left ? 1 : -1) * (80 + 800 * (1 - Math.min(left, right) / zone) ** 2);
    play();
  });
  screen.addEventListener('pointerleave', exitEdge);
}

/** The shop home: a horizontally scrolling shelf of today's gift, offers, crates and the catalog. */
export function storefront(hooks: StoreHooks, offset = 0): HTMLElement {
  const rail = h('div', { class: 'store-rail' });
  const tabs = h('nav', { class: 'store-tabs', 'aria-label': 'Shop sections' });
  const root = h('div', { class: 'store' }, rail, tabs);
  const sections = new Map<string, HTMLElement>();
  let confirm = '', chosen = '';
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
      h('button', { 'data-tab': id, onclick: () => {
        chosen = id;
        rail.scrollTo({ left: sections.get(id)!.offsetLeft - 2, behavior: settings.reduceMotion ? 'instant' : 'smooth' });
        syncTabs();
      } }, label)));
    hooks.sounds(root);
    rail.scrollLeft = keepScroll;
    syncTabs();
  };

  const syncTabs = () => {
    const max = rail.scrollWidth - rail.clientWidth;
    // On wide screens Crates and Catalog can both be fully visible at the same offset.
    let active = 'gift';
    if (chosen && Math.abs(rail.scrollLeft - Math.min(max, sections.get(chosen)!.offsetLeft - 2)) < 2) active = chosen;
    else if (max > 0 && rail.scrollLeft >= max - 1) active = 'catalog';
    else if (rail.clientWidth) for (const [id, el] of sections) if (el.offsetLeft <= rail.scrollLeft + 100) active = id;
    tabs.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => {
      b.classList.toggle('on', b.dataset.tab === active);
      b.setAttribute('aria-current', String(b.dataset.tab === active));
    });
  };
  rail.addEventListener('scroll', syncTabs, { passive: true });
  const manual = () => { chosen = ''; };
  rail.addEventListener('pointerdown', manual);
  rail.addEventListener('wheel', manual, { passive: true });
  // The initial build runs before the shelf has a layout.
  requestAnimationFrame(() => { if (rail.isConnected) { rail.scrollLeft = offset; syncTabs(); } });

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
      h('button', { class: 'st-offer-art kind-' + offer.kind, 'aria-label': `View ${offer.name}`, onclick: () => hooks.catalog(offer.kind, offer.id) }, itemArt(offer.kind, offer.id, 'st-art', { blade: wallet.blade })),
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
const REEL_TILES = 40, REEL_WIN = 33, REEL_MS = 3350;
/** Stinger played when the reel lands, by the prize's rarity. */
const STINGER: Record<string, string> = { common: 'emote_chime', rare: 'reveal_rare', epic: 'reveal_epic', legendary: 'reveal_legendary' };
const NOTE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9 3v10.6A4 4 0 1 0 11 17V7.5h5V3z"/></svg>';

/** Filler items for the reel, weighted by the crate's odds and drawn from at most `unique` different items (each needs a render). */
function reelFillers(id: CrateId, count: number, unique = 12): CatalogItem[] {
  const set: CatalogItem[] = [], out: CatalogItem[] = [];
  for (let n = 0; out.length < count && n < count * 20; n++) {
    const { item } = rollCrate(id, () => false);
    if (item === out.at(-1) || item === out.at(-2)) continue;
    if (!set.includes(item)) { if (set.length >= unique) continue; set.push(item); }
    out.push(item);
  }
  while (out.length < count) out.push(set[out.length % Math.max(1, set.length)] ?? crateItems(id)[0]);
  return out;
}

/** Start rendering the art for these items, in order, so the reel shows renders instead of placeholders. */
function warmArt(items: CatalogItem[], target: HTMLElement) {
  for (const i of new Set(items)) itemThumb(i.kind, i.id, { blade: wallet.blade, weapon: settings.loadout[0] as WeaponId }, target)?.catch(() => {});
}

/** One reel tile: the item's art, a rarity glow and bar, and its name. */
function reelTile(item: CatalogItem): HTMLElement {
  const art = itemArt(item.kind, item.id, 'roll-art', { blade: wallet.blade, weapon: settings.loadout[0] as WeaponId });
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
  const root = h('div', { class: 'crate-overlay' + (settings.reduceMotion ? ' still' : ''), role: 'dialog',
    'aria-modal': 'true', 'aria-label': def.name, style: `--crate:${def.color}` });
  const stage = h('div', { class: 'crate-stage' });
  root.append(stage);
  hooks.mount().append(root);
  let busy = false;
  /** One skip action covers the latch, reel and landing. */
  let skipper: (() => void) | null = null;
  let raf = 0;
  let rig: ReturnType<typeof openingCrate> | undefined;
  const atlas = settings.reduceMotion || wallet.credits < def.cost ? undefined : loadOpening(id);
  const stop = () => { cancelAnimationFrame(raf); rig?.dispose(); rig = undefined; skipper = null; };
  /** Filler items picked ahead of time, so their art can render before the reel needs it. */
  let fillers: CatalogItem[] | null = null;
  const close = () => {
    stop();
    window.removeEventListener('keydown', onKey, true);
    root.remove();
    refresh();
  };
  const onKey = (e: KeyboardEvent) => {
    // The menu may have been rebuilt underneath (which removes the overlay): stop listening.
    if (!root.isConnected) { window.removeEventListener('keydown', onKey, true); return; }
    if (e.repeat && ['Escape','Space','Enter'].includes(e.code)) { e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (e.code === 'Tab') {
      const buttons = Array.from(stage.querySelectorAll<HTMLButtonElement>('button:enabled'));
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault();
      buttons[(i + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
      return;
    }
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
        h('div', { class: 'mono crate-crumb' }, 'SHOP / CRATES', h('b', null, `${wallet.credits.toLocaleString()} CR`)),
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
    if (can && !settings.reduceMotion) { fillers = reelFillers(id, REEL_TILES); warmArt(fillers, open); }
  };

  function useItem({kind, id, name}: CatalogItem) {
    if (kind === 'portrait' || kind === 'background') { close(); hooks.useArt(kind, id); return; }
    if (kind === 'skin') equipSkin(id);
    if (kind === 'blade') equipBlade(id);
    if (kind === 'knife') equipFinish('knife', id);
    if (kind === 'finish') equipFinish(settings.loadout[0] as WeaponId, id);
    if (kind === 'weapon') {
      settings.loadout[WEAPONS[id as WeaponId].slot === 'primary' ? 0 : 1] = id;
      saveSettings();
    }
    hooks.changed();
    close();
    hooks.toast(name + ' equipped');
    audio.play('switch', .55, 1, 'ui');
  }

  function reveal(res: CrateResult) {
    if (!busy) return;
    stop();
    busy = false;
    const { item } = res, rank = RARITIES.indexOf(item.rarity);
    root.style.setProperty('--prize', RARITY_COLOR[item.rarity]);
    const primary = settings.loadout[0] as WeaponId;
    const use = item.kind === 'portrait' ? 'Use picture' : item.kind === 'background' ? 'Use background' :
      item.kind === 'finish' ? 'Apply to ' + WEAPONS[primary].name : 'Equip now';
    const note = res.duplicate ? `+${res.refund.toLocaleString()} CR refunded` :
      item.kind === 'skin' ? 'Matching profile picture unlocked' : item.crate ? 'Crate exclusive' : 'Added to your collection';
    const done = h('button', { class: 'btn', 'data-id': 'crate-done', onclick: close }, 'Done');
    stage.replaceChildren(h('div', { class: 'crate-reveal ' + item.rarity, 'data-item': item.kind + ':' + item.id },
      h('div', { class: 'prize', role: 'status' },
        h('span', { class: 'prize-tag mono' }, res.duplicate ? 'DUPLICATE' : 'NEW UNLOCK'),
        h('div', { class: 'prize-art kind-' + item.kind },
          h('div', { class: 'prize-rays' }), h('div', { class: 'prize-orbit' }),
          itemArt(item.kind, item.id, 'st-art big', { shape: 'prize', weapon: primary, blade: wallet.blade }),
          shards(14 + rank * 10)),
        h('div', { class: 'prize-rank mono' }, rankMarks(rank), item.rarity, '   /   ', KIND_LABEL[item.kind]),
        h('h2', null, item.name),
        h('p', { class: 'prize-note mono' }, note)),
      h('div', { class: 'row prize-actions' },
        h('button', { class: 'btn primary', 'data-id': 'view-item', onclick: () => {
          if (res.duplicate && item.kind !== 'portrait') { close(); hooks.catalog(item.kind, item.id); }
          else useItem(item);
        } }, res.duplicate && item.kind !== 'portrait' ? 'View in catalog' : use),
        wallet.credits >= def.cost ? h('button', { class: 'btn', 'data-id': 'open-again', onclick: run },
          `Open another · ${def.cost.toLocaleString()} CR`) : null,
        done),
      h('small', { class: 'prize-balance mono' }, `${def.name}   /   ${wallet.credits.toLocaleString()} CR left`)));
    hooks.sounds(stage);
    hooks.changed();
    hooks.focus(done);
    haptic(res.duplicate ? 12 : 18 + 10 * rank);
    audio.play(STINGER[item.rarity], .86, 1, 'ui');
    if (rank >= 2 && !res.duplicate) audio.play('emote_shimmer', .42, rank === 3 ? 1 : 1.18, 'ui');
  }

  function rankMarks(rank: number) {
    return h('span', { 'aria-hidden': 'true' }, Array.from({ length: rank + 1 }, () => h('i')));
  }

  function shards(n: number) {
    if (settings.reduceMotion) return null;
    const count = settings.quality === 'low' ? Math.ceil(n * .65) : n;
    return h('div', { class: 'crate-shards', 'aria-hidden': 'true' }, Array.from({ length: count }, (_, i) => {
      const angle = 2 * Math.PI * i / count, d = 22 + Math.random() * 38;
      return h('i', { style: `--dx:${Math.cos(angle)*d}vmin;--dy:${Math.sin(angle)*d*.75}vmin;--turn:${angle}rad;animation-delay:${Math.random() * .14}s` });
    }));
  }

  function run() {
    if (busy) return;
    const res = openCrate(id);
    if (!res) { hooks.toast('Not enough credits'); return; }
    busy = true;
    root.scrollTop = 0;
    root.style.removeProperty('--prize');
    if (settings.reduceMotion) { reveal(res); return; }
    const tiles = fillers ?? reelFillers(id, REEL_TILES);
    fillers = null;
    tiles[REEL_WIN] = res.item;
    // Keep adjoining pictures distinct, including when the actual reward was in the filler set.
    for (const i of [REEL_WIN - 1, REEL_WIN + 1]) {
      if (tiles[i] === res.item) tiles[i] = tiles.find(t => t !== tiles[i - 1] && t !== tiles[i + 1]) ?? tiles[i];
    }
    itemThumb(res.item.kind, res.item.id, { shape: 'prize', weapon: settings.loadout[0] as WeaponId, blade: wallet.blade })?.catch(() => {});
    const strip = h('div', { class: 'roll-strip', 'aria-hidden': 'true' }, ...tiles.map(reelTile));
    skipper = () => reveal(res);
    const skip = h('button', { class: 'btn small crate-skip', 'data-id': 'crate-skip', onclick: () => skipper?.() }, 'Skip');
    const opening = h('div', { class: 'crate-opening', 'aria-hidden': 'true' }, h('div', { class: 'crate-glow' }));
    // A renderer failure after purchase must never hide the reward.
    try {
      rig = openingCrate(id, atlas);
      opening.append(rig.view, strip);
    } catch { reveal(res); return; }
    stage.replaceChildren(opening, skip);
    hooks.focus(skip);
    audio.play('emote_charge', .38, 1.6, 'ui');
    const start = performance.now();
    let unlocked = false;
    const frame = (now: number) => {
      if (!root.isConnected) { stop(); return; }
      const elapsed = Math.max(0, now - start);
      if (!unlocked && elapsed >= 480) {
        unlocked = true;
        opening.classList.add('unlocked');
        opening.append(shards(28)!);
        haptic(15);
        audio.play('crate_unlock', .92, 1, 'ui');
      }
      if (elapsed < OPENING.duration) {
        try { rig!.draw(elapsed); }
        catch { reveal(res); return; }
        raf = requestAnimationFrame(frame);
      } else {
        rig!.dispose(); rig = undefined;
        spin(tiles, res, opening, strip);
      }
    };
    raf = requestAnimationFrame(frame);
  }

  /** Travel in tile units so zoom, orientation and window changes cannot move the prize
   * out from under the pointer. Only the result returned by openCrate determines the win. */
  function spin(tiles: CatalogItem[], res: CrateResult, opening: HTMLElement, strip: HTMLElement) {
    const view = h('div', { class: 'roll-window', onclick: () => skipper?.() }, strip,
      h('div', { class: 'roll-marker' }, h('i'), h('i')));
    const title = h('div', { class: 'roll-head mono' }, def.name);
    const roll = h('div', { class: 'crate-roll' }, title, view);
    opening.replaceWith(roll);
    audio.play('emote_whoosh', .48, 1.17, 'ui');
    const els = Array.from(strip.children) as HTMLElement[];
    const start = performance.now();
    let last = -1, lastTick = 0, landed = false;
    const frame = (now: number) => {
      if (!root.isConnected) { stop(); return; }
      const t = Math.max(0, Math.min(1, (now - start) / REEL_MS));
      const position = REEL_WIN - (REEL_WIN - 3) * (1 - t) ** 2.45;
      const idx = Math.round(position);
      strip.style.setProperty('--position', position.toFixed(4));
      if (idx !== last) {
        els[last]?.classList.remove('hot');
        els[idx].classList.add('hot');
        roll.style.setProperty('--hot', RARITY_COLOR[tiles[idx].rarity]);
        if (last >= 0 && now - lastTick > 34) {
          audio.play('crate_tick', .56 + t * .24, .93 + .32 * t, 'ui');
          lastTick = now;
        }
        last = idx;
      }
      if (t >= 1 && !landed) {
        landed = true;
        els[REEL_WIN].classList.add('win');
        roll.classList.add('landed');
        title.textContent = res.item.rarity;
        audio.play('emote_beat', .56, .93, 'ui');
      }
      if (now - start >= REEL_MS + 440) reveal(res);
      else raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }

  details();
}
