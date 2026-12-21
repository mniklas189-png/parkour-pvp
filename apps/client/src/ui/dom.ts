/** Tiny DOM helpers — the UI is plain DOM + CSS (no framework, fast first paint). */
type Attrs = Record<string, any> & { class?: string; style?: string };
type Child = Node | string | number | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs | null = null, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'class') el.className = v;
      else if (k === 'innerHTML') el.innerHTML = v;
      else if (k === 'style') el.setAttribute('style', v);
      else if (k in el && typeof v !== 'string') (el as any)[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
export function clear(el: HTMLElement) { while (el.firstChild) el.removeChild(el.firstChild); }
export function fmtTime(s: number, ms = true) {
  if (s < 0) s = 0;
  const ticks = ms ? Math.round(s * 1000) : Math.floor(s) * 1000;
  const m = Math.floor(ticks / 60000), sec = Math.floor(ticks / 1000) % 60;
  const base = `${m}:${sec.toString().padStart(2, '0')}`;
  return ms ? `${base}.${(ticks % 1000).toString().padStart(3, '0')}` : base;
}

export function sparks() {
  return h('div', { class: 'sparks', 'aria-hidden': 'true' },
    Array.from({ length: 22 }, (_, i) => h('i', { style: `left:${(i * 43) % 100}%;top:${(i * 67) % 100}%;animation-delay:-${i * .71}s;animation-duration:${4 + i % 5}s` })));
}
