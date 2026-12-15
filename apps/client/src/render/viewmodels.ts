import * as THREE from 'three';
import { settings } from '../engine/settings';
import { applyBlade } from './flux';
import { bladeModel, bladeFinish, WeaponId, WEAPONS, MoveState, PlayerMove, WeaponState, lenXZ, MOVE } from '@vr/shared';
import { loadWeapon } from './models';
import { applyCharacterSkin, applyWeaponFinish } from './finish';
import { wallet, equippedFinish } from '../game/shop';
import { Trail } from './trail';
import { KNIFE_SWINGS, KNIFE_SWING_TIME, swingPose, nextSwing, bell } from './anim';

const KNIFE_INSPECTS = [2.65, 2.4, 1.9, 2.5, 2.55];
const SPIN_AXIS = new THREE.Vector3(0, 0, 1);
const ARM_AXIS = new THREE.Vector3(0, 1, 0);
const armDir = new THREE.Vector3(), armRot = new THREE.Quaternion();
// first person: a band along the outer half of the blade (a wedge down to the hand fills the screen)
const TIP = new THREE.Vector3(-0.027, 0.377, 0), MID = new THREE.Vector3(-0.012, 0.27, 0);
const KV: number[] = [];
const _ta = new THREE.Vector3(), _tb = new THREE.Vector3();

/**
 * First-person weapons built from the Blender GLBs (art/blender/weapons.py).
 *
 * ADS: the model's "sight" and "reticle" nodes define its sight line. At full ADS the root is
 * placed (and pitched) so that line lies exactly on the camera's forward axis, so shots, which
 * always travel along the camera axis, land where the sight points. Reflex/holo/prism optics get
 * a projected reticle; iron sights align rear and front sights; the sniper switches to a scope view.
 *
 * Coordinates: camera at origin looking -Z (separate viewmodel scene, so the weapon never clips).
 */
type Reticle = 'holo' | 'dot' | 'chevron' | 'none' | 'scope';
interface Tune {
  hip: [number, number, number];
  /** Distance from the eye to the optic at full ADS. */
  eye: number;
  reticle: Reticle;
  reticleColor: string;
  kick: number;
  kickRot: number;
  reload: 'mag' | 'shell' | 'revolver' | 'boltmag';
  cycle?: 'pump' | 'bolt' | 'slide' | 'hammer';
}

const TUNE: Record<WeaponId, Tune> = {
  stratus: { hip:[.15,-.155,-.36],eye:.2,reticle:'dot',reticleColor:'#ffb651',kick:.022,kickRot:.036,reload:'mag' },
  relay: { hip:[.11,-.125,-.36],eye:.17,reticle:'dot',reticleColor:'#ff734b',kick:.025,kickRot:.039,reload:'mag',cycle:'slide' },
  helix: { hip: [.155, -.16, -.38], eye: .2, reticle: 'holo', reticleColor: '#44ffeb', kick: .03, kickRot: .04, reload: 'mag' },
  quasar: { hip: [.124, -.13, -.38], eye: .3, reticle: 'none', reticleColor: '#ffa653', kick: .065, kickRot: .15, reload: 'mag', cycle:'slide' },
  knife: { hip: [.22, -.125, -.46], eye: .2, reticle: 'none', reticleColor: '#ffffff', kick: 0, kickRot: 0, reload: 'mag' },
  kestrel: { hip: [0.15, -0.16, -0.36], eye: 0.2, reticle: 'holo', reticleColor: '#ff5a3c', kick: 0.03, kickRot: 0.05, reload: 'mag' },
  halberd: { hip: [0.15, -0.155, -0.34], eye: 0.13, reticle: 'chevron', reticleColor: '#ffb347', kick: 0.028, kickRot: 0.045, reload: 'mag' },
  wisp: { hip: [0.15, -0.155, -0.36], eye: 0.2, reticle: 'dot', reticleColor: '#ff5a3c', kick: 0.02, kickRot: 0.032, reload: 'mag' },
  breaker: { hip: [0.15, -0.16, -0.34], eye: 0.16, reticle: 'none', reticleColor: '#ffffff', kick: 0.085, kickRot: 0.16, reload: 'shell', cycle: 'pump' },
  longbow: { hip: [0.15, -0.16, -0.32], eye: 0.09, reticle: 'scope', reticleColor: '#111111', kick: 0.1, kickRot: 0.15, reload: 'boltmag', cycle: 'bolt' },
  p9: { hip: [0.1, -0.12, -0.36], eye: 0.3, reticle: 'none', reticleColor: '#ffffff', kick: 0.035, kickRot: 0.12, reload: 'mag', cycle: 'slide' },
  rook: { hip: [0.1, -0.12, -0.36], eye: 0.3, reticle: 'none', reticleColor: '#ffffff', kick: 0.055, kickRot: 0.22, reload: 'revolver', cycle: 'hammer' },
  vandal: { hip: [0.15, -0.17, -0.36], eye: 0.19, reticle: 'holo', reticleColor: '#ff5a3c', kick: 0.024, kickRot: 0.04, reload: 'mag' },
  talon: { hip: [0.15, -0.16, -0.34], eye: 0.11, reticle: 'chevron', reticleColor: '#ff5a3c', kick: 0.06, kickRot: 0.085, reload: 'mag' },
  hornet: { hip: [0.1, -0.125, -0.36], eye: 0.17, reticle: 'dot', reticleColor: '#ff5a3c', kick: 0.022, kickRot: 0.06, reload: 'mag', cycle: 'slide' },
};

