import * as THREE from 'three';

/**
 * Procedural material library. All surface textures are generated at runtime on canvases
 * (zero download weight) as grayscale detail maps that get tinted per material.
 */
type TexKind = 'grid' | 'concrete' | 'panel' | 'brick' | 'metal' | 'corrugated' | 'asphalt' | 'grate' | 'plain' | 'stripes' | 'window' | 'roof' | 'tile' | 'crate' | 'glass';

export interface MatDef {
  tex: TexKind;
  color: string;
  /** Meters per texture repeat. */
  scale: number;
  rough?: number;
  metal?: number;
  /** Unlit emissive color (neon). */
  glow?: boolean;
  emissive?: string;
  emissiveIntensity?: number;
  transparent?: number;
  noShadow?: boolean;
}

export const MATS: Record<string, MatDef> = {
  snow: { tex: 'concrete', color: '#e1efff', scale: 8, rough: .9 },
  ice: { tex: 'concrete', color: '#73c3ee', scale: 6, rough: .27 },
  lagoon: { tex: 'plain', color: '#14a5b1', scale: 4, rough: .22 },
  reef: { tex: 'concrete', color: '#a76a45', scale: 5, rough: .96 },
  timber: { tex: 'roof', color: '#ab693d', scale: 3.5, rough: .86 },
  floor_grid: { tex: 'grid', color: '#727e97', scale: 4, rough: 0.85 },
  panel_dark: { tex: 'panel', color: '#3a3f46', scale: 4, rough: 0.7, metal: 0.1 },
  panel_grey: { tex: 'panel', color: '#46597a', scale: 3, rough: 0.7 },
  panel_white: { tex: 'panel', color: '#d9dde2', scale: 4, rough: 0.55 },
  concrete: { tex: 'concrete', color: '#9b9993', scale: 4, rough: 0.9 },
  concrete_dark: { tex: 'concrete', color: '#5d5d5b', scale: 4, rough: 0.92 },
  concrete_warm: { tex: 'concrete', color: '#a89b8a', scale: 4, rough: 0.9 },
  brick: { tex: 'brick', color: '#8a4a3a', scale: 2.4, rough: 0.92 },
  brick_tan: { tex: 'brick', color: '#a88b6a', scale: 2.4, rough: 0.92 },
  brick_dark: { tex: 'brick', color: '#4c3b36', scale: 2.4, rough: 0.92 },
  plaster: { tex: 'concrete', color: '#c9bfae', scale: 5, rough: 0.95 },
  plaster_teal: { tex: 'concrete', color: '#4f7d7a', scale: 5, rough: 0.95 },
  plaster_rust: { tex: 'concrete', color: '#a5603f', scale: 5, rough: 0.95 },
  asphalt: { tex: 'asphalt', color: '#3d3f43', scale: 6, rough: 0.96 },
  sidewalk: { tex: 'tile', color: '#8f8c86', scale: 2, rough: 0.9 },
  roof: { tex: 'roof', color: '#57585a', scale: 3, rough: 1, noShadow: true },
  trim: { tex: 'plain', color: '#c9c4ba', scale: 2, rough: 0.7 },
  trim_dark: { tex: 'plain', color: '#2a2d31', scale: 2, rough: 0.6 },
  metal: { tex: 'metal', color: '#8c9399', scale: 2, rough: 0.45, metal: 0.6 },
  metal_dark: { tex: 'metal', color: '#3b3f44', scale: 2, rough: 0.5, metal: 0.5 },
  metal_yellow: { tex: 'metal', color: '#d6a531', scale: 2, rough: 0.5, metal: 0.3 },
  hazard: { tex: 'stripes', color: '#e2b23a', scale: 1.5, rough: 0.6 },
  grate: { tex: 'grate', color: '#6d7277', scale: 1.5, rough: 0.6, metal: 0.5 },
  rail: { tex: 'plain', color: '#a7adb3', scale: 2, rough: 0.4, metal: 0.7 },
  crate: { tex: 'crate', color: '#8c6b45', scale: 1.2, rough: 0.85 },
  crate_green: { tex: 'crate', color: '#56664a', scale: 1.2, rough: 0.85 },
  container_red: { tex: 'corrugated', color: '#9b3328', scale: 2.6, rough: 0.6, metal: 0.3 },
  container_blue: { tex: 'corrugated', color: '#2c5a85', scale: 2.6, rough: 0.6, metal: 0.3 },
  container_green: { tex: 'corrugated', color: '#3b6b46', scale: 2.6, rough: 0.6, metal: 0.3 },
  container_yellow: { tex: 'corrugated', color: '#c4972c', scale: 2.6, rough: 0.6, metal: 0.3 },
  container_white: { tex: 'corrugated', color: '#c9ccce', scale: 2.6, rough: 0.6, metal: 0.3 },
  container_red_roof: { tex: 'metal', color: '#7c2a21', scale: 2, rough: 0.7 },
  container_blue_roof: { tex: 'metal', color: '#24496b', scale: 2, rough: 0.7 },
  container_green_roof: { tex: 'metal', color: '#2f5639', scale: 2, rough: 0.7 },
  container_yellow_roof: { tex: 'metal', color: '#9c7923', scale: 2, rough: 0.7 },
  container_white_roof: { tex: 'metal', color: '#a1a4a6', scale: 2, rough: 0.7 },
  glass: { tex: 'glass', color: '#86b7c9', scale: 3, rough: 0.1, metal: 0.2, transparent: 0.35, noShadow: true },
  window_warm: { tex: 'window', color: '#2a2622', scale: 3.2, rough: 0.3, emissive: '#ffc787', emissiveIntensity: 1.4, noShadow: true },
  window_cool: { tex: 'window', color: '#1f2630', scale: 3.2, rough: 0.3, emissive: '#9fd4ff', emissiveIntensity: 1.2, noShadow: true },
  window_dark: { tex: 'window', color: '#1a1d22', scale: 3.2, rough: 0.2, emissive: '#6f8aa0', emissiveIntensity: 0.5, noShadow: true },
  paint_white: { tex: 'plain', color: '#e8e8e8', scale: 1, rough: 0.8, noShadow: true },
  paint_lime: { tex: 'plain', color: '#d9d4c7', scale: 1, rough: 0.8, noShadow: true },
  paint_yellow: { tex: 'plain', color: '#e8c23a', scale: 1, rough: 0.8, noShadow: true },
  neon_a: { tex: 'plain', color: '#ff8034', scale: 1, glow: true, noShadow: true },
  neon_b: { tex: 'plain', color: '#38d4ff', scale: 1, glow: true, noShadow: true },
  neon_c: { tex: 'plain', color: '#f0624a', scale: 1, glow: true, noShadow: true },
  neon_d: { tex: 'plain', color: '#ffc27a', scale: 1, glow: true, noShadow: true },
  neon_e: { tex: 'plain', color: '#c4b0e0', scale: 1, glow: true, noShadow: true },
  neon_pad: { tex: 'plain', color: '#38d4ff', scale: 1, glow: true, noShadow: true },
  lamp: { tex: 'plain', color: '#ffe3b0', scale: 1, glow: true, noShadow: true },
  pad: { tex: 'stripes', color: '#2b3a44', scale: 1.2, rough: 0.5, metal: 0.4 },
  wood: { tex: 'crate', color: '#6e5036', scale: 2, rough: 0.9 },
  foliage: { tex: 'concrete', color: '#3f5a36', scale: 2, rough: 1 },
  car_red: { tex: 'plain', color: '#8e2a2a', scale: 2, rough: 0.35, metal: 0.5 },
  car_blue: { tex: 'plain', color: '#27476b', scale: 2, rough: 0.35, metal: 0.5 },
  car_white: { tex: 'plain', color: '#c7c9cc', scale: 2, rough: 0.35, metal: 0.5 },
  car_dark: { tex: 'plain', color: '#22252a', scale: 2, rough: 0.35, metal: 0.5 },
  car_glass: { tex: 'plain', color: '#1d2630', scale: 2, rough: 0.1, metal: 0.6 },
  arena_white: { tex: 'panel', color: '#e4e7ea', scale: 4, rough: 0.35, metal: 0.1 },
  arena_grey: { tex: 'panel', color: '#637695', scale: 4, rough: 0.4, metal: 0.2 },
  arena_dark: { tex: 'panel', color: '#333d5d', scale: 4, rough: 0.45, metal: 0.2 },
  arena_floor: { tex: 'grid', color: '#99a5c1', scale: 4, rough: 0.3, metal: 0.1 },
  arena_accent: { tex: 'panel', color: '#4f6f91', scale: 2, rough: 0.35, metal: 0.25 },
  arena_orange: { tex: 'panel', color: '#c8632f', scale: 2, rough: 0.4, metal: 0.1 },
  sand: { tex: 'concrete', color: '#b39c76', scale: 3, rough: 1 },
  tank: { tex: 'metal', color: '#7d8a8e', scale: 3, rough: 0.5, metal: 0.5 },
  cladding: { tex: 'corrugated', color: '#aeb3b5', scale: 3, rough: 0.55, metal: 0.35 },
  cladding_blue: { tex: 'corrugated', color: '#6d8796', scale: 3, rough: 0.55, metal: 0.35 },
  yard: { tex: 'concrete', color: '#8c8a84', scale: 6, rough: 0.92 },
};

