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
export type ThumbShape = 'square' | 'wide' | 'prize';
export interface ThumbOpts {
  shape?: ThumbShape;
  /** Gun that shows a weapon finish. */
  weapon?: WeaponId;
  /** Knife model that shows a knife finish. */
  blade?: string;
}

const SIZE: Record<ThumbShape, [number, number]> = { square: [440, 440], wide: [560, 260], prize: [720, 720] };
const cache = new Map<string, Promise<string>>();
const queue: Array<() => Promise<void>> = [];
let rendering = false;
let opening: Promise<void> | undefined;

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
  const factor = shape === 'prize' && s.r.getPixelRatio() < 1 ? 1.5 : 1;
  s.r.setSize(w * factor, h * factor, false);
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
    tilt.rotation.z = shape === 'wide' ? -Math.PI / 2 : -0.78;
  } else {
    turn.rotation.set(0.12, Math.PI / 2 - 0.42, 0);
    tilt.rotation.z = shape === 'wide' ? 0 : 0.62;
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

// Check priority just before rendering. An instant skip should put the prize ahead of the
// shelf and reel, even if an earlier card is waiting for the lid animation to finish.
function schedule() {
  if (rendering || !queue.length) return;
  rendering = true;
  setTimeout(async () => {
    try {
      await opening;
      await queue.shift()!();
    } finally {
      rendering = false;
      schedule();
    }
  }, 0);
}

// Only render queued art if a card still needs it. A missing target means an explicit preload.
const pending = new Map<string, Set<HTMLElement | undefined>>();
function enqueue(key: string, target: HTMLElement | undefined, make: () => Promise<string>, priority = false) {
  let p = cache.get(key);
  if (!p) {
    const cards = new Set<HTMLElement | undefined>();
    pending.set(key, cards);
    p = new Promise<string>((resolve, reject) => {
      const render = async () => {
        pending.delete(key);
        if (![...cards].some(card => !card || card.isConnected)) return reject(new Error('Card removed'));
        try { resolve(await make()); } catch (error) { reject(error); }
      };
      if (priority) queue.unshift(render);
      else queue.push(render);
      schedule();
    });
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  pending.get(key)?.add(target);
  return p;
}

// Only requested previews need decoding. Finishes on a non-default gun or blade still
// use the equipped model and the live renderer.
const previews = import.meta.glob<string>('./rewards/*.webp', { eager: true, import: 'default' });
function preview(kind: ItemKind | 'crate', id: string) {
  const url = previews[`./rewards/${kind}-${id}.webp`];
  if (!url) return;
  let pending = cache.get(url);
  if (!pending) {
    const img = new Image();
    img.src = url;
    pending = img.decode().then(() => url);
    cache.set(url, pending);
    pending.catch(() => cache.delete(url));
  }
  return pending;
}

/** Image URL for a shop item. Emotes have no model and resolve to null. */
export function itemThumb(kind: ItemKind, id: string, opts: ThumbOpts = {}, target?: HTMLElement): Promise<string> | null {
  const shape = opts.shape ?? 'square';
  const weapon = opts.weapon ?? 'kestrel', blade = opts.blade ?? 'flux';
  if (kind === 'portrait' || kind === 'background') return Promise.resolve(artUrl(kind, id));
  if (kind === 'emote') return null;
  const key = [kind, id, shape, kind === 'finish' ? weapon : '', kind === 'knife' ? blade : ''].join('|');
  const live = () => enqueue(key, target, () => renderItem(kind, id, shape, weapon, blade), shape === 'prize');
  const standard = (kind !== 'finish' || weapon === 'kestrel') && (kind !== 'knife' || blade === 'flux');
  if (standard && (shape === 'prize' || shape === 'square')) return preview(kind, id)?.catch(live) ?? live();
  return live();
}

/** Also used offline by tools/render-crates.mjs. */
export async function renderItem(kind: ItemKind, id: string, shape: ThumbShape, weapon: WeaponId = 'kestrel', blade = 'flux') {
  const s = setup();
  if (kind === 'skin') return shoot(s, await runnerModel(id, s.glow), shape, .04, shape === 'wide' ? .52 : 1);
  if (kind === 'weapon') return shoot(s, await weaponModel(id as WeaponId, undefined, shape), shape, .03);
  if (kind === 'finish') return shoot(s, await weaponModel(weapon, id, shape), shape, .03);
  if (kind === 'knife') return shoot(s, await weaponModel('knife', id, shape, blade), shape, .05);
  return shoot(s, await weaponModel('knife', 'factory', shape, id), shape, .05);
}

export async function renderClosedCrate(id: CrateId) {
  const s = setup(), rig = crateModel(id);
  rig.root.rotation.set(.36, -.55, 0);
  try { return await shoot(s, rig.root, 'prize', .045); }
  finally { rig.dispose(); }
}

export function crateThumb(id: CrateId, target?: HTMLElement): Promise<string> {
  const live = () => enqueue('crate|' + id, target, () => renderClosedCrate(id));
  return preview('crate', id)?.catch(live) ?? live();
}

export const OPENING = { columns: 6, rows: 6, size: 512, duration: 1060 };

/** Source for tools/render-crates.mjs and live fallback if the local atlas is unavailable. */
export function renderCrate(id: CrateId) {
  const s = setup(), rig = crateModel(id, true);
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!;
  const size = settings.quality === 'low' ? 640 : 720;
  canvas.width = canvas.height = size;
  const camera = new THREE.PerspectiveCamera(33, 1, .1, 15);
  camera.position.set(0, 2.15, 4.1);
  camera.lookAt(0, .73, 0);
  return {
    canvas, dispose: rig.dispose,
    draw(ms: number) {
      const wind = Math.min(1, ms / 510);
      const pop = Math.max(0, Math.min(1, (ms - 510) / 440));
      const release = 1 - (1 - pop) ** 3;
      rig.pose(wind ** 2, pop);
      rig.root.rotation.y = -.55 + wind * .35 + Math.sin(ms * .065) * wind ** 2 * .048 * (1 - release);
      rig.root.rotation.z = Math.sin(ms * .052) * wind * .028 * (1 - release);
      rig.root.position.y = .12 * wind - .29 * release + Math.sin(Math.PI * pop) * .075;
      s.holder.add(rig.root);
      try {
        const pixels = size * s.r.getPixelRatio();
        if (s.r.domElement.width !== pixels || s.r.domElement.height !== pixels) s.r.setSize(size, size, false);
        s.r.render(s.scene, camera);
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(s.r.domElement, 0, 0, size, size);
      } finally { s.holder.clear(); }
    },
  };
}

/** Decode just the selected crate. On slower devices the atlas keeps the lid, flash and
 * sound in sync without compiling a shader or copying a WebGL buffer during the reveal. */
export function loadOpening(id: CrateId) {
  const image = new Image();
  image.src = import.meta.env.BASE_URL + 'crates/' + id + '.webp';
  image.decode().catch(() => {});
  return image;
}

export function openingCrate(id: CrateId, image: HTMLImageElement | undefined) {
  const {size, columns, rows, duration} = OPENING;
  const cached = image?.complete && image.naturalWidth === columns*size && image.naturalHeight === rows*size;
  const live = cached ? undefined : renderCrate(id);
  const view = document.createElement('div');
  view.className = 'crate-frame';
  let animation: Animation | undefined;
  if (live) view.append(live.canvas);
  else if (image) {
    const count = columns*rows;
    image.style.width = columns*100 + '%';
    image.style.height = rows*100 + '%';
    view.append(image);
    // Let the compositor advance the poses independently of thumbnail decoding.
    animation = image.animate(Array.from({ length: count+1 }, (_,i) => {
      const frame = Math.min(count-1, i);
      return {
        transform: `translate3d(${-(frame%columns)*100/columns}%,${-Math.floor(frame/columns)*100/rows}%,0)`,
        easing: 'step-end',
      };
    }), { duration, fill: 'both' });
  }
  // Avoid starting expensive offscreen WebGL work during the one-second opening.
  let release!: () => void;
  opening = new Promise<void>(resolve => { release = resolve; });
  return {
    view,
    dispose() {
      release();
      opening = undefined;
      animation?.cancel();
      live?.dispose();
    },
    draw(ms: number) { live?.draw(ms); },
  };
}
