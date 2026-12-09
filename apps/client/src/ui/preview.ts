import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { WeaponId } from '@vr/shared';
import { loadWeapon } from '../render/models';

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
  private yaw = -0.55;
  private vel = 0;
  private dragging = false;
  private lastX = 0;
  private raf = 0;
  private alive = true;
  private ro: ResizeObserver;

  constructor() {
    this.r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.r.outputColorSpace = THREE.SRGBColorSpace;
    this.r.toneMapping = THREE.ACESFilmicToneMapping;
    this.r.toneMappingExposure = 1.05;
    this.r.setPixelRatio(Math.min(2, devicePixelRatio));
    const pm = new THREE.PMREMGenerator(this.r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    const key = new THREE.DirectionalLight(0xfff2e6, 2.4); key.position.set(2, 3, 2);
    const rim = new THREE.DirectionalLight(0x9fbbe0, 1.6); rim.position.set(-2, 1, -3);
    this.scene.add(key, rim, this.holder);
    this.cam.position.set(0, 0.08, 1.6);
    this.cam.lookAt(0, 0, 0);
    this.canvas.addEventListener('pointerdown', (e) => { this.dragging = true; this.lastX = e.clientX; this.canvas.setPointerCapture(e.pointerId); });
    this.canvas.addEventListener('pointermove', (e) => { if (!this.dragging) return; const dx = e.clientX - this.lastX; this.lastX = e.clientX; this.yaw += dx * 0.01; this.vel = dx * 0.01; });
    this.canvas.addEventListener('pointerup', () => { this.dragging = false; });
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.canvas);
    const loop = () => {
      if (!this.alive) return;
      this.raf = requestAnimationFrame(loop);
      if (!this.dragging) { this.yaw += 0.004 + this.vel; this.vel *= 0.94; }
      this.holder.rotation.y = this.yaw;
      this.r.render(this.scene, this.cam);
    };
    loop();
  }

  private resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.r.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  async show(id: WeaponId) {
    const src = await loadWeapon(id);
    if (!this.alive) return;
    if (this.model) this.holder.remove(this.model);
    const m = src.clone(true);
    m.getObjectByName('arm_r')?.removeFromParent();
    m.getObjectByName('arm_l')?.removeFromParent();
    // centre & fit the weapon
    const box = new THREE.Box3().setFromObject(m);
    const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    m.position.sub(c);
    const s = 0.95 / Math.max(size.x, size.y, size.z);
    const wrap = new THREE.Group();
    wrap.add(m);
    wrap.scale.setScalar(s);
    wrap.rotation.y = Math.PI / 2;
    this.model = wrap;
    this.holder.add(wrap);
  }

  dispose() {
    this.alive = false;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.r.dispose();
  }
}