interface Rig {
  id: WeaponId;
  root: THREE.Group;
  model: THREE.Group;
  parts: Record<string, THREE.Object3D | undefined>;
  base: Map<THREE.Object3D, { p: THREE.Vector3; r: THREE.Euler }>;
  sight: THREE.Vector3;
  aimPitch: number;
  muzzle: THREE.Object3D;
}

class Spring { v = 0; x = 0; constructor(public k = 160, public d = 18) {} step(target: number, dt: number) { const a = (target - this.x) * this.k - this.v * this.d; this.v += a * dt; this.x += this.v * dt; return this.x; } }
const ease = (t: number) => t * t * (3 - 2 * t);
const seg = (t: number, a: number, b: number) => Math.max(0, Math.min(1, (t - a) / (b - a)));

/**
 * Parts that sit on an optic's sight line and cover the reticle once aimed. Model space, metres:
 * every vertex in the z range above y0 is squashed toward y0 by k. The Vandal's carry handle ran
 * through the middle of its holo window, so it is lowered beneath the window in first person.
 */
const SIGHT_CLEAR: Partial<Record<WeaponId, { z: [number, number]; y0: number; k: number }>> = {
  vandal: { z: [-0.43, -0.235], y0: 0.095, k: 0.25 },
};

function clearSightLine(model: THREE.Object3D, id: WeaponId) {
  const fix = SIGHT_CLEAR[id];
  if (!fix) return;
  model.updateMatrixWorld(true);
  const toModel = new THREE.Matrix4(), back = new THREE.Matrix4(), v = new THREE.Vector3();
  const inv = model.matrixWorld.clone().invert();
  model.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh) return;
    const mesh = o as THREE.Mesh;
    toModel.multiplyMatrices(inv, mesh.matrixWorld);
    back.copy(toModel).invert();
    const geo = mesh.geometry.clone();
    const pos = geo.attributes.position;
    let moved = false;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(toModel);
      if (v.z < fix.z[0] || v.z > fix.z[1] || v.y <= fix.y0) continue;
      v.y = fix.y0 + (v.y - fix.y0) * fix.k;
      v.applyMatrix4(back);
      pos.setXYZ(i, v.x, v.y, v.z);
      moved = true;
    }
    if (!moved) { geo.dispose(); return; }
    // a vertical squash keeps flat faces facing the same way: the authored normals stay valid
    geo.computeBoundingBox(); geo.computeBoundingSphere();
    mesh.geometry = geo;
  });
}