let TEX_SIZE = 256;

function noise2(w: number, h: number, seed: number, scale: number): Float32Array {
  // value noise, tileable
  const out = new Float32Array(w * h);
  const g = Math.max(2, Math.round(w / scale));
  const grid = new Float32Array(g * g);
  let s = seed;
  for (let i = 0; i < grid.length; i++) { s = (s * 16807) % 2147483647; grid[i] = (s % 10000) / 10000; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const fx = (x / w) * g, fy = (y / h) * g;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = grid[(y0 % g) * g + (x0 % g)], b = grid[(y0 % g) * g + ((x0 + 1) % g)];
    const c = grid[((y0 + 1) % g) * g + (x0 % g)], d = grid[((y0 + 1) % g) * g + ((x0 + 1) % g)];
    out[y * w + x] = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
  return out;
}

function makeCanvas(kind: TexKind): HTMLCanvasElement {
  const S = TEX_SIZE;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  const px = img.data;
  const n1 = noise2(S, S, 7 + kind.length * 31, 32);
  const n2 = noise2(S, S, 91 + kind.length * 17, 8);
  const n3 = noise2(S, S, 13 + kind.length * 5, 3);
  const put = (i: number, v: number) => { const c8 = Math.max(0, Math.min(255, v * 255)); px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = c8; px[i * 4 + 3] = 255; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x;
    let v = 1;
    const grain = (n3[i] - 0.5) * 0.08;
    switch (kind) {
      case 'concrete': v = 0.84 + (n1[i] - 0.5) * 0.18 + (n2[i] - 0.5) * 0.1 + grain; if (y % 128 === 0) v *= 0.82; break;
      case 'asphalt': v = 0.8 + (n2[i] - 0.5) * 0.15 + (n3[i] - 0.5) * 0.25; break;
      case 'roof': v = 0.75 + (n3[i] - 0.5) * 0.45 + (n1[i] - 0.5) * 0.12; break;
      case 'grid': {
        v = 0.9 + (n1[i] - 0.5) * 0.06 + grain * 0.5;
        const m = S / 4;
        if (x % m < 2 || y % m < 2) v = 0.72;
        if (x < 3 || y < 3) v = 0.55;
        if ((x < 6 && y < 24) || (y < 6 && x < 24)) v = 1;
        if (Math.abs(x-m*2)<2 && Math.abs(y-m*2)<9) v=.44;
        break;
      }
      case 'panel': {
        v = 0.9 + (n1[i] - 0.5) * 0.08 + grain * 0.4;
        const m = S / 2;
        if (x % m < 2 || y % (S / 4) < 2) v = 0.62;
        if ((x % m === 2 || y % (S / 4) === 2)) v = 1.0;
        const u=x%m, t=y%(m/2);
        if (t>m*.45) v*=.88;
        if (Math.abs(u-8)<2 && Math.abs(t-8)<2) v=.42;
        if (t>6 && t<10 && u>m-34 && u<m-9 && (u+t)%6<3) v*=.62;
        break;
      }
      case 'brick': {
        const bh = S / 8, bw = S / 4;
        const row = Math.floor(y / bh);
        const off = row % 2 ? bw / 2 : 0;
        const mortar = y % bh < 3 || (x + off) % bw < 3;
        v = mortar ? 0.62 : 0.86 + (n2[i] - 0.5) * 0.18 + ((row * 37 + Math.floor((x + off) / bw) * 13) % 7) * 0.012;
        break;
      }
      case 'metal': v = 0.82 + (n1[i] - 0.5) * 0.08 + (Math.sin(y * 0.9 + n2[i] * 3) * 0.02) + grain * 0.5; if (x % 128 < 2) v = 0.6; if ((x % 128 === 8 || x % 128 === 120) && y % 32 === 16) v = 1; break;
      case 'corrugated': v = 0.78 + Math.sin((x / S) * Math.PI * 2 * 16) * 0.12 + (n1[i] - 0.5) * 0.1 + grain; if (y < 4 || y > S - 5) v = 0.55; break;
      case 'grate': { const m = 16; const hole = (x % m) > 3 && (y % m) > 3; v = hole ? 0.25 : 0.9 + grain; break; }
      case 'stripes': { const s2 = ((x + y) % 64) < 32; v = s2 ? 1 : 0.18; v += grain; break; }
      case 'tile': { const m = S / 4; v = (x % m < 2 || y % m < 2) ? 0.6 : 0.88 + (n2[i] - 0.5) * 0.1 + grain; break; }
      case 'crate': { const m = S; v = 0.82 + Math.sin(y * 0.35 + n2[i] * 4) * 0.05 + grain; if (x < 10 || x > m - 11 || y < 10 || y > m - 11) v = 0.6; if (Math.abs(x - y) < 6) v = 0.7; break; }
      case 'glass': v = 0.85 + (n1[i] - 0.5) * 0.1; if (x % 128 < 3 || y % 128 < 3) v = 0.3; break;
      case 'window': {
        const cw = S / 4, ch = S / 2;
        const frame = x % cw < 6 || y % ch < 10;
        v = frame ? 0.3 : 0.9;
        break;
      }
      default: v = 1;
    }
    put(i, v);
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Derive a tangent-space normal map from a grayscale height canvas (Sobel filter). */
function makeNormal(src: HTMLCanvasElement, strength: number): HTMLCanvasElement {
  const S = src.width;
  const sd = src.getContext('2d')!.getImageData(0, 0, S, S).data;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  const h = (x: number, y: number) => sd[(((y + S) % S) * S + ((x + S) % S)) * 4] / 255;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (h(x + 1, y - 1) + 2 * h(x + 1, y) + h(x + 1, y + 1)) - (h(x - 1, y - 1) + 2 * h(x - 1, y) + h(x - 1, y + 1));
    const dy = (h(x - 1, y + 1) + 2 * h(x, y + 1) + h(x + 1, y + 1)) - (h(x - 1, y - 1) + 2 * h(x, y - 1) + h(x + 1, y - 1));
    let nx = -dx * strength, ny = dy * strength, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * S + x) * 4;
    img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255; img.data[i + 2] = (nz * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

const NORMAL_STRENGTH: Partial<Record<TexKind, number>> = { brick: 3.2, panel: 2.2, grid: 1.6, concrete: 2.2, metal: 1.6, corrugated: 3.0, asphalt: 1.4, grate: 2.5, tile: 2.2, crate: 2.0, roof: 2.4, stripes: 0.6, window: 1.2 };

function makeWindowEmissive(): HTMLCanvasElement {
  const S = TEX_SIZE;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, S, S);
  const cw = S / 4, ch = S / 2;
  let seed = 3;
  for (let gy = 0; gy < 2; gy++) for (let gx = 0; gx < 4; gx++) {
    seed = (seed * 16807) % 2147483647;
    const lit = seed % 10 < 6;
    if (!lit) continue;
    const b = 0.55 + (seed % 100) / 220;
    ctx.fillStyle = `rgba(255,255,255,${b})`;
    ctx.fillRect(gx * cw + 6, gy * ch + 10, cw - 6, ch - 10);
    // blinds
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let k = 0; k < 6; k++) ctx.fillRect(gx * cw + 6, gy * ch + 14 + k * 18, cw - 6, 4);
  }
  return c;
}

export interface MaterialLib {
  get(id: string): THREE.Material;
  def(id: string): MatDef;
  dispose(): void;
}

export function createMaterialLib(quality: 'low' | 'medium' | 'high' | 'ultra', palette?: Record<string, string>, anisotropy = 4): MaterialLib {
  const texCache = new Map<string, THREE.Texture>();
  const canvases = new Map<string, HTMLCanvasElement>();
  const matCache = new Map<string, THREE.Material>();
  TEX_SIZE = quality === 'high' || quality === 'ultra' ? 512 : 256;
  const canvasOf = (kind: TexKind) => { let c = canvases.get(kind); if (!c) { c = makeCanvas(kind); canvases.set(kind, c); } return c; };
  const normal = (kind: TexKind): THREE.Texture | null => {
    const k = 'n_' + kind;
    let t = texCache.get(k);
    if (!t) {
      const st = NORMAL_STRENGTH[kind];
      if (!st) return null;
      t = new THREE.CanvasTexture(makeNormal(canvasOf(kind), st));
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = THREE.NoColorSpace;
      t.anisotropy = anisotropy;
      texCache.set(k, t);
    }
    return t;
  };
  const tex = (kind: TexKind): THREE.Texture => {
    let t = texCache.get(kind);
    if (!t) {
      t = new THREE.CanvasTexture(canvasOf(kind));
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = quality === 'low' ? 1 : anisotropy;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      texCache.set(kind, t);
    }
    return t;
  };
  const def = (id: string): MatDef => MATS[id] ?? MATS.concrete;
  const get = (id: string): THREE.Material => {
    let m = matCache.get(id);
    if (m) return m;
    const d = def(id);
    const color = new THREE.Color(palette?.[id] ?? d.color);
    if (d.glow) {
      // emissive light strips: tone-mapped (no blown-out neon), bright enough for subtle bloom
      m = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(1.6), fog: true });
    } else if (quality === 'low') {
      m = new THREE.MeshLambertMaterial({ color, map: d.tex === 'plain' ? null : tex(d.tex), vertexColors: true, transparent: !!d.transparent, opacity: d.transparent ? 1 - d.transparent : 1 });
      if (d.emissive) { (m as THREE.MeshLambertMaterial).emissive = new THREE.Color(d.emissive); (m as THREE.MeshLambertMaterial).emissiveIntensity = d.emissiveIntensity ?? 1; (m as THREE.MeshLambertMaterial).emissiveMap = windowTex(); }
    } else {
      const sm = new THREE.MeshStandardMaterial({
        color, map: d.tex === 'plain' ? null : tex(d.tex), roughness: d.rough ?? 0.8, metalness: d.metal ?? 0,
        vertexColors: true, transparent: !!d.transparent, opacity: d.transparent ? 1 - d.transparent : 1,
      });
      if (d.emissive) { sm.emissive = new THREE.Color(d.emissive); sm.emissiveIntensity = d.emissiveIntensity ?? 1; sm.emissiveMap = windowTex(); }
      if (d.transparent) sm.depthWrite = false;
      if (quality !== 'medium' && d.tex !== 'plain') {
        const n = normal(d.tex);
        if (n) { sm.normalMap = n; sm.normalScale.set(0.9, 0.9); }
      }
      m = sm;
    }
    matCache.set(id, m);
    return m;
  };
  let wt: THREE.Texture | null = null;
  const windowTex = () => {
    if (!wt) { wt = new THREE.CanvasTexture(makeWindowEmissive()); wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.colorSpace = THREE.SRGBColorSpace; }
    return wt;
  };
  return {
    get, def,
    dispose() { texCache.forEach((t) => t.dispose()); matCache.forEach((m) => m.dispose()); wt?.dispose(); },
  };
}
