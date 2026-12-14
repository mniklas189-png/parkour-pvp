import {
  CATALOG, CRATES, CatalogItem, CrateDef, CrateId, FINISH_BY_ID, FLUX_SKINS, ItemKind, RARITIES, SKIN_BY_ID,
  crateDef, crateItems, crateOdds,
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
  itemThumb(kind, id, opts)?.then(url => {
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
  Promise.all([crateThumb(id), crateThumb(id, true)]).then(([a, b]) => {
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
        h('div', { class: 'st-cat-foot' }, h('b', null, 'DISCOVER EVERY GUN, FINISH, KNIFE, CHARACTER & DANCE'),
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
    tabs.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === active));
  };
  rail.addEventListener('scroll', syncTabs, { passive: true });
  // Vertical wheel motion scrolls the shelf sideways.
  rail.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { rail.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });

  // With a mouse, resting near the left or right edge of the shelf scrolls it that way (faster closer to the edge).
  // Snapping would pull each small step back, so it is paused while the shelf glides.
  let edge = 0, edgeRaf = 0, last = 0;
  const edgeStep = (now: number) => {
    edgeRaf = 0;
    if (!edge || !rail.isConnected) { rail.classList.remove('gliding'); return; }
    const dt = Math.min(.05, (now - (last || now)) / 1000);
    last = now;
    rail.scrollLeft += edge * 900 * dt;
    edgeRaf = requestAnimationFrame(edgeStep);
  };
  rail.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const r = rail.getBoundingClientRect(), zone = Math.min(160, r.width * .14);
    const fromLeft = e.clientX - r.left, fromRight = r.right - e.clientX;
    edge = fromRight < zone ? 1 - fromRight / zone : fromLeft < zone ? -(1 - fromLeft / zone) : 0;
    if (edge && !edgeRaf) { last = 0; rail.classList.add('gliding'); edgeRaf = requestAnimationFrame(edgeStep); }
  });
  rail.addEventListener('pointerleave', () => { edge = 0; });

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
      h('span', { class: 'st-crate-sub mono' }, def.exclusiveOnly ? `${exclusive} EXCLUSIVES ONLY` : `${items.length} ITEMS · ${exclusive} EXCLUSIVE`),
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

/** Crate details, then the opening: shake, flash, and the prize card. */
export function openCrateOverlay(id: CrateId, hooks: StoreHooks, refresh: () => void = () => {}) {
  document.querySelector('.crate-overlay')?.remove();
  const def = crateDef(id);
  const root = h('div', { class: 'crate-overlay', role: 'dialog', 'aria-label': def.name, style: `--crate:${def.color}` });
  const stage = h('div', { class: 'crate-stage' });
  root.append(stage);
  hooks.mount().append(root);
  let busy = false;
  const close = () => {
    window.removeEventListener('keydown', onKey, true);
    root.remove();
    refresh();
  };
  const onKey = (e: KeyboardEvent) => {
    // The menu may have been rebuilt underneath (which removes the overlay): stop listening.
    if (!root.isConnected) { window.removeEventListener('keydown', onKey, true); return; }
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
        h('div', { class: 'crate-strip' }, ...exclusives.filter(i => def.exclusiveOnly || i.crate === id).slice(0, 7).map(i =>
          h('span', { class: owns(i.kind, i.id) ? 'own' : '', title: i.name, style: `--rar:${RARITY_COLOR[i.rarity]}` }, itemArt(i.kind, i.id, 'st-mini', { blade: wallet.blade })))),
        h('div', { class: 'row' }, open, h('button', { class: 'btn', 'data-id': 'crate-close', onclick: close }, 'Close'))));
    hooks.sounds(stage);
    hooks.focus(can ? open : stage.querySelector<HTMLElement>('[data-id=crate-close]')!);
  };

  const reveal = (res: CrateResult) => {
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
          : item.crate ? h('p', { class: 'prize-note mono' }, `CRATE EXCLUSIVE · ${crateLabel(item.crate)} TIER`) : null,
        h('div', { class: 'row' },
          h('button', { class: `btn primary${can ? '' : ' disabled'}`, 'data-id': 'open-again', disabled: !can, onclick: () => run() }, can ? `Open another · ${def.cost.toLocaleString()} CR` : 'Not enough CR'),
          h('button', { class: 'btn', 'data-id': 'view-item', onclick: () => { close(); hooks.catalog(item.kind, item.id); } }, res.duplicate ? 'View in catalog' : 'Equip in catalog'),
          h('button', { class: 'btn', 'data-id': 'crate-done', onclick: close }, 'Done')))));
    hooks.sounds(stage);
    audio.play('kill', .9, item.rarity === 'legendary' ? .8 : 1.1, 'ui');
    hooks.changed();
    hooks.focus(stage.querySelector<HTMLElement>('[data-id=crate-done]')!);
  };

  function run() {
    if (busy) return;
    const res = openCrate(id);
    if (!res) { hooks.toast('Not enough credits'); return; }
    busy = true;
    clear(stage);
    const art = h('div', { class: 'crate-art big' }, crateArt(id));
    stage.append(h('div', { class: 'crate-opening' }, h('div', { class: 'crate-glow strong' }), art));
    const quick = settings.reduceMotion;
    audio.play('switch', 1, .7, 'ui');
    if (quick) { busy = false; reveal(res); return; }
    art.classList.add('shake');
    setTimeout(() => {
      // Swap to the open crate (or swing the drawn lid if the render is not ready) and flash.
      const pic = art.querySelector('.crate-pic');
      pic?.classList.add('open'); pic?.querySelector('.crate-svg')?.classList.add('open');
      art.classList.add('burst'); audio.play('kill', .5, 1.6, 'ui');
    }, 950);
    setTimeout(() => { busy = false; reveal(res); }, 1500);
  }

  details();
}
