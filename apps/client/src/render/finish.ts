import { applyFluxSkin } from './flux';
import * as THREE from 'three';
import { FinishDef, FINISH_BY_ID, SKIN_BY_ID, Pattern, WeaponId } from '@vr/shared';

/**
 * Surface finishes for Blender-made models.
 *
 * Every model ships a baked "detail" atlas as its glTF occlusion texture:
 *   R = ambient occlusion (three.js uses it as aoMap automatically)
 *   G = edge mask (bevel normals) -> used here for edge wear / chipped paint.
 * On top of that, weapon finishes and character skins are painted procedurally in the shader
 * (object-space patterns, so they need no UVs and cost no downloads).
 */
const PATTERN_ID: Record<Pattern, number> = { solid: 1, camo: 2, digital: 3, tiger: 4, carbon: 5, hex: 6, fade: 7, damascus: 8 };

const GLSL_PATTERNS = /* glsl */ `
varying vec3 vrPos;
varying vec3 vrNrm;
uniform vec3 vrC0; uniform vec3 vrC1; uniform vec3 vrC2; uniform vec3 vrC3;
uniform float vrScale; uniform float vrGlow; uniform float vrWearAmt; uniform float vrShade; uniform vec4 vrFade;
float vrHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vrNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(vrHash(i), vrHash(i + vec3(1, 0, 0)), f.x), mix(vrHash(i + vec3(0, 1, 0)), vrHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(vrHash(i + vec3(0, 0, 1)), vrHash(i + vec3(1, 0, 1)), f.x), mix(vrHash(i + vec3(0, 1, 1)), vrHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float vrFbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vrNoise(p); p *= 2.03; a *= 0.5; } return s; }
vec2 vrPlane(vec3 p, vec3 n) {
  vec3 a = abs(n);
  return (a.x > a.y && a.x > a.z) ? p.zy : (a.y > a.z ? p.xz : p.xy);
}
// returns paint colour; writes glow mask
vec3 vrPattern(vec3 P, vec3 n, out float glow) {
  glow = 0.0;
  vec3 p = P / vrScale;
#if VR_PAT == 2
  float a = vrFbm(p + 3.1), b = vrFbm(p * 1.7 + 11.0);
  vec3 c = vrC0;
  if (a > 0.53) c = vrC1;
  if (b > 0.58) c = vrC2;
  if (a < 0.36) c = vrC3;
  return c;
#elif VR_PAT == 3
  float v = vrHash(floor(p)) * 0.45 + vrHash(floor(p / 3.0) + 7.0) * 0.55;
  return v < 0.3 ? vrC3 : v < 0.52 ? vrC1 : v < 0.75 ? vrC0 : vrC2;
#elif VR_PAT == 4
  float w = vrFbm(p * 0.8) * 2.6;
  float s = sin((p.z + p.y * 0.35 + p.x * 0.2 + w) * 3.14159);
  return mix(vrC0, vrC1, smoothstep(0.35, 0.62, s));
#elif VR_PAT == 5
  vec2 uv = vrPlane(p, n);
  vec2 cell = floor(uv); vec2 f = fract(uv);
  float weave = mod(cell.x + cell.y, 2.0) > 0.5 ? f.x : f.y;
  return mix(vrC1, vrC0, 0.55 + 0.45 * sin(weave * 3.14159));
#elif VR_PAT == 6
  vec2 uv = vrPlane(p, n);
  vec2 r = vec2(1.0, 1.7320508); vec2 hh = r * 0.5;
  vec2 a = mod(uv, r) - hh; vec2 b = mod(uv - hh, r) - hh;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  vec2 ag = abs(g);
  float d = 0.5 - max(dot(ag, normalize(r)), ag.x);
  float line = 1.0 - smoothstep(0.03, 0.08, d);
  glow = line;
  return mix(vrC0, vrC1, line);
#elif VR_PAT == 7
  float t = clamp(dot(P, vrFade.xyz) * vrFade.w + 0.5 + (vrFbm(P * 18.0) - 0.5) * 0.5, 0.0, 1.0);
  t = smoothstep(0.35, 1.0, t);
  glow = t * t;
  return mix(vrC0, vrC1, t);
#elif VR_PAT == 8
  float s = sin((p.x * 0.7 + p.y + p.z * 0.4 + vrFbm(p * 0.5) * 4.0) * 6.2831);
  return mix(vrC1, vrC0, smoothstep(-0.25, 0.25, s));
#else
  return vrC0;
#endif
}
`;

export interface PaintSpec {
  pattern: Pattern;
  colors: string[];
  scale?: number;
  metal?: number;
  rough?: number;
  glow?: number;
  /** Darken the paint (keeps two-tone furniture readable). */
  shade?: number;
  /** Fade direction (object space, metres) for the 'fade' pattern. */
  fadeAxis?: [number, number, number];
}

