import { fluxKnife } from './flux';
import { addBracers, buildRunnerArmor } from './runner';
import { variantModel, isVariant, baseRig } from './energy';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { WeaponId, WEAPON_IDS } from '@vr/shared';

/**
 * Loads the Blender-authored weapon GLBs (Draco-compressed) once and caches them.
 * Optical glass gets a dedicated transparent material; everything else keeps the PBR
 * materials authored in Blender.
 */
const BASE = import.meta.env.BASE_URL;
let loader: GLTFLoader | null = null;
const cache = new Map<WeaponId, Promise<THREE.Group>>();

function getLoader() {
  if (!loader) {
    const draco = new DRACOLoader();
    draco.setDecoderPath(BASE + 'draco/');
    loader = new GLTFLoader();
    loader.setDRACOLoader(draco);
  }
  return loader;
}

export const lensMaterial = new THREE.MeshStandardMaterial({
  color: '#9fb8cc', metalness: 0.1, roughness: 0.04, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.6,
});

export function loadWeapon(id: WeaponId): Promise<THREE.Group> {
  let p = cache.get(id);
  if (!p) {
    p = isVariant(id)
      ? loadWeapon(baseRig(id)).then(base => variantModel(id,base))
      : id === 'knife' ? Promise.resolve(fluxKnife(true)) : getLoader().loadAsync(`${BASE}models/weapons/${id}.glb`).then((g) => {
      const root = g.scene;
      addBracers(root);
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.frustumCulled = false;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat, i) => {
          if (mat.name === 'Lens') {
            if (Array.isArray(m.material)) m.material[i] = lensMaterial; else m.material = lensMaterial;
            m.renderOrder = 5;
          } else if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            (mat as THREE.MeshStandardMaterial).envMapIntensity = 1.0;
          }
        });
      });
      return root;
    });
    cache.set(id, p);
  }
  return p;
}

/** Start loading every weapon in the background (called at boot, after first paint). */
export function preloadWeapons() { loadRunner().catch(() => {}); for (const id of WEAPON_IDS) loadWeapon(id).catch(() => {}); }

/** Synchronous access once loaded (null while still loading). */
const ready = new Map<WeaponId, THREE.Group>();
export function weaponIfReady(id: WeaponId): THREE.Group | null {
  if (ready.has(id)) return ready.get(id)!;
  loadWeapon(id).then((g) => ready.set(id, g)).catch(() => {});
  return null;
}

/** Third-person LOD (decimated in Blender, weapon only) for other players' avatars. */
const tpReady = new Map<WeaponId, THREE.Group>();
const tpLoading = new Map<WeaponId, Promise<THREE.Group>>();
export function loadTpWeapon(id: WeaponId): Promise<THREE.Group> {
  const ready = tpReady.get(id);
  if (ready) return Promise.resolve(ready);
  const pending = tpLoading.get(id);
  if (pending) return pending;
  const load = isVariant(id) ? loadTpWeapon(baseRig(id)).then(base => variantModel(id, base))
    : id === 'knife' ? Promise.resolve(fluxKnife(false))
    : getLoader().loadAsync(`${BASE}models/weapons/${id}_tp.glb`).then(g => {
      g.scene.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
      return g.scene;
    });
  const result = load.then(model => {
    tpReady.set(id, model);
    return model;
  }).finally(() => tpLoading.delete(id));
  tpLoading.set(id, result);
  return result;
}

export function tpWeaponIfReady(id: WeaponId): THREE.Group | null {
  const model = tpReady.get(id);
  if (!model && !tpLoading.has(id)) loadTpWeapon(id).catch(() => {});
  return model ?? null;
}

/** Player character (Blender, rigid parts on named joints). */
let runnerP: Promise<THREE.Group> | null = null;
let runnerReady: THREE.Group | null = null;
export function loadRunner(): Promise<THREE.Group> {
  if (!runnerP) {
    runnerP = getLoader().loadAsync(`${BASE}models/runner.glb`).then((g) => {
      g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; } });
      buildRunnerArmor(g.scene);
      runnerReady = g.scene;
      return g.scene;
    });
    runnerP.catch(() => { runnerP = null; });
  }
  return runnerP;
}
export function runnerIfReady(): THREE.Group | null { if (!runnerReady) loadRunner().catch(() => {}); return runnerReady; }

/** Map props (cars, ...) from public/models/props/<name>.glb. */
const propCache = new Map<string, Promise<THREE.Group>>();
export function loadProp(name: string): Promise<THREE.Group> {
  let pr = propCache.get(name);
  if (!pr) {
    pr = getLoader().loadAsync(`${BASE}models/props/${name}.glb`).then((g) => g.scene);
    propCache.set(name, pr);
    pr.catch(() => propCache.delete(name));
  }
  return pr;
}
