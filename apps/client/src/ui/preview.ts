import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EMOTES, MoveState, NetPlayer, WeaponId } from '@vr/shared';
import { loadWeapon, loadRunner } from '../render/models';
import { applyBlade } from '../render/flux';
import { applyWeaponFinish, applyCharacterSkin } from '../render/finish';
import { settings } from '../engine/settings';
import { PlayerViews } from '../render/players';
import { equippedFinish, wallet } from '../game/shop';

/**
 * Live turntable of the actual weapon model for the loadout screen (drag to rotate).
 * Uses its own small renderer so it can sit in normal page layout.
 */
export class WeaponPreview {
  readonly canvas = document.createElement('canvas');
  private r: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(26, 1, 0.01, 20);
  private holder = new THREE.Group();
  private model: THREE.Object3D | null = null;
  private dance?: { views: PlayerViews; start: number; index: number; runner: NetPlayer };
  private yaw = -0.55;
  private vel = 0;
  private dragging = false;
  private lastX = 0;
  private raf = 0;
  private alive = true;
  private redraw = true;
  private environment: THREE.WebGLRenderTarget;
  private glow = new THREE.MeshStandardMaterial({ color: '#ff4714', emissive: '#ff4714', emissiveIntensity: 0.5, roughness: 0.2 });
  private showToken = 0;
  private ro: ResizeObserver;