const cache = new Map<string, THREE.MeshStandardMaterial>();

/**
 * Clone `src` with the edge-wear shader and (optionally) a painted pattern.
 * Cached per (source material, paint) so rigs/avatars share compiled programs.
 */
export function detailMaterial(src: THREE.MeshStandardMaterial, paint: PaintSpec | null, wear = 0.85): THREE.MeshStandardMaterial {
  const key = src.uuid + '|' + (paint ? JSON.stringify(paint) : '-') + '|' + wear;
  const hit = cache.get(key);
  if (hit) return hit;
  const m = src.clone();
  const pat = paint ? PATTERN_ID[paint.pattern] : 0;
  const cols = paint ? paint.colors : [];
  const col = (i: number) => new THREE.Color(cols[i] ?? cols[0] ?? '#ffffff');
  if (paint) {
    m.metalness = paint.metal ?? 0.05;
    m.roughness = paint.rough ?? 0.62;
    m.color.set('#ffffff');
    m.map = null;
  }
  const fade = paint?.fadeAxis ?? [0, 0, -1];
  const uniforms = {
    vrC0: { value: col(0) }, vrC1: { value: col(1) }, vrC2: { value: col(2) }, vrC3: { value: col(3) },
    vrScale: { value: paint?.scale ?? 0.05 }, vrGlow: { value: paint?.glow ?? 0 }, vrWearAmt: { value: wear },
    vrShade: { value: paint?.shade ?? 1 },
    vrFade: { value: new THREE.Vector4(fade[0], fade[1], fade[2], 1 / Math.max(0.05, paint?.scale ?? 0.5)) },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.defines = { ...(sh.defines ?? {}), VR_PAT: pat };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vrPos;\nvarying vec3 vrNrm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvrPos = position;\nvrNrm = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GLSL_PATTERNS)
      .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        float vrEdge = 0.0;
        #ifdef USE_AOMAP
          vrEdge = clamp(texture2D(aoMap, vAoMapUv).g * vrWearAmt, 0.0, 1.0);
        #endif
        float vrGlowMask = 0.0;
        #if VR_PAT > 0
          diffuseColor.rgb = vrPattern(vrPos, normalize(vrNrm), vrGlowMask) * vrShade;
          vec3 vrWorn = vec3(0.36, 0.37, 0.39);
        #else
          vec3 vrWorn = min(diffuseColor.rgb * 1.9 + 0.035, vec3(1.0));
        #endif
        diffuseColor.rgb = mix(diffuseColor.rgb, vrWorn, vrEdge * 0.8);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.3, vrEdge * 0.6);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n#if VR_PAT > 0\nmetalnessFactor = mix(metalnessFactor, 0.85, vrEdge * 0.8);\n#endif')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#if VR_PAT > 0\ntotalEmissiveRadiance += vrC1 * vrGlowMask * vrGlow;\n#endif');
  };
  m.customProgramCacheKey = () => 'vr-detail-' + pat;
  m.needsUpdate = true;
  cache.set(key, m);
  return m;
}

// ----------------------------------------------------------------------------- weapons
/** Painted by every finish (furniture + the main receiver metal); 'full' finishes also do bright metal, steel and wood. */
const PAINT_BASE = new Set(['Polymer', 'PolymerDark', 'PolymerTan', 'OffWhite', 'Accent', 'Metal']);
const PAINT_METAL = new Set(['MetalLight', 'Steel']);
/** Weapons with little polymer: which metal parts a normal finish also paints. */
const PAINT_EXTRA: Partial<Record<WeaponId, string[]>> = { rook: ['Steel'] };
const NEVER = new Set(['Lens', 'Glove', 'GlovePad', 'Sleeve', 'SleeveCuff', 'Rubber', 'Signal', 'Brass', 'ShellRed']);

function weaponPaint(fin: FinishDef | undefined, matName: string, wid: WeaponId): PaintSpec | null {
  if (!fin || fin.id === 'factory' || NEVER.has(matName)) return null;
  const paintable = PAINT_BASE.has(matName) || (fin.full && PAINT_METAL.has(matName)) || (PAINT_EXTRA[wid]?.includes(matName) ?? false) || (fin.full && matName === 'Wood');
  if (!paintable) return null;
  return {
    pattern: fin.pattern, colors: fin.colors, scale: fin.scale, metal: fin.metal, rough: fin.rough, glow: fin.glow,
    shade: matName === 'PolymerDark' ? 0.72 : matName === 'Accent' ? 0.85 : matName === 'Metal' && !fin.full ? 0.88 : 1,
    fadeAxis: [0, 0, -1],
  };
}

