import * as THREE from 'three';
import type { MapDef } from '@vr/shared';
import { Tile, layer, surfaceArray } from './environment/paint';
import { paintGround } from './environment/ground';

export interface MatDef {
  tex: Tile;
  color: string;
  /** Meters per texture repeat. */
  scale: number;
  rough?: number;
  /** Unlit emissive color (neon). */
  glow?: boolean;
  transparent?: boolean;
  noShadow?: boolean;
}

export const MATS: Record<string, MatDef> = {
  snow: { tex: 'snow', color: '#e1efff', scale: 8, rough: 0.9 },
  ice: { tex: 'ice', color: '#73c3ee', scale: 6, rough: 0.27 },
  lagoon: { tex: 'water', color: '#14a5b1', scale: 4, rough: 0.22 },
  reef: { tex: 'rock', color: '#a76a45', scale: 5, rough: 0.96 },
  timber: { tex: 'timber', color: '#ab693d', scale: 3.5, rough: 0.86 },
  floor_grid: { tex: 'grid', color: '#727e97', scale: 4, rough: 0.85 },
  panel_dark: { tex: 'panel', color: '#3a3f46', scale: 4, rough: 0.7 },
  panel_grey: { tex: 'panel', color: '#46597a', scale: 3, rough: 0.7 },
  panel_white: { tex: 'panel', color: '#d9dde2', scale: 4, rough: 0.55 },
  concrete: { tex: 'concrete', color: '#acb7bd', scale: 4, rough: 0.9 },
  concrete_dark: { tex: 'concrete', color: '#5d5d5b', scale: 4, rough: 0.92 },
  concrete_warm: { tex: 'concrete', color: '#a89b8a', scale: 4, rough: 0.9 },
  brick: { tex: 'brick', color: '#8a4a3a', scale: 2.4, rough: 0.92 },
  brick_tan: { tex: 'brick', color: '#a88b6a', scale: 2.4, rough: 0.92 },
  brick_dark: { tex: 'brick', color: '#4c3b36', scale: 2.4, rough: 0.92 },
  plaster: { tex: 'stucco', color: '#c9bfae', scale: 5, rough: 0.95 },
  plaster_teal: { tex: 'stucco', color: '#4f7d7a', scale: 5, rough: 0.95 },
  plaster_rust: { tex: 'stucco', color: '#a5603f', scale: 5, rough: 0.95 },
  asphalt: { tex: 'asphalt', color: '#3d3f43', scale: 6, rough: 0.96 },
  sidewalk: { tex: 'tile', color: '#8f8c86', scale: 3.6, rough: 0.9 },
  roof: { tex: 'roof', color: '#57585a', scale: 3, rough: 1, noShadow: true },
  trim: { tex: 'plain', color: '#c9c4ba', scale: 2, rough: 0.7 },
  trim_dark: { tex: 'plain', color: '#273445', scale: 2, rough: 0.6 },
  metal: { tex: 'metal', color: '#8c9399', scale: 2, rough: 0.45 },
  metal_dark: { tex: 'metal', color: '#3b3f44', scale: 2, rough: 0.5 },
  metal_yellow: { tex: 'metal', color: '#ffac28', scale: 2, rough: 0.5 },
  hazard: { tex: 'stripes', color: '#e2b23a', scale: 1.5, rough: 0.6 },
  grate: { tex: 'grate', color: '#8da3ae', scale: 1.5, rough: 0.6 },
  rail: { tex: 'plain', color: '#a7adb3', scale: 2, rough: 0.4 },
  crate: { tex: 'crate', color: '#c49059', scale: 1.2, rough: 0.85 },
  crate_green: { tex: 'crate', color: '#69876c', scale: 1.2, rough: 0.85 },
  container_red: { tex: 'corrugated', color: '#de4635', scale: 2.6, rough: 0.6 },
  container_blue: { tex: 'corrugated', color: '#257ca9', scale: 2.6, rough: 0.6 },
  container_green: { tex: 'corrugated', color: '#278773', scale: 2.6, rough: 0.6 },
  container_yellow: { tex: 'corrugated', color: '#f8ac26', scale: 2.6, rough: 0.6 },
  container_white: { tex: 'corrugated', color: '#e6e2d4', scale: 2.6, rough: 0.6 },
  container_red_roof: { tex: 'metal', color: '#7c2a21', scale: 2, rough: 0.7 },
  container_blue_roof: { tex: 'metal', color: '#24496b', scale: 2, rough: 0.7 },
  container_green_roof: { tex: 'metal', color: '#2f5639', scale: 2, rough: 0.7 },
  container_yellow_roof: { tex: 'metal', color: '#9c7923', scale: 2, rough: 0.7 },
  container_white_roof: { tex: 'metal', color: '#a1a4a6', scale: 2, rough: 0.7 },
  glass: { tex: 'glass', color: '#86b7c9', scale: 3, rough: 0.1, transparent: true, noShadow: true },
  window_warm: { tex: 'window', color: '#2a2622', scale: 3.2, rough: 0.3, noShadow: true },
  window_cool: { tex: 'window', color: '#1f2630', scale: 3.2, rough: 0.3, noShadow: true },
  window_dark: { tex: 'window', color: '#1a1d22', scale: 3.2, rough: 0.2, noShadow: true },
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
  pad: { tex: 'stripes', color: '#2b3a44', scale: 1.2, rough: 0.5 },
  wood: { tex: 'timber', color: '#6e5036', scale: 2, rough: 0.9 },
  foliage: { tex: 'grass', color: '#3f5a36', scale: 2, rough: 1 },
  car_red: { tex: 'plain', color: '#8e2a2a', scale: 2, rough: 0.35 },
  car_blue: { tex: 'plain', color: '#27476b', scale: 2, rough: 0.35 },
  car_white: { tex: 'plain', color: '#c7c9cc', scale: 2, rough: 0.35 },
  car_dark: { tex: 'plain', color: '#22252a', scale: 2, rough: 0.35 },
  car_glass: { tex: 'plain', color: '#1d2630', scale: 2, rough: 0.1 },
  arena_white: { tex: 'panel', color: '#e4e7ea', scale: 4, rough: 0.35 },
  arena_grey: { tex: 'panel', color: '#637695', scale: 4, rough: 0.4 },
  arena_dark: { tex: 'panel', color: '#333d5d', scale: 4, rough: 0.45 },
  arena_floor: { tex: 'grid', color: '#99a5c1', scale: 5, rough: 0.3 },
  arena_accent: { tex: 'panel', color: '#4f6f91', scale: 2, rough: 0.35 },
  arena_orange: { tex: 'panel', color: '#c8632f', scale: 2, rough: 0.4 },
  sand: { tex: 'sand', color: '#b39c76', scale: 3, rough: 1 },
  tank: { tex: 'metal', color: '#7d8a8e', scale: 3, rough: 0.5 },
  cladding: { tex: 'cladding', color: '#aeb3b5', scale: 3, rough: 0.55 },
  cladding_blue: { tex: 'cladding', color: '#6d8796', scale: 3, rough: 0.55 },
  yard: { tex: 'concrete', color: '#8c8a84', scale: 6, rough: 0.92 },
};

