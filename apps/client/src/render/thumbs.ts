import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { SKIN_BY_ID, type ArtKind, type CrateId, type ItemKind, type WeaponId } from '@vr/shared';
import { PlayerViews } from './players';
import { loadRunner, loadTpWeapon, loadWeapon } from './models';
import { applyBlade } from './flux';
import { applyCharacterSkin, applyWeaponFinish } from './finish';
import { settings } from '../engine/settings';
import { crateModel } from './chests';

/**
 * Shop icons rendered from the real game models, so a finish appears painted on a gun, a character
 * skin on the runner and a knife finish on the knife. One small offscreen renderer draws them one at a
 * time and the images are cached for the session.
 */
export type ThumbShape = 'tall' | 'square' | 'wide';
export interface ThumbOpts {
  shape?: ThumbShape;
  /** Gun that shows a weapon finish. */
  weapon?: WeaponId;
  /** Knife model that shows a knife finish. */
  blade?: string;
}

const SIZE: Record<ThumbShape, [number, number]> = { tall: [420, 560], square: [440, 440], wide: [560, 260] };
const cache = new Map<string, Promise<string>>();
let queue: Promise<unknown> = Promise.resolve();

interface Stage { r: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.OrthographicCamera; holder: THREE.Group; glow: THREE.Material }
let stage: Stage | null = null;
function setup(): Stage {
  if (stage) return stage;
  const canvas = document.createElement('canvas');
  const low = settings.quality === 'low';
  const r = new THREE.WebGLRenderer({ canvas, antialias: !low, alpha: true, preserveDrawingBuffer: true });
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.12;
  r.setPixelRatio(low ? 0.5 : 1);
  r.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(r), room = new RoomEnvironment();
  scene.environment = pm.fromScene(room, 0.04, 0.1, 100, { size: low ? 64 : 256 }).texture;
  room.dispose(); pm.dispose();
  const key = new THREE.DirectionalLight(0xfff1e0, 2.6); key.position.set(2, 3, 4);
  const rim = new THREE.DirectionalLight(0x9cc4ff, 2.2); rim.position.set(-3, 1.5, -2);
  const fill = new THREE.HemisphereLight(0xdfe8ff, 0x2a2230, 0.55);
  const holder = new THREE.Group();
  scene.add(key, rim, fill, holder);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
  const glow = new THREE.MeshStandardMaterial({ color: '#ff4714', emissive: '#ff4714', emissiveIntensity: 0.5, roughness: 0.2 });
  return (stage = { r, scene, cam, holder, glow });
}

export function artUrl(kind: ArtKind, id: string) {
  const base = import.meta.env.BASE_URL;
  if (kind === 'background') return base + 'backdrops/' + id + '.webp';
  return base + 'portraits/' + id + (Object.hasOwn(SKIN_BY_ID, id) ? '.webp' : '.svg');
}

// Cache just the current loadout. Switching scenes needs no WebGL work.
let lastRunner: { key: string; frame: Promise<HTMLCanvasElement> } | undefined;
let lobbyView: PlayerViews | undefined;
export function lobbyRunner(skin: string, weapon: WeaponId, finish: string) {
  const key = [skin, weapon, finish].join('|');
  if (lastRunner?.key === key) return lastRunner.frame;
  const frame = Promise.all([loadRunner(), loadTpWeapon(weapon)]).then(([src]) => {
    // All work on the shared thumbnail stage is synchronous, including the copy.
    const s = setup();
    const view = lobbyView ??= new PlayerViews();
    const camera = new THREE.PerspectiveCamera(49, 16 / 9, 0.01, 100);
    camera.position.set(2.58 * Math.sin(-0.55), 0.81, 2.58 * Math.cos(-0.55));
    camera.lookAt(0, 1, 0);
    camera.rotateZ(-0.17);
    camera.setViewOffset(1600, 900, -333, 0, 1600, 900);
    try {
      view.poseLobby(src, skin, weapon, finish);
      s.holder.add(view.group);
      s.r.setSize(1600, 900, false);
      s.r.render(s.scene, camera);
      const canvas = document.createElement('canvas');
      canvas.width = s.r.domElement.width;
      canvas.height = s.r.domElement.height;
      canvas.getContext('2d')!.drawImage(s.r.domElement, 0, 0);
      return canvas;
    } finally {
      s.holder.clear();
      view.clear();
    }
  });
  lastRunner = { key, frame };
  frame.catch(() => { if (lastRunner?.frame === frame) lastRunner = undefined; });
  return frame;
}

/** Turn and tilt the model, then fit an orthographic camera tightly around it. */
function shoot(s: Stage, model: THREE.Object3D, shape: ThumbShape, margin: number, crop = 1) {
  const [w, h] = SIZE[shape];
  s.holder.clear();
  s.holder.add(model);
  s.holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(s.holder, true);
  // Keep only the top part (a head-and-shoulders shot of a character in a wide slot).
  box.min.y = box.max.y - (box.max.y - box.min.y) * crop;
  const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  let fw = size.x, fh = size.y;
  if (fw / fh > w / h) fh = fw * h / w; else fw = fh * w / h;
  fw *= 1 + margin * 2; fh *= 1 + margin * 2;
  Object.assign(s.cam, { left: -fw / 2, right: fw / 2, top: fh / 2, bottom: -fh / 2, near: 0.01, far: size.z + 20 });
  s.cam.position.set(c.x, c.y, box.max.z + 5);
  s.cam.lookAt(c.x, c.y, 0);
  s.cam.updateProjectionMatrix();
  s.r.setSize(w, h, false);
  s.r.render(s.scene, s.cam);
  s.holder.clear();
  // Let the browser encode between input events. Cached URLs live for the page lifetime.
  return new Promise<string>((resolve, reject) => {
    s.r.domElement.toBlob(blob => blob ? resolve(URL.createObjectURL(blob)) : reject(new Error('Thumbnail encoding failed')));
  });
}