function reticleTexture(kind: Reticle, color: string): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  x.strokeStyle = color; x.fillStyle = color; x.shadowColor = color; x.shadowBlur = 6;
  if (kind === 'holo') {
    x.lineWidth = 4; x.beginPath(); x.arc(64, 64, 40, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.arc(64, 64, 5, 0, Math.PI * 2); x.fill();
  } else if (kind === 'dot') {
    x.beginPath(); x.arc(64, 64, 7, 0, Math.PI * 2); x.fill();
  } else if (kind === 'chevron') {
    x.lineWidth = 5; x.beginPath(); x.moveTo(40, 82); x.lineTo(64, 58); x.lineTo(88, 82); x.stroke();
    x.lineWidth = 3; x.beginPath(); x.moveTo(64, 92); x.lineTo(64, 120); x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class ViewModel {
  readonly root = new THREE.Group();
  private rigs = new Map<WeaponId, Rig>();
  private disposed = false;
  private loading = new Set<WeaponId>();
  private current: WeaponId | null = null;
  private flash: THREE.Mesh;
  private flashT = 0;
  private reticle: THREE.Mesh;
  private reticleMats = new Map<string, THREE.MeshBasicMaterial>();
  /** Set when a new weapon model (and its materials) arrived: the renderer pre-compiles its shaders so the first shot/ADS doesn't hitch. */
  needsWarm = false;
  private mpos = new THREE.Vector3();
  private bobPhase = 0;
  private swayX = new Spring(90, 14); private swayY = new Spring(90, 14);
  private kickZ = new Spring(220, 20); private kickR = new Spring(200, 18);
  private landY = new Spring(120, 12);
  private tilt = new Spring(60, 12);
  private sprint = new Spring(70, 14);
  private airLag = 0;
  private pull = 0;
  private lastYaw = 0; private lastPitch = 0;
  private cycleT = 0; private cycleDur = 0;
  private triggerT = 0;
  private drumAngle = 0;
  private drumNow = 0;
  private inspectT = -1;
  private knifeInspectV = -1;
  private drawTime = 0;
  private knifeSkin = '';
  private bladeId = '';
  /** Current knife swing (time into it, -1 = none) and which one. */
  private knifeT = -1;
  private knifeV = -1;
  private trail = new Trail(48, 0.15, '#c24812');
  private time = 0;
  private tmp = new THREE.Vector3();
  muzzleWorld = new THREE.Vector3();
  hiddenForScope = false;
  /** Touch screens: push the weapon further out/down so it doesn't sit under the action buttons. */
  compact = false;
  /** Fully aimed down a magnified optic (HUD shows the scope / prism overlay). */
  scoped = false;
  scopeKind: 'scope' | 'prism' = 'scope';

  constructor(private camera: THREE.PerspectiveCamera) {
    const fc = document.createElement('canvas'); fc.width = fc.height = 64;
    const c = fc.getContext('2d')!;
    const g = c.createRadialGradient(32, 32, 1, 32, 32, 31);
    g.addColorStop(0, 'rgba(255,248,225,1)'); g.addColorStop(0.25, 'rgba(255,196,120,0.85)'); g.addColorStop(1, 'rgba(255,120,40,0)');
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    const fm = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(fc), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), fm);
    this.flash.visible = false;
    this.flash.renderOrder = 8;
    this.root.add(this.flash);
    this.reticle = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.reticle.renderOrder = 20;
    this.reticle.visible = false;
  }

  /** The reticle lives in camera space (not on the weapon) because a reflex dot sits at optical infinity. */
  attachTo(scene: THREE.Scene) { scene.add(this.root); scene.add(this.reticle); scene.add(this.trail.mesh); }
  detach(scene: THREE.Scene) {
    this.disposed = true;
    scene.remove(this.root, this.reticle, this.trail.mesh);
    this.trail.dispose();
    this.flash.geometry.dispose();
    this.reticle.geometry.dispose();
    const flash = this.flash.material as THREE.MeshBasicMaterial;
    flash.map?.dispose();
    flash.dispose();
    for (const m of this.reticleMats.values()) { m.map?.dispose(); m.dispose(); }
  }

  private ensure(id: WeaponId): Rig | null {
    const rig = this.rigs.get(id);
    if (rig) return rig;
    if (!this.loading.has(id)) {
      this.loading.add(id);
      loadWeapon(id).then((src) => {
        if (this.disposed) return;
        const model = src.clone(true);
        clearSightLine(model, id);
        applyWeaponFinish(model, id, equippedFinish(id));
        for (const bracer of model.getObjectsByProperty('name', 'bracer')) applyCharacterSkin(bracer, wallet.skin);
        const parts: Record<string, THREE.Object3D | undefined> = {};
        for (const n of ['body', 'reactor', 'mag', 'trigger', 'bolt', 'slide', 'pump', 'drum', 'hammer', 'arm_r', 'arm_l', 'bracer', 'glove', 'digit0', 'digit1', 'digit2', 'digit3', 'sight', 'reticle', 'muzzle']) parts[n] = model.getObjectByName(n) ?? undefined;
        const base = new Map<THREE.Object3D, { p: THREE.Vector3; r: THREE.Euler }>();
        for (const o of Object.values(parts)) if (o) base.set(o, { p: o.position.clone(), r: o.rotation.clone() });
        const sight = parts.sight?.position.clone() ?? new THREE.Vector3(0, 0.08, 0);
        const ret = parts.reticle?.position.clone() ?? sight.clone().add(new THREE.Vector3(0, 0, -1));
        // pitch that puts the rear-sight -> front-sight line on the camera axis (iron sights)
        const dz = sight.z - ret.z, dy = ret.y - sight.y;
        const aimPitch = Math.abs(dz) > 0.05 ? -Math.atan2(dy, dz) : 0;
        const holder = new THREE.Group();
        holder.add(model);
        holder.visible = false;
        this.root.add(holder);
        model.traverse((o) => { o.frustumCulled = false; });
        this.rigs.set(id, { id, root: holder, model, parts, base, sight, aimPitch, muzzle: parts.muzzle ?? model });
        const T = TUNE[id];
        if (T.reticle !== 'none' && T.reticle !== 'scope') this.reticle.material = this.reticleMat(T.reticle, T.reticleColor);
        this.needsWarm = true;
      }).catch((e) => console.warn('weapon load failed', id, e));
    }
    return null;
  }

  private reticleMat(kind: Reticle, color: string) {
    const key = kind + color;
    let m = this.reticleMats.get(key);
    if (!m) { m = new THREE.MeshBasicMaterial({ map: reticleTexture(kind, color), transparent: true, depthTest: false, depthWrite: false, toneMapped: false }); this.reticleMats.set(key, m); }
    return m;
  }

  preload(ids: WeaponId[]) { for (const id of ids) this.ensure(id); }

  setWeapon(id: WeaponId) {
    if (this.current === id) return;
    this.current = id;
    this.inspectT = -1;
    this.drawTime = 0;
    this.trail.clear();
  }

  /** `seed` (knife only) picks the swing, so other players see the same one on our avatar. */
  onFire(id: WeaponId, seed = 0) {
    if (id === 'knife') { this.inspectT = -1; this.knifeV = nextSwing(seed, this.knifeV); this.knifeT = 0; this.trail.clear(); return; }
    const t = TUNE[id];
    this.kickZ.v += t.kick * 40;
    this.kickR.v += t.kickRot * 40;
    this.flashT = 0.04;
    this.flash.rotation.z = Math.random() * Math.PI;
    const sc = 0.7 + Math.random() * 0.5;
    this.flash.scale.set(sc, sc, sc);
    this.triggerT = 0.08;
    this.inspectT = -1;
    const d = WEAPONS[id];
    if (t.cycle === 'pump' || t.cycle === 'bolt') { this.cycleDur = d.interval * 0.8; this.cycleT = this.cycleDur; }
    else if (t.cycle === 'slide') { this.cycleDur = 0.07; this.cycleT = 0.07; }
    else if (t.cycle === 'hammer') { this.cycleDur = 0.12; this.cycleT = 0.12; this.drumAngle += Math.PI / 3; }
  }

  onLand(speed: number) { this.landY.v -= Math.min(speed, 14) * 0.05; }

  inspect() {
    if (this.inspectT >= 0) return;
    this.inspectT = 0;
    if (this.current === 'knife') this.knifeInspectV = (this.knifeInspectV + 1) % KNIFE_INSPECTS.length;
  }
  get inspecting() { return this.inspectT >= 0; }

  /** One knife swing; fast swings are sub-sampled so the light trail stays a smooth arc. */
  private knifeSwing(rig: Rig, blade: THREE.Object3D | undefined, base: THREE.Vector3, rx: number, ry: number, rz: number, dt: number, amt: number) {
    const swing = KNIFE_SWINGS[this.knifeV];
    const k0 = this.knifeT / KNIFE_SWING_TIME;
    this.knifeT += dt;
    const k1 = Math.min(1, this.knifeT / KNIFE_SWING_TIME);
    const pose = (k: number) => {
      swingPose(k, swing.keys, KV);
      rig.root.position.set(base.x + KV[0] * amt, base.y + KV[1] * amt, base.z + KV[2] * amt);
      rig.root.rotation.set(rx + KV[3] * amt, ry + KV[4] * amt, rz + KV[5] * amt, 'YXZ');
    };
    const [h0, h1] = swing.hit;
    if (blade && k1 > h0 && k0 < h1) {
      const N = Math.max(1, Math.ceil(dt * 180));
      for (let i = 1; i <= N; i++) {
        const k = k0 + ((k1 - k0) * i) / N;
        if (k < h0 || k > h1) continue;
        pose(k);
        rig.root.updateMatrixWorld(true);
        this.trail.push(blade.localToWorld(_ta.copy(TIP)), blade.localToWorld(_tb.copy(MID)), (1 - i / N) * dt);
      }
    }
    pose(k1);
    // Keep the forearm aimed toward the elbow as the wrist turns across the view.
    const wrist = rig.parts.bracer;
    if (wrist) {
      armRot.copy(rig.root.quaternion).invert();
      armDir.set(.41, -.36, 0).sub(rig.root.position).applyQuaternion(armRot).sub(wrist.position);
      const blend = ease(seg(k1, 0, .22)) * (1 - ease(seg(k1, .59, 1)));
      wrist.quaternion.slerp(armRot.setFromUnitVectors(ARM_AXIS, armDir.normalize()), blend);
    }
    if (k1 >= 1) this.knifeT = -1;
  }

  private knifeInspect(rig: Rig, blade: THREE.Object3D, it: number) {
    const R = rig.root;
    const duration = KNIFE_INSPECTS[this.knifeInspectV];
    const show = ease(seg(it, 0, .34)) * (1 - ease(seg(it, duration - .4, duration)));
    const glove = rig.parts.glove;
    R.position.x -= .12 * show;
    R.position.y += .025 * show;
    R.rotation.z -= .2 * show;
    let open = 0;
    switch (this.knifeInspectV) {
      case 0: {
        // Double spin into a low catch, then a smaller reverse toss.
        const first = seg(it, .32, 1.34), second = seg(it, 1.55, 2.26);
        const high = 4*first*(1-first), low = 4*second*(1-second);
        const catchDip = bell(it, 1.32, 1.57) + .65*bell(it, 2.24, 2.51);
        open = high + low;
        R.position.y += .035*bell(it,.19,.44) - .047*catchDip;
        R.position.x -= .055*high;
        R.rotation.x -= .26*catchDip;
        R.rotation.z += .27*low - .21*high;
        blade.position.set(-.12*high + .06*low, .195*high + .115*low, -.32*high - .23*low);
        blade.rotateOnWorldAxis(SPIN_AXIS, 2*Math.PI*(2*first - second));
        blade.rotateY(.65*Math.sin(2*Math.PI*first) - .42*low);
        if (glove) glove.rotation.z -= .62*open;
        break;
      }
      case 1: {
        // Turn the broad face toward the camera, with a second rolling highlight.
        const turn = ease(seg(it, .48, 1.24)), roll = ease(seg(it, 1.32, 1.92));
        R.position.z += .035 * show;
        R.rotation.y += show * (.08 + .32 * Math.sin(it * 3.2));
        R.rotation.x += .2 * show;
        blade.rotateY(2 * Math.PI * (turn + roll));
        break;
      }
      case 2: {
        // Arc across the screen, with a short dip on the catch.
        const k = seg(it, .32, 1.1), arc = 4*k*(1-k);
        const catchDip = bell(it, 1.08, 1.37);
        R.position.y += .022*bell(it,.24,.46) - .032*bell(it,.05,.3) - .042*catchDip;
        R.rotation.x -= .19*catchDip;
        blade.position.set(-.185*arc, .175*arc, -.29*arc);
        open = arc;
        blade.rotateOnWorldAxis(SPIN_AXIS, 2*Math.PI*k);
        if (glove) glove.rotation.z -= .53*arc;
        break;
      }
      case 3: {
        // Read both faces up close with a slight wrist recoil after the flip.
        const turn = ease(seg(it, .83, 1.34));
        R.position.x -= .076*show;
        R.position.z += .085*show;
        R.rotation.x += .08*show;
        R.rotation.z += show*(.63 - .33*turn);
        blade.rotateY(Math.PI*(turn + ease(seg(it, 1.94, 2.45))));
        R.rotation.y += show*(.26 - .55*turn + .12*bell(it,1.31,1.65));
        break;
      }
      case 4: {
        // A floating figure-eight with two counter-rotating turns.
        const k = seg(it, .3, 2.1), lift = Math.sin(k*Math.PI);
        const a = 2*Math.PI*k;
        R.position.x -= .05*lift;
        R.rotation.y -= .27*Math.sin(a);
        blade.position.set((.12*Math.sin(a)-.11)*lift, .15*lift + .05*Math.sin(2*a), -.32*lift);
        open = lift;
        blade.rotateOnWorldAxis(SPIN_AXIS, 2*Math.PI*(ease(seg(k,0,.5))-ease(seg(k,.5,1))));
        if (glove) glove.rotation.z -= .45*lift;
        break;
      }
    }
    if (open > 0) {
      for (let i=0; i<4; i++) {
        const finger = rig.parts['digit'+i]!;
        finger.rotation.y += open*(1.1-.12*i);
        finger.rotation.z += open*(i-1.5)*.11;
      }
      if (blade.position.z < -.05) {
        R.updateMatrixWorld(true);
        this.trail.push(blade.localToWorld(_ta.copy(TIP)), blade.localToWorld(_tb.copy(MID)));
      }
    }
  }

  private reset(r: Rig) { for (const [o, b] of r.base) { o.position.copy(b.p); o.rotation.copy(b.r); o.visible = true; } }

  update(dt: number, mv: PlayerMove, ws: WeaponState, viewYaw: number, viewPitch: number, wallSide: number) {
    this.time += dt;
    const id = ws.slots[ws.active];
    this.setWeapon(id);
    const rig = this.ensure(id);
    const T = TUNE[id];
    const def = WEAPONS[id];
    const ads = ease(ws.ads);
    // ---- motion springs
    let dyaw = viewYaw - this.lastYaw; const dp = viewPitch - this.lastPitch;
    this.lastYaw = viewYaw; this.lastPitch = viewPitch;
    if (Math.abs(dyaw) > 1) dyaw = 0;
    const swayAmt = 1 - ads * 0.92;
    this.swayX.v += Math.max(-0.4, Math.min(0.4, dyaw)) * 2.0 * swayAmt;
    this.swayY.v -= Math.max(-0.4, Math.min(0.4, dp)) * 2.0 * swayAmt;
    this.swayX.step(0, dt); this.swayY.step(0, dt);
    const hs = lenXZ(mv.vel);
    const grounded = mv.state === MoveState.Ground;
    if (grounded && hs > 0.5) this.bobPhase += dt * (hs * 1.35 + 2);
    const bobK = grounded ? Math.min(1, hs / MOVE.sprintSpeed) * (1 - ads * 0.92) : 0;
    const bobX = Math.sin(this.bobPhase) * 0.01 * bobK;
    const bobY = -Math.abs(Math.cos(this.bobPhase)) * 0.009 * bobK;
    const breathe = Math.sin(this.time * 1.6) * 0.0012 * (1 - ads);
    const reloading = ws.reload > 0;
    const sprinting = mv.sprinting && grounded && hs > MOVE.walkSpeed + 0.5 && ws.sinceShot > 0.25 && ads < 0.1 && !reloading;
    const sp = this.sprint.step(sprinting && !this.inspecting ? 1 : 0, dt);
    const tiltTarget = mv.state === MoveState.Slide ? 0.3 : mv.state === MoveState.WallRun ? -wallSide * 0.22 : 0;
    const tl = this.tilt.step(tiltTarget * (1 - ads * 0.8), dt);
    // Let the forearms lag behind takeoff and settle as the runner clears a ledge.
    const rise = mv.state === MoveState.Air ? THREE.MathUtils.clamp(mv.vel.y / MOVE.jumpSpeed, -.6, 1) : 0;
    const mantle = mv.state === MoveState.Mantle ? bell(mv.mantleT, 0, mv.mantleDur) : 0;
    this.airLag += (rise - this.airLag) * (1 - Math.exp(-16 * dt));
    this.pull += (mantle - this.pull) * (1 - Math.exp(-24 * dt));
    const kz = this.kickZ.step(0, dt), kr = this.kickR.step(0, dt);
    const ly = this.landY.step(0, dt);
    const sw = def.switchTime > 0 ? ease(Math.min(1, ws.switchT / def.switchTime)) : 0;
    // inspect (cancelled by any action)
    if (this.inspectT >= 0) {
      if (ws.ads > 0.05 || reloading || ws.sinceShot < 0.1 || (sprinting && id !== 'knife') || ws.switchT > 0 || this.knifeT >= 0) this.inspectT = -1;
      else { this.inspectT += dt; if (this.inspectT > (id === 'knife' ? KNIFE_INSPECTS[this.knifeInspectV] ?? 2.4 : 4.1)) this.inspectT = -1; }
    }
    const it = this.inspectT;
    // reload progress
    let rt = 0;
    if (reloading) {
      const total = def.perShell ? def.perShell : ws.mags[ws.active] === 0 ? def.reloadEmpty : def.reload;
      rt = Math.max(0, Math.min(1, 1 - ws.reload / total));
    }
    const relTilt = reloading ? Math.sin(Math.min(1, rt * 1.15) * Math.PI) : 0;

    this.trail.advance(dt);
    if (!rig) { this.trail.clear(); for (const r of this.rigs.values()) r.root.visible = false; return; }
    for (const r of this.rigs.values()) r.root.visible = r === rig;
    this.reset(rig);
    const P = rig.parts;

    // ---- root pose (hip <-> ADS), ADS puts the sight line on the camera axis
    const hip = this.tmp.set(...T.hip);
    // Leave room above the belt for the support glove. ADS still uses the sight anchor.
    if (this.current !== 'knife') {
      hip.x += .018;
      hip.z -= .058;
      hip.y += .016;
    } else if (bladeModel(wallet.blade).tip[0] < -.1) {
      // The hooked tips extend inward. Keep them clear of the crosshair.
      hip.x += .048;
      hip.y -= .044;
      hip.z -= .085;
    }
    if (this.compact) { hip.x += 0.03; hip.y -= 0.03; hip.z -= 0.08; }
    const sightRot = rig.sight.clone().applyEuler(new THREE.Euler(rig.aimPitch, 0, 0, 'YXZ'));
    const aimPos = new THREE.Vector3(0, 0, -T.eye).sub(sightRot);
    const pos = hip.clone().lerp(aimPos, ads);
    const free = 1 - ads;
    const motion = settings.reduceMotion || it >= 0 || this.knifeT >= 0 ? 0 : free * (1 - sw);
    const dip = (.026 * this.airLag + .095 * this.pull) * motion;
    pos.y -= dip;
    pos.x += .038 * this.pull * motion;
    pos.x += (this.swayX.x * 0.5 + bobX) + (sp * -0.05) * free;
    pos.y += (this.swayY.x * 0.5 + bobY + breathe + ly) + (sp * -0.045 - relTilt * 0.03) * free - sw * 0.28;
    pos.z += kz * (1 - ads * 0.5);
    rig.root.position.copy(pos);
    const rx = rig.aimPitch * ads + kr * (1 - ads * 0.55) + (sp * -0.22 - relTilt * 0.25) * free + sw * -0.7 - dip * 2;
    const ry = this.swayX.x * 1.2 * free + (sp * 0.62 + relTilt * 0.22 + 0.04) * free;
    const rz = tl + (sp * 0.22 + relTilt * 0.55) * free + .23 * this.pull * motion;
    rig.root.rotation.set(rx, ry, rz, 'YXZ');

    // Lift into profile, roll through a top view and linger on the reverse face.
    // The longer models need more distance to keep the back of the model in frame.
    if (it >= 0 && id !== 'knife') {
      const lift = ease(seg(it, 0, .56)) * (1 - ease(seg(it, 3.48, 4.1)));
      const turn = settings.reduceMotion ? 0 : ease(seg(it, 1.53, 2.32));
      const side = 1 - 2*turn;
      const dip = Math.sin(Math.PI*turn);
      const short = def.slot === 'secondary';
      const drift = settings.reduceMotion ? 0 : Math.sin(it*4.4);
      const target = this.tmp.set(
        (short ? .066 : .143)*side + .025*dip,
        (short ? -.045 : -.074) + .014*drift - .018*dip,
        (short ? -.32 : id === 'longbow' ? -.76 : -.61) + .024*drift - .05*dip);
      rig.root.position.lerp(target, lift);
      rig.root.rotation.y += lift*(side*(1.22 + .085*drift) - .04);
      rig.root.rotation.x += lift*(.2 + .085*drift + dip*.24);
      rig.root.rotation.z += lift*(side*(.35 + .26*drift) + .84*dip);
    }
    if (P.reactor) {
      const charge = it < 0 ? 0 : ease(seg(it, .48, 1.45)) + ease(seg(it, 2.28, 3.32));
      P.reactor.rotation.z = settings.reduceMotion ? 0 : this.time*2.35 + charge*Math.PI*2;
      P.reactor.scale.setScalar(settings.reduceMotion ? 1 : 1 + .11*Math.sin(charge*Math.PI*2));
    }

    if (id === 'knife') {
      this.flashT = 0;
      const finish = equippedFinish('knife');
      if (this.knifeSkin !== finish || this.bladeId !== wallet.blade) {
        this.bladeId = wallet.blade;
        applyBlade(rig.model, this.bladeId);
        const [tx, ty] = bladeModel(this.bladeId).tip;
        TIP.set(tx, ty, 0);
        MID.x = TIP.x * .4;
        this.knifeSkin = finish;
        applyWeaponFinish(rig.model, id, finish);
        this.trail.color.set(bladeFinish(this.bladeId,finish).colors[2]).multiplyScalar(.64);
      }
      if (this.knifeT >= 0 || it >= 0) this.drawTime = .5;
      if (this.drawTime < .5 && P.body) {
        this.drawTime += dt;
        const k = ease(seg(this.drawTime, .04, .36)), flip = Math.sin(k*Math.PI);
        const settle = bell(this.drawTime, .31, .49);
        rig.root.position.x -= .068*flip;
        rig.root.position.y += .075*flip - .018*settle;
        rig.root.rotation.z -= .4*flip - .14*settle;
        P.body.position.z -= .08*flip;
        P.body.rotateOnWorldAxis(SPIN_AXIS, -2*Math.PI*k);
      }
      if (it >= 0 && P.body) this.knifeInspect(rig, P.body, it);
      if (this.knifeT >= 0) this.knifeSwing(rig, P.body, pos, rx, ry, rz, dt, 1 - sw);
      // Build the ribbon after this frame's samples so it meets the moving tip.
      this.trail.update(0);
    } else this.knifeT = -1;

    // ---- trigger, slide, bolt, pump, hammer, drum
    this.triggerT = Math.max(0, this.triggerT - dt);
    if (P.trigger && this.triggerT > 0) P.trigger.rotation.x += 0.35;
    this.cycleT = Math.max(0, this.cycleT - dt);
    const ck = this.cycleDur > 0 ? 1 - this.cycleT / this.cycleDur : 1;
    if (this.cycleT > 0) {
      if (T.cycle === 'slide' && P.slide) P.slide.position.z += Math.sin(ck * Math.PI) * 0.028;
      if (T.cycle === 'pump' && P.pump) {
        const k = ck < 0.2 ? 0 : Math.sin(seg(ck, 0.2, 1) * Math.PI);
        P.pump.position.z += k * 0.075;
        if (P.arm_l) P.arm_l.position.z += k * 0.075;
      }
      if (T.cycle === 'bolt' && P.bolt) {
        const up = ease(seg(ck, 0.1, 0.25)) * (1 - ease(seg(ck, 0.75, 0.9)));
        const back = Math.sin(seg(ck, 0.25, 0.75) * Math.PI);
        P.bolt.rotation.z += up * 1.1;
        P.bolt.position.z += back * 0.07;
      }
      if (T.cycle === 'hammer' && P.hammer) P.hammer.rotation.x += (1 - ck) * -0.7;
    }
    if (P.drum) { this.drumNow += (this.drumAngle - this.drumNow) * Math.min(1, dt * 25); P.drum.rotation.z += this.drumNow; }

    // ---- reloads
    if (reloading) {
      if (T.reload === 'mag' || T.reload === 'boltmag') {
        // 0.12-0.3 mag out, 0.3-0.55 hand away & back with a new mag, 0.55-0.74 insert, then charge
        const out = ease(seg(rt, 0.12, 0.3));
        const back = ease(seg(rt, 0.55, 0.74));
        const gone = rt > 0.3 && rt < 0.55;
        if (P.mag) {
          const drop = out * (1 - back);
          P.mag.position.y -= drop * 0.16;
          P.mag.position.z += drop * 0.02;
          P.mag.rotation.x += drop * 0.4;
          P.mag.visible = !gone;
        }
        if (P.arm_l && P.mag) {
          const toMag = ease(seg(rt, 0.05, 0.2)) * (1 - ease(seg(rt, 0.78, 0.95)));
          const away = Math.sin(seg(rt, 0.3, 0.55) * Math.PI);
          const magPos = rig.base.get(P.mag)!.p;
          const armBase = rig.base.get(P.arm_l)!.p;
          P.arm_l.position.z += (magPos.z - armBase.z + 0.04) * toMag;
          P.arm_l.position.y += -0.06 * toMag - away * 0.16;
        }
        if (T.reload === 'boltmag' && P.bolt) {
          const k = seg(rt, 0.78, 0.95);
          P.bolt.rotation.z += Math.sin(k * Math.PI) * 1.1;
          P.bolt.position.z += Math.sin(seg(k, 0.25, 0.75) * Math.PI) * 0.07;
        }
        if (T.cycle === 'slide' && P.slide && ws.mags[ws.active] === 0) P.slide.position.z += 0.028 * (1 - ease(seg(rt, 0.8, 0.88)));
      } else if (T.reload === 'shell') {
        const k = Math.sin(rt * Math.PI);
        if (P.arm_l) { P.arm_l.position.y -= k * 0.06; P.arm_l.position.z += k * 0.15; P.arm_l.rotation.z += k * 0.3; }
      } else if (T.reload === 'revolver' && P.drum) {
        const open = ease(seg(rt, 0.08, 0.22)) * (1 - ease(seg(rt, 0.82, 0.95)));
        P.drum.position.x -= open * 0.035;
        P.drum.rotation.y -= open * 0.25;
        if (P.arm_l) P.arm_l.position.y -= Math.sin(seg(rt, 0.25, 0.8) * Math.PI) * 0.1;
      }
    }

    // ---- muzzle flash & world-space muzzle (tracers)
    this.flashT -= dt;
    rig.root.updateMatrixWorld(true);
    const mpos = this.mpos;
    rig.muzzle.getWorldPosition(mpos);
    // ---- optics
    // magnified optics (sniper scope, 2-3x prisms) switch to a sight-picture overlay once fully aimed:
    // a real tube can't show magnification, so the gun hides and the HUD draws the optic
    const scope = T.reticle === 'scope' || T.reticle === 'chevron';
    this.scopeKind = T.reticle === 'scope' ? 'scope' : 'prism';
    this.scoped = scope && ws.ads > 0.86;
    this.hiddenForScope = this.scoped;
    rig.root.visible = !this.hiddenForScope;
    this.flash.visible = this.flashT > 0 && !this.hiddenForScope;
    if (this.flash.visible) { this.root.worldToLocal(this.flash.position.copy(mpos)); this.flash.quaternion.identity(); }
    this.muzzleWorld.copy(mpos).applyMatrix4(this.camera.matrixWorld);
    const showReticle = !scope && T.reticle !== 'none' && ws.ads > 0.82 && !reloading;
    this.reticle.visible = showReticle;
    if (showReticle) {
      const m = this.reticleMat(T.reticle, T.reticleColor);
      this.reticle.material = m;
      const d = T.eye + 0.02;
      this.reticle.position.set(0, 0, -d);
      const size = (T.reticle === 'holo' ? 0.011 : T.reticle === 'chevron' ? 0.009 : 0.0065) * (d / 0.2);
      this.reticle.scale.set(size, size, 1);
      m.opacity = Math.min(1, (ws.ads - 0.82) / 0.12);
    }
  }
}

export const VM_TUNE = TUNE;