export interface MaterialLib {
  def(id: string): MatDef;
  get(pass: 'light' | 'glass' | 'detail' | 'solid'): THREE.Material;
  dispose(): void;
}

/**
 * Use the built-in lighting and shadow chunks so scene lights, fog and the
 * post chain work on all presets. Packed face attributes let every painted
 * surface in a sector share one draw. No extra full-screen pass.
 */
export function createMaterialLib(quality: 'low' | 'medium' | 'high' | 'ultra', map: MapDef, anisotropy = 4): MaterialLib {
  const low = quality === 'low';
  const plates = surfaceArray(low, anisotropy),
    ground = paintGround(map, low);
  const surface = new THREE.MeshLambertMaterial({ vertexColors: true });
  const light = new THREE.MeshBasicMaterial({ vertexColors: true });
  const glass = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.43, depthWrite: false });
  const defs: Record<string, MatDef> = {};
  for (const [id, d] of Object.entries(MATS)) {
    const tex = id === 'yard' && map.decor?.trees ? 'grass' : d.tex;
    defs[id] = { ...d, tex, color: map.theme.palette?.[id] ?? d.color };
  }
  const def = (id: string) => defs[id] ?? defs.concrete;
  const sun = new THREE.Vector3(...map.theme.sunDir).normalize();
  const varying = `
    varying vec4 vMargin;
    varying vec4 vFinish;
    varying vec2 vTile;
    varying vec3 vWorld;
    varying vec3 vFace;
  `;
  surface.onBeforeCompile = sh => {
    sh.uniforms.vrPlates = { value: plates };
    sh.uniforms.vrGround = { value: ground.tex };
    sh.uniforms.vrSpan = { value: ground.span };
    sh.uniforms.vrSun = { value: sun };
    sh.uniforms.vrNight = { value: ['urban', 'afterglow', 'overpass', 'orbit'].includes(map.id) ? 1 : 0.12 };
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 margin;
        attribute vec4 finish;
        ${varying}`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vMargin=margin;
        vFinish=finish;
        vTile=uv;
        vWorld=position;
        vFace=normal;
      `
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform highp sampler2DArray vrPlates;
        uniform sampler2D vrGround;
        uniform float vrSpan,vrNight;
        uniform vec3 vrSun;
        ${varying}
      `
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 paint = texture(vrPlates,vec3(vTile,vFinish.x)).rgb;
        vec4 field = texture2D(vrGround,vWorld.xz/vrSpan+.5);
        // Texture and ground are stored in display values. Soft painted
        // highlights survive in shade without noisy normals or PBR sparkle.
        float bevel = vFinish.y;
        float gloss = vFinish.z;
        float bed = vFinish.w;
        vec2 st = min(vMargin.xy,vMargin.zw);
        float edge = min(st.x,st.y);
        float width = clamp(fwidth(edge),.002,.25);
        float rim = (1.-smoothstep(.012,.012+width,edge)) * .032/(width+.032);
        float lip = (1.-smoothstep(.047,.047+width,edge)) * .07/(width+.07);
        float wall = 1.-abs(vFace.y);
        float base = (1.-smoothstep(0.,.9,vMargin.y))*wall;
        float under = (1.-smoothstep(0.,.22,vMargin.w))*wall;
        float contact = 1.-bevel*(.36*base+.1*under);
        vec3 viewDir = normalize(cameraPosition-vWorld);
        float grazing = 1.-max(0.,dot(viewDir,vFace));
        vec3 sheen = vec3(.34,.57,.82)*grazing*grazing*gloss;
        float shadowBlend = 1.;
        #ifdef USE_SHADOWMAP
          // The live shadow square is centred on the camera. Blend to
          // the sun projection before its edges, including when scoped.
          shadowBlend = smoothstep(30.,46.,distance(cameraPosition,vWorld));
        #endif
        vec3 brushed = paint*paint*1.085;
        if(abs(vFinish.x-${layer('window')}.0)<.1) {
          // Choose illumination per whole pane, independent of the four
          // repeated reflection designs and continuous along a window band.
          vec2 cell=floor(vTile*vec2(4.,2.));
          float seed=cell.x*1.371+cell.y*.37+floor((vWorld.y+vMargin.w)*.3125+.26)*4.69;
          float roll=fract(52.982*fract(seed*.7192)*fract(.71+seed*.571));
          float lit=step(1.-vrNight*.216,roll);
          vec3 pane=paint*paint;
          vec3 amber=vec3(1.,.51+.32*roll,.23)*pow(paint.b,2.)*2.7;
          vec3 glass=pane*mix(vec3(.39,.58,.73),vec3(.89,.71,.86),roll);
          diffuseColor.rgb=mix(glass,amber*.51,lit);
          totalEmissiveRadiance+=mix(glass*(.17+.28*vrNight),amber*.86,lit)+sheen*.23;

        } else {
          diffuseColor.rgb *= brushed*mix(vec3(1.),field.rgb*field.rgb,max(0.,bed));
          diffuseColor.rgb *= contact*(1.-lip*bevel*.22);
          diffuseColor.rgb += rim*bevel*(.095+diffuseColor.rgb*.55);
          totalEmissiveRadiance+=(sheen*.15+rim*bevel*.022)*contact;
        }
        float castLight = mix(1.,field.a,abs(bed)*shadowBlend);
      `
      )
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
        reflectedLight.directDiffuse *= castLight;
        // A broad glint on lacquer and metal, suppressed in shadow.
        vec3 hv = normalize(vrSun+viewDir);
        float spec = pow(max(0.,dot(vFace,hv)),32.) * gloss;
        reflectedLight.directDiffuse += min(reflectedLight.directDiffuse,vec3(.5))*spec*.8;
        reflectedLight.indirectDiffuse *= vec3(1.,1.04,1.08);
      `
      );
  };
  surface.customProgramCacheKey = () => 'vr-plates-v1';
  return {
    def,
    get: pass => (pass === 'light' ? light : pass === 'glass' ? glass : surface),
    dispose() {
      plates.dispose();
      ground.tex.dispose();
      surface.dispose();
      light.dispose();
      glass.dispose();
    },
  };
}