  constructor() {
    const low = settings.quality === 'low';
    this.r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !low, alpha: true });
    this.r.outputColorSpace = THREE.SRGBColorSpace;
    this.r.toneMapping = THREE.ACESFilmicToneMapping;
    this.r.toneMappingExposure = 1.05;
    this.r.setPixelRatio(Math.min(low ? 1 : 2, devicePixelRatio));
    const pm = new THREE.PMREMGenerator(this.r);
    const room = new RoomEnvironment();
    this.environment = pm.fromScene(room, 0.04, 0.1, 100, { size: low ? 64 : 256 });
    this.scene.environment = this.environment.texture;
    room.dispose();
    pm.dispose();
    const key = new THREE.DirectionalLight(0xfff2e6, 2.4); key.position.set(2, 3, 2);
    const rim = new THREE.DirectionalLight(0x9fbbe0, 1.6); rim.position.set(-2, 1, -3);
    this.scene.add(key, rim, this.holder);
    this.cam.position.set(0, 0.08, 1.6);
    this.cam.lookAt(0, 0, 0);
    this.canvas.addEventListener('pointerdown', (e) => { this.dragging = true; this.lastX = e.clientX; this.canvas.setPointerCapture(e.pointerId); });
    this.canvas.addEventListener('pointermove', (e) => { if (!this.dragging) return; const dx = e.clientX - this.lastX; this.lastX = e.clientX; this.redraw = true; this.yaw += dx * 0.01; this.vel = dx * 0.01; });
    this.canvas.addEventListener('lostpointercapture', () => { this.dragging = false; });
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.canvas);
    let last = performance.now();
    const loop = (now: number) => {
      if (!this.alive) return;
      this.raf = requestAnimationFrame(loop);
      const frames = Math.min(4, (now - last) * .06);
      last = now;
      // A stationary model only needs another frame after a drag, resize or selection.
      if (settings.reduceMotion && !this.dance && !this.redraw) return;
      this.redraw = false;
      if (!this.dragging && !settings.reduceMotion) { this.yaw += frames * ((this.dance ? 0 : .003) + this.vel); this.vel *= .94 ** frames; }
      if (this.dance) {
        const { views, start, index, runner } = this.dance;
        const t = (now - start) / 1000, duration = EMOTES[index].dur;
        runner.yaw = Math.PI + this.yaw;
        const emote = { e: index, t: t % duration, key: Math.floor(t / duration) };
        views.sync([{ p: runner, name: '', friendly: false, isLocal: false, skin: wallet.skin, blade: wallet.blade, fin: wallet.fin, emote }], frames / 60, this.cam);
      } else {
        this.holder.rotation.y = this.yaw;
        const coil = this.model?.getObjectByName('reactor');
        if (coil && !settings.reduceMotion) coil.rotation.z += frames * .026;
      }
      this.r.render(this.scene, this.cam);
    };
    loop(last);
  }

  private resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.redraw = true;
    this.r.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  private clearDance() {
    if (!this.dance) return;
    this.dance.views.clear();
    this.dance.views.group.removeFromParent();
    this.dance = undefined;
    this.cam.position.set(0, .08, 1.6);
    this.cam.lookAt(0, 0, 0);
  }

  async showEmote(id: string) {
    const token = ++this.showToken;
    await loadRunner();
    if (!this.alive || token !== this.showToken) return;
    this.model?.removeFromParent();
    this.model = null;
    const views = this.dance?.views ?? new PlayerViews();
    views.fx.muted = true;
    views.clear();
    this.scene.add(views.group);
    const index = EMOTES.findIndex(e => e.id === id);
    this.yaw = this.vel = 0;
    this.cam.position.set(0, 1.38, ['backflip', 'zen', 'powerup'].includes(id) ? 7.6 : 5.85);
    this.cam.lookAt(0, 1.09, 0);
    this.dance = { views, index, start: performance.now(), runner: {
      id: 1, flags: 1, hp: 100, team: 0, weapon: 0, ads: 0, state: MoveState.Ground,
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: Math.PI, pitch: 0, emote: index, emoteStart: 0,
    } };
  }

  /** Character skin preview (the runner model, standing with arms slightly out). */
  async showCharacter(skin: string) {
    const token = ++this.showToken;
    const src = await loadRunner();
    if (!this.alive || token !== this.showToken) return;
    this.clearDance();
    if (this.model) this.holder.remove(this.model);
    const m = src.clone(true);
    applyCharacterSkin(m, skin);
    m.getObjectByName('scarf')!.rotation.x = -.58;
    const glow = this.glow;
    m.traverse((o) => { const me = o as THREE.Mesh; if (!me.isMesh) return; const n = (me.material as THREE.Material).userData?.vrSrc?.name ?? (me.material as THREE.Material).name; if (n === 'Accent' || n === 'Visor') me.material = glow; });
    m.getObjectByName('neck')!.rotation.y = -.16;
    m.getObjectByName('elR')!.rotation.x = .27;
    m.getObjectByName('elL')!.rotation.x = .12;
    m.getObjectByName('hipL')!.rotation.x = .12;
    m.getObjectByName('hipR')!.rotation.x = -.09;
    for (const [n, z] of [['shL', -0.18], ['shR', 0.18], ['hipL', -.1], ['hipR', .1]] as const) { const j = m.getObjectByName(n); if (j) j.rotation.z = z; }
    const box = new THREE.Box3().setFromObject(m);
    const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    m.position.sub(c);
    const wrap = new THREE.Group();
    wrap.add(m);
    wrap.scale.setScalar(0.66 / size.y);
    wrap.rotation.y = Math.PI; // face the camera
    this.redraw = true;
    this.model = wrap;
    this.holder.add(wrap);
  }

  async show(id: WeaponId, finish?: string, blade = wallet.blade) {
    const token = ++this.showToken;
    const src = await loadWeapon(id);
    if (!this.alive || token !== this.showToken) return;
    this.clearDance();
    if (this.model) this.holder.remove(this.model);
    const m = src.clone(true);
    if (id === 'knife') applyBlade(m, blade);
    applyWeaponFinish(m, id, finish ?? equippedFinish(id));
    m.getObjectByName('arm_r')?.removeFromParent();
    m.getObjectByName('arm_l')?.removeFromParent();
    if (id === 'knife') {
      // Present the broad face across the turntable, clear of the zoom limits.
      const hook = blade === 'raven' || blade === 'crescent';
      m.getObjectByName('body')!.rotation.set(0, hook ? Math.PI : 0, hook ? 1.66 : -1.2, 'YXZ');
      this.yaw = -.32; this.vel = 0;
    }
    // centre & fit the weapon
    const box = new THREE.Box3().setFromObject(m);
    const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    m.position.sub(c);
    const s = (id === 'knife' ? .81 : .95) / Math.max(size.x, size.y, size.z);
    const wrap = new THREE.Group();
    wrap.add(m);
    wrap.scale.setScalar(s);
    wrap.rotation.y = id === 'knife' ? 0 : Math.PI / 2;
    this.redraw = true;
    this.model = wrap;
    this.holder.add(wrap);
  }

  dispose() {
    this.alive = false;
    this.clearDance();
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.glow.dispose();
    this.environment.dispose();
    this.r.dispose();
  }
}