/** A gun or knife laid on a diagonal (pointing up and right) so it fills a card instead of a thin strip. */
async function weaponModel(id: WeaponId, finish: string | undefined, shape: ThumbShape, blade?: string) {
  const src = await loadWeapon(id);
  const m = src.clone(true);
  if (id === 'knife') applyBlade(m, blade);
  applyWeaponFinish(m, id, finish ?? (id === 'knife' ? 'factory' : undefined));
  m.getObjectByName('arm_r')?.removeFromParent();
  m.getObjectByName('arm_l')?.removeFromParent();
  m.traverse(o => { if (o.name === 'bracer') o.visible = false; });
  const turn = new THREE.Group(), tilt = new THREE.Group();
  turn.add(m); tilt.add(turn);
  if (id === 'knife') {
    // The blade points along +y: show its broad face and lean it.
    turn.rotation.set(0, -0.45, 0);
    m.getObjectByName('body')?.rotation.set(0, 0, 0);
    tilt.rotation.z = shape === 'wide' ? -Math.PI / 2 : shape === 'tall' ? -0.42 : -0.78;
  } else {
    turn.rotation.set(0.12, Math.PI / 2 - 0.42, 0);
    tilt.rotation.z = shape === 'wide' ? 0 : shape === 'tall' ? 0.95 : 0.62;
  }
  return tilt;
}

async function runnerModel(skin: string, glow: THREE.Material) {
  const m = (await loadRunner()).clone(true);
  applyCharacterSkin(m, skin);
  m.getObjectByName('scarf')!.rotation.x = -.58;
  m.traverse(o => {
    const me = o as THREE.Mesh;
    if (!me.isMesh) return;
    const name = (me.material as THREE.Material).userData?.vrSrc?.name ?? (me.material as THREE.Material).name;
    if (name === 'Accent' || name === 'Visor') me.material = glow;
  });
  m.getObjectByName('neck')!.rotation.y = -.16;
  m.getObjectByName('elR')!.rotation.x = .27;
  m.getObjectByName('elL')!.rotation.x = .12;
  m.getObjectByName('hipL')!.rotation.x = .12;
  m.getObjectByName('hipR')!.rotation.x = -.09;
  for (const [n, z] of [['shL', -0.18], ['shR', 0.18], ['hipL', -.1], ['hipR', .1]] as const) { const j = m.getObjectByName(n); if (j) j.rotation.z = z; }
  const turn = new THREE.Group();
  turn.add(m);
  turn.rotation.y = Math.PI - 0.38;
  return turn;
}

// Only render queued art if a card still needs it. A missing target means an explicit preload.
const pending = new Map<string, Set<HTMLElement | undefined>>();
function enqueue(key: string, target: HTMLElement | undefined, make: () => Promise<string>) {
  let p = cache.get(key);
  if (!p) {
    // One render at a time, each in its own task so the menu stays responsive.
    const cards = new Set<HTMLElement | undefined>();
    pending.set(key, cards);
    p = queue.then(() => new Promise(r => setTimeout(r, 0))).then(() => {
      pending.delete(key);
      if (![...cards].some(card => !card || card.isConnected)) throw new Error('Card removed');
      return make();
    });
    queue = p.catch(() => {});
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  pending.get(key)?.add(target);
  return p;
}

/** Image URL for a shop item. Emotes have no model and resolve to null. */
export function itemThumb(kind: ItemKind, id: string, opts: ThumbOpts = {}, target?: HTMLElement): Promise<string> | null {
  const shape = opts.shape ?? 'square';
  const weapon = opts.weapon ?? 'kestrel', blade = opts.blade ?? 'flux';
  if (kind === 'portrait' || kind === 'background') return Promise.resolve(artUrl(kind, id));
  if (kind === 'emote') return null;
  const key = [kind, id, shape, kind === 'finish' ? weapon : '', kind === 'knife' ? blade : ''].join('|');
  return enqueue(key, target, async () => {
    const s = setup();
    if (kind === 'skin') return shoot(s, await runnerModel(id, s.glow), shape, .04, shape === 'wide' ? .52 : 1);
    if (kind === 'weapon') return shoot(s, await weaponModel(id as WeaponId, undefined, shape), shape, .03);
    if (kind === 'finish') return shoot(s, await weaponModel(weapon, id, shape), shape, .03);
    if (kind === 'knife') return shoot(s, await weaponModel('knife', id, shape, blade), shape, .05);
    return shoot(s, await weaponModel('knife', 'factory', shape, id), shape, .05);
  });
}

/** Crates rendered from the same chests the Battle Royale uses, closed or with the lid thrown open. */
export function crateThumb(id: CrateId, open = false, target?: HTMLElement): Promise<string> {
  return enqueue(`crate|${id}|${open}`, target, async () => {
    const s = setup();
    const model = crateModel(id, open);
    const turn = new THREE.Group();
    turn.add(model);
    turn.rotation.set(0.42, -0.62, 0);
    return shoot(s, turn, 'square', .06);
  });
}