/** Apply a weapon finish (or the factory look) to every mesh of a weapon model. Arms keep their own look. */
export function applyWeaponFinish(root: THREE.Object3D, wid: WeaponId, finishId: string | undefined) {
  if (wid === 'knife') return applyFluxSkin(root, finishId);
  const fin = finishId ? FINISH_BY_ID[finishId] : undefined;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const swap = (mat: THREE.Material) => {
      const src = (mat.userData.vrSrc as THREE.MeshStandardMaterial | undefined) ?? (mat as THREE.MeshStandardMaterial);
      if (mesh.parent?.name === 'bracer') return mat;
      if (!src.isMeshStandardMaterial || src.name === 'Lens' || src.transparent) return mat;
      const out = detailMaterial(src, weaponPaint(fin, src.name, wid), NEVER.has(src.name) ? 0.45 : 0.85);
      out.userData.vrSrc = src;
      return out;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
  });
}

// ----------------------------------------------------------------------------- characters
const DUMMY_SKIN = { armor: '#c9b48a', armorDark: '#a8946c', suit: '#bba57c', suitDark: '#9c8862' };

/** Character skin: recolour armour/suit, optional pattern on the armour plates, edge wear on plates. */
export function applyCharacterSkin(root: THREE.Object3D, skinId: string | 'dummy') {
  const skin = skinId === 'dummy' ? null : SKIN_BY_ID[skinId] ?? SKIN_BY_ID.runner;
  const c = skin ?? DUMMY_SKIN;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const swap = (mat: THREE.Material) => {
      const src = (mat.userData.vrSrc as THREE.MeshStandardMaterial | undefined) ?? (mat as THREE.MeshStandardMaterial);
      if (!src.isMeshStandardMaterial) return mat;
      let paint: PaintSpec | null = null;
      let wear = 0.5;
      switch (src.name) {
        case 'Armor':
          paint = skin?.pattern
            ? { pattern: skin.pattern, colors: skin.patternColors ?? [c.armor], scale: skin.pattern === 'damascus' ? 0.06 : skin.pattern === 'camo' ? 0.22 : 0.9, metal: skin.metal, rough: skin.rough, glow: skin.pattern === 'fade' ? 0.6 : 0, fadeAxis: [0, -1, 0] }
            : { pattern: 'solid', colors: [c.armor], metal: skin?.metal ?? 0.25, rough: skin?.rough ?? 0.5 };
          wear = skinId === 'dummy' ? 0.2 : 0.7;
          break;
        case 'ArmorDark': paint = { pattern: 'solid', colors: [c.armorDark], metal: skin?.metal ? skin.metal * 0.6 : 0.3, rough: 0.48 }; wear = 0.6; break;
        case 'Suit': paint = { pattern: 'solid', colors: [c.suit], metal: 0, rough: 0.85 }; wear = 0.2; break;
        case 'SuitDark': paint = { pattern: 'solid', colors: [c.suitDark], metal: 0, rough: 0.9 }; wear = 0.2; break;
        default: break;
      }
      const out = detailMaterial(src, paint, wear);
      out.userData.vrSrc = src;
      return out;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
  });
}

/** CSS swatch for shop cards (approximates the in-game pattern). */
export function finishSwatch(fin: { pattern: Pattern; colors: string[] }): string {
  const [a, b = a, c2 = b, d = a] = fin.colors.length ? fin.colors : ['#42464d'];
  switch (fin.pattern) {
    case 'camo': return `radial-gradient(circle at 20% 30%, ${b} 0 18%, transparent 19%), radial-gradient(circle at 70% 60%, ${c2} 0 20%, transparent 21%), radial-gradient(circle at 45% 80%, ${d} 0 12%, transparent 13%), radial-gradient(circle at 85% 15%, ${b} 0 14%, transparent 15%), ${a}`;
    case 'digital': return `repeating-conic-gradient(${a} 0 25%, ${b} 0 50%) 0 0/12px 12px, ${a}`;
    case 'tiger': return `repeating-linear-gradient(100deg, ${a} 0 14px, ${b} 14px 22px)`;
    case 'carbon': return `repeating-conic-gradient(${a} 0 25%, ${b} 0 50%) 0 0/8px 8px`;
    case 'hex': return `radial-gradient(circle, transparent 55%, ${b} 58%, transparent 62%) 0 0/16px 16px, ${a}`;
    case 'fade': return `linear-gradient(90deg, ${a} 30%, ${b})`;
    case 'damascus': return `repeating-radial-gradient(ellipse at 30% 40%, ${a} 0 4px, ${b} 4px 7px)`;
    default: return a;
  }
}
