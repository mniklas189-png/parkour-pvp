import * as THREE from 'three';
import { WeaponId, WEAPONS, MoveState, PlayerMove, WeaponState, lenXZ, MOVE } from '@vr/shared';

/**
 * Procedural first-person weapons. Each weapon is assembled from simple primitives
 * (original designs) and animated procedurally: sway, bob, sprint pose, slide tilt,
 * recoil spring, multi-stage reloads, equip and ADS alignment.
 *
 * Coordinates: X right, Y up, -Z forward (barrel points to -Z). Units are meters.
 */
type Part = { k: 'box' | 'cyl'; s: [number, number, number]; p: [number, number, number]; r?: [number, number, number]; c: string; tag?: 'mag' | 'pump' | 'bolt' | 'slide' | 'glow' | 'drum' | 'lens' };

interface Recipe {
  parts: Part[];
  muzzle: [number, number, number];
  /** Height of the sight line above the weapon origin. */
  sightY: number;
  /** Z of the sight (for ADS distance). */
  sightZ: number;
  leftHand: [number, number, number];
  kick: number;
  kickRot: number;
  scope?: boolean;
}

const BODY = '#4a515b', DARK = '#2a2e34', MID = '#6b737d', ACC = '#c6ff2e', TAN = '#8a7a62', STEEL = '#8c939a';

export const RECIPES: Record<WeaponId, Recipe> = {
  kestrel: {
    parts: [
      { k: 'box', s: [0.06, 0.085, 0.34], p: [0, 0, -0.05], c: BODY },
      { k: 'box', s: [0.055, 0.03, 0.3], p: [0, 0.055, -0.06], c: DARK },
      { k: 'box', s: [0.058, 0.065, 0.24], p: [0, -0.005, -0.33], c: MID },
      { k: 'box', s: [0.062, 0.01, 0.2], p: [0, 0.03, -0.33], c: ACC, tag: 'glow' },
      { k: 'cyl', s: [0.012, 0.012, 0.18], p: [0, 0.005, -0.52], r: [Math.PI / 2, 0, 0], c: DARK },
      { k: 'cyl', s: [0.02, 0.02, 0.05], p: [0, 0.005, -0.61], r: [Math.PI / 2, 0, 0], c: BODY },
      { k: 'box', s: [0.045, 0.11, 0.07], p: [0, -0.08, 0.03], r: [0.35, 0, 0], c: DARK },
      { k: 'box', s: [0.04, 0.14, 0.06], p: [0, -0.1, -0.12], r: [-0.25, 0, 0], c: BODY, tag: 'mag' },
      { k: 'box', s: [0.05, 0.07, 0.18], p: [0, -0.01, 0.2], c: DARK },
      { k: 'box', s: [0.05, 0.03, 0.08], p: [0, 0.04, 0.27], c: MID },
      { k: 'box', s: [0.045, 0.045, 0.07], p: [0, 0.095, -0.06], c: DARK },
      { k: 'box', s: [0.03, 0.03, 0.005], p: [0, 0.1, -0.024], c: ACC, tag: 'lens' },
    ],
    muzzle: [0, 0.005, -0.65], sightY: 0.1, sightZ: -0.05, leftHand: [0, -0.04, -0.32], kick: 0.035, kickRot: 0.06,
  },
  halberd: {
    parts: [
      { k: 'box', s: [0.065, 0.09, 0.5], p: [0, 0, -0.08], c: '#3a3f37' },
      { k: 'box', s: [0.07, 0.03, 0.44], p: [0, 0.058, -0.1], c: DARK },
      { k: 'cyl', s: [0.022, 0.022, 0.2], p: [0, 0.1, -0.08], r: [Math.PI / 2, 0, 0], c: DARK },
      { k: 'cyl', s: [0.028, 0.028, 0.03], p: [0, 0.1, -0.19], r: [Math.PI / 2, 0, 0], c: BODY },
      { k: 'cyl', s: [0.026, 0.026, 0.02], p: [0, 0.1, 0.03], r: [Math.PI / 2, 0, 0], c: ACC, tag: 'lens' },
      { k: 'cyl', s: [0.013, 0.013, 0.25], p: [0, 0.005, -0.45], r: [Math.PI / 2, 0, 0], c: DARK },
      { k: 'box', s: [0.045, 0.1, 0.06], p: [0, -0.085, -0.12], r: [0.3, 0, 0], c: DARK },
      { k: 'box', s: [0.045, 0.12, 0.07], p: [0, -0.09, 0.08], r: [-0.12, 0, 0], c: '#3a3f37', tag: 'mag' },
      { k: 'box', s: [0.06, 0.08, 0.12], p: [0, -0.005, 0.22], c: DARK },
      { k: 'box', s: [0.072, 0.008, 0.08], p: [0, 0.03, -0.28], c: ACC, tag: 'glow' },
    ],
    muzzle: [0, 0.005, -0.58], sightY: 0.1, sightZ: 0.02, leftHand: [0, -0.04, -0.3], kick: 0.03, kickRot: 0.05, scope: false,
  },
  wisp: {
    parts: [
      { k: 'box', s: [0.055, 0.08, 0.26], p: [0, 0, -0.04], c: '#33363d' },
      { k: 'box', s: [0.05, 0.02, 0.24], p: [0, 0.05, -0.05], c: DARK },
      { k: 'cyl', s: [0.026, 0.026, 0.16], p: [0, 0.005, -0.25], r: [Math.PI / 2, 0, 0], c: DARK },
      { k: 'box', s: [0.06, 0.006, 0.12], p: [0, 0.03, -0.25], c: ACC, tag: 'glow' },
      { k: 'box', s: [0.04, 0.1, 0.055], p: [0, -0.075, 0.03], r: [0.3, 0, 0], c: DARK },
      { k: 'box', s: [0.035, 0.18, 0.045], p: [0, -0.12, -0.09], c: '#33363d', tag: 'mag' },
      { k: 'box', s: [0.03, 0.08, 0.03], p: [0, -0.06, -0.21], c: DARK },
      { k: 'box', s: [0.02, 0.02, 0.18], p: [0, 0.0, 0.16], c: STEEL },
      { k: 'box', s: [0.05, 0.05, 0.02], p: [0, -0.01, 0.25], c: DARK },
      { k: 'box', s: [0.035, 0.035, 0.05], p: [0, 0.08, -0.04], c: DARK },
      { k: 'box', s: [0.022, 0.022, 0.004], p: [0, 0.085, -0.014], c: '#3fe0ff', tag: 'lens' },
    ],
    muzzle: [0, 0.005, -0.34], sightY: 0.087, sightZ: -0.04, leftHand: [0, -0.07, -0.21], kick: 0.022, kickRot: 0.035,
  },
  breaker: {
    parts: [
      { k: 'box', s: [0.07, 0.09, 0.3], p: [0, 0, -0.02], c: '#3b3530' },
      { k: 'cyl', s: [0.017, 0.017, 0.5], p: [0, 0.02, -0.38], r: [Math.PI / 2, 0, 0], c: DARK },
      { k: 'cyl', s: [0.017, 0.017, 0.42], p: [0, -0.025, -0.34], r: [Math.PI / 2, 0, 0], c: STEEL },
      { k: 'box', s: [0.065, 0.06, 0.16], p: [0, -0.025, -0.32], c: TAN, tag: 'pump' },
      { k: 'box', s: [0.045, 0.1, 0.07], p: [0, -0.08, 0.06], r: [0.4, 0, 0], c: DARK },
      { k: 'box', s: [0.055, 0.08, 0.22], p: [0, -0.02, 0.24], r: [-0.06, 0, 0], c: TAN },
      { k: 'box', s: [0.012, 0.02, 0.012], p: [0, 0.065, -0.6], c: ACC, tag: 'glow' },
      { k: 'box', s: [0.072, 0.012, 0.1], p: [0, 0.05, -0.02], c: ACC, tag: 'glow' },
    ],
    muzzle: [0, 0.02, -0.64], sightY: 0.072, sightZ: -0.1, leftHand: [0, -0.06, -0.32], kick: 0.09, kickRot: 0.18,
  },
  longbow: {
    parts: [
      { k: 'box', s: [0.065, 0.08, 0.36], p: [0, 0, -0.02], c: '#2e3631' },
      { k: 'cyl', s: [0.016, 0.016, 0.55], p: [0, 0.01, -0.45], r: [Math.PI / 2, 0, 0], c: DARK },
      { k: 'cyl', s: [0.026, 0.026, 0.07], p: [0, 0.01, -0.74], r: [Math.PI / 2, 0, 0], c: BODY },
      { k: 'cyl', s: [0.03, 0.03, 0.26], p: [0, 0.1, -0.02], r: [Math.PI / 2, 0, 0], c: DARK },
      { k: 'cyl', s: [0.038, 0.038, 0.06], p: [0, 0.1, -0.16], r: [Math.PI / 2, 0, 0], c: DARK },
      { k: 'cyl', s: [0.034, 0.034, 0.005], p: [0, 0.1, 0.11], r: [Math.PI / 2, 0, 0], c: '#3fe0ff', tag: 'lens' },
      { k: 'box', s: [0.02, 0.05, 0.03], p: [0, 0.055, -0.02], c: DARK },
      { k: 'box', s: [0.06, 0.015, 0.015], p: [0.045, 0.03, 0.08], c: STEEL, tag: 'bolt' },
      { k: 'box', s: [0.045, 0.1, 0.07], p: [0, -0.08, 0.08], r: [0.35, 0, 0], c: DARK },
      { k: 'box', s: [0.04, 0.08, 0.08], p: [0, -0.07, -0.08], c: '#2e3631', tag: 'mag' },
      { k: 'box', s: [0.055, 0.1, 0.24], p: [0, -0.02, 0.28], c: '#2e3631' },
      { k: 'box', s: [0.068, 0.008, 0.12], p: [0, -0.04, -0.2], c: ACC, tag: 'glow' },
    ],
    muzzle: [0, 0.01, -0.78], sightY: 0.1, sightZ: 0.1, leftHand: [0, -0.04, -0.26], kick: 0.11, kickRot: 0.16, scope: true,
  },
  p9: {
    parts: [
      { k: 'box', s: [0.035, 0.035, 0.19], p: [0, 0.035, -0.08], c: '#2a2d33', tag: 'slide' },
      { k: 'box', s: [0.032, 0.03, 0.16], p: [0, 0.0, -0.07], c: DARK },
      { k: 'box', s: [0.03, 0.11, 0.05], p: [0, -0.06, 0.0], r: [0.22, 0, 0], c: DARK },
      { k: 'box', s: [0.026, 0.09, 0.04], p: [0, -0.07, 0.005], r: [0.22, 0, 0], c: '#2a2d33', tag: 'mag' },
      { k: 'box', s: [0.006, 0.01, 0.006], p: [0, 0.057, -0.17], c: ACC, tag: 'glow' },
      { k: 'box', s: [0.036, 0.006, 0.05], p: [0, 0.013, -0.12], c: ACC, tag: 'glow' },
    ],
    muzzle: [0, 0.035, -0.19], sightY: 0.06, sightZ: -0.08, leftHand: [0, -0.07, 0.01], kick: 0.04, kickRot: 0.12,
  },
  rook: {
    parts: [
      { k: 'box', s: [0.035, 0.05, 0.12], p: [0, 0.02, -0.03], c: STEEL },
      { k: 'cyl', s: [0.032, 0.032, 0.06], p: [0, 0.015, -0.05], r: [Math.PI / 2, 0, 0], c: '#565c63', tag: 'drum' },
      { k: 'box', s: [0.024, 0.03, 0.2], p: [0, 0.035, -0.18], c: STEEL },
      { k: 'box', s: [0.012, 0.015, 0.2], p: [0, 0.052, -0.18], c: DARK },
      { k: 'box', s: [0.034, 0.11, 0.05], p: [0, -0.06, 0.03], r: [0.35, 0, 0], c: '#5a3d2b' },
      { k: 'box', s: [0.006, 0.012, 0.006], p: [0, 0.066, -0.27], c: ACC, tag: 'glow' },
    ],
    muzzle: [0, 0.035, -0.29], sightY: 0.068, sightZ: -0.05, leftHand: [0, -0.07, 0.03], kick: 0.06, kickRot: 0.22,
  },
};

const GLOVE = '#1d1f22', SLEEVE = '#30353b', SKIN_BAND = '#c6ff2e';

function buildWeapon(id: WeaponId, matCache: Map<string, THREE.Material>): { root: THREE.Group; tagged: Record<string, THREE.Object3D[]>; muzzle: THREE.Object3D } {
  const r = RECIPES[id];
  const root = new THREE.Group();
  const tagged: Record<string, THREE.Object3D[]> = {};
  const mat = (c: string, glow = false) => {
    const k = c + (glow ? 'g' : '');
    let m = matCache.get(k);
    if (!m) { m = glow ? new THREE.MeshBasicMaterial({ color: c, toneMapped: false }) : new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.25 }); matCache.set(k, m); }
    return m;
  };
  for (const part of r.parts) {
    const geo = part.k === 'box' ? new THREE.BoxGeometry(...part.s) : new THREE.CylinderGeometry(part.s[0], part.s[1], part.s[2], 14);
    const mesh = new THREE.Mesh(geo, mat(part.c, part.tag === 'glow' || part.tag === 'lens'));
    mesh.position.set(...part.p);
    if (part.r) mesh.rotation.set(...part.r);
    root.add(mesh);
    if (part.tag) (tagged[part.tag] ??= []).push(mesh);
  }
  // hands: right on the grip, left on the handguard
  const glove = mat(GLOVE), sleeve = mat(SLEEVE), band = mat(SKIN_BAND, true);
  const arm = (hand: [number, number, number], dir: [number, number, number], side: number) => {
    const g = new THREE.Group();
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.075, 0.09), glove);
    g.add(h);
    const fore = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 0.32), sleeve);
    fore.position.set(0, -0.02, 0.2);
    g.add(fore);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.012, 0.02), band);
    b.position.set(0, 0.03, 0.07);
    g.add(b);
    g.position.set(...hand);
    g.rotation.set(...dir);
    g.position.x += side * 0.0;
    return g;
  };
  root.add(arm([0.0, -0.07, 0.05], [0.5, 0.25, 0], 1));
  root.add(arm(r.leftHand, [0.25, -0.5, 0.25], -1));
  const muzzle = new THREE.Object3D();
  muzzle.position.set(...r.muzzle);
  root.add(muzzle);
  root.traverse((o) => { o.frustumCulled = false; });
  return { root, tagged, muzzle };
}

/** Spring helper (critically damped-ish). */
class Spring { v = 0; x = 0; constructor(public k = 160, public d = 18) {} step(target: number, dt: number) { const a = (target - this.x) * this.k - this.v * this.d; this.v += a * dt; this.x += this.v * dt; return this.x; } }

export class ViewModel {
  readonly root = new THREE.Group();
  private weapons = new Map<WeaponId, ReturnType<typeof buildWeapon>>();
  private current: WeaponId | null = null;
  private mats = new Map<string, THREE.Material>();
  private flash: THREE.Mesh;
  private flashT = 0;
  private bobPhase = 0;
  private swayX = new Spring(90, 14); private swayY = new Spring(90, 14);
  private kickZ = new Spring(220, 20); private kickR = new Spring(200, 18);
  private landY = new Spring(120, 12);
  private tilt = new Spring(60, 12);
  private sprint = new Spring(70, 14);
  private lastYaw = 0; private lastPitch = 0;
  private pumpT = 0;
  muzzleWorld = new THREE.Vector3();
  hiddenForScope = false;

  constructor(private camera: THREE.PerspectiveCamera) {
    this.root.scale.setScalar(0.78);
    const fc = document.createElement('canvas'); fc.width = fc.height = 64;
    const c = fc.getContext('2d')!;
    const g = c.createRadialGradient(32, 32, 1, 32, 32, 31);
    g.addColorStop(0, 'rgba(255,252,230,1)'); g.addColorStop(0.25, 'rgba(255,200,110,0.9)'); g.addColorStop(1, 'rgba(255,120,40,0)');
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    const fm = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(fc), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), fm);
    this.flash.visible = false;
    this.root.add(this.flash);
  }

  setWeapon(id: WeaponId) {
    if (this.current === id) return;
    if (this.current) this.weapons.get(this.current)!.root.visible = false;
    let w = this.weapons.get(id);
    if (!w) { w = buildWeapon(id, this.mats); this.weapons.set(id, w); this.root.add(w.root); }
    w.root.visible = true;
    this.current = id;
  }

  onFire(id: WeaponId) {
    const r = RECIPES[id];
    this.kickZ.v += r.kick * 40;
    this.kickR.v += r.kickRot * 40;
    this.flashT = 0.045;
    this.flash.rotation.z = Math.random() * Math.PI;
    const sc = 0.7 + Math.random() * 0.5;
    this.flash.scale.set(sc, sc, sc);
    if (WEAPONS[id].mode === 'pump' || WEAPONS[id].mode === 'bolt') this.pumpT = WEAPONS[id].interval * 0.85;
  }

  onLand(speed: number) { this.landY.v -= Math.min(speed, 14) * 0.05; }

  update(dt: number, mv: PlayerMove, ws: WeaponState, viewYaw: number, viewPitch: number, wallSide: number) {
    const id = ws.slots[ws.active];
    this.setWeapon(id);
    const def = WEAPONS[id];
    const r = RECIPES[id];
    const w = this.weapons.get(id)!;
    const ads = ws.ads;
    // sway from look deltas
    let dyaw = viewYaw - this.lastYaw; let dp = viewPitch - this.lastPitch;
    this.lastYaw = viewYaw; this.lastPitch = viewPitch;
    if (Math.abs(dyaw) > 1) dyaw = 0;
    const swayAmt = 1 - ads * 0.85;
    this.swayX.v += dyaw * 2.2 * swayAmt; this.swayY.v -= dp * 2.2 * swayAmt;
    this.swayX.step(0, dt); this.swayY.step(0, dt);
    // bob
    const hs = lenXZ(mv.vel);
    const grounded = mv.state === MoveState.Ground;
    if (grounded && hs > 0.5) this.bobPhase += dt * (hs * 1.35 + 2);
    const bobK = grounded ? Math.min(1, hs / MOVE.sprintSpeed) * (1 - ads * 0.9) : 0;
    const bobX = Math.sin(this.bobPhase) * 0.012 * bobK;
    const bobY = -Math.abs(Math.cos(this.bobPhase)) * 0.011 * bobK;
    // sprint pose
    const sprinting = mv.sprinting && grounded && hs > MOVE.walkSpeed + 0.5 && ws.sinceShot > 0.2 && ads < 0.1;
    const sp = this.sprint.step(sprinting ? 1 : 0, dt);
    // tilt on slide / wallrun
    const tiltTarget = mv.state === MoveState.Slide ? 0.35 : mv.state === MoveState.WallRun ? -wallSide * 0.25 : 0;
    const tl = this.tilt.step(tiltTarget * (1 - ads * 0.7), dt);
    const kz = this.kickZ.step(0, dt), kr = this.kickR.step(0, dt);
    const ly = this.landY.step(0, dt);
    // equip / reload offsets
    const sw = def.switchTime > 0 ? ws.switchT / def.switchTime : 0;
    let reloadK = 0, magDrop = 0;
    if (ws.reload > 0) {
      const total = def.perShell ? def.perShell : ws.mags[ws.active] === 0 ? def.reloadEmpty : def.reload;
      const t = 1 - ws.reload / total;
      reloadK = Math.sin(Math.min(1, t) * Math.PI);
      magDrop = def.perShell ? Math.sin(t * Math.PI) * 0.04 : t < 0.35 ? (t / 0.35) * 0.25 : t < 0.65 ? 0.25 : (1 - (t - 0.65) / 0.35) * 0.25;
    }
    // compose
    const hip = new THREE.Vector3(0.19, -0.19, -0.42);
    const sc = this.root.scale.x;
    const aim = new THREE.Vector3(0, -r.sightY * sc, -0.17 - r.sightZ * sc * 0.4);
    const pos = hip.lerp(aim, ads);
    pos.x += this.swayX.x * 0.6 + bobX + sp * -0.06;
    pos.y += this.swayY.x * 0.6 + bobY + ly + sp * -0.05 - sw * 0.3 - reloadK * 0.04;
    pos.z += kz * (1 - ads * 0.4);
    this.root.position.copy(pos);
    this.root.rotation.set(kr * (1 - ads * 0.5) + sp * -0.25 - reloadK * 0.35 + sw * -0.8, this.swayX.x * 1.4 + sp * 0.7 + reloadK * 0.3 + 0.05 * (1 - ads), tl + sp * 0.25 + reloadK * 0.4, 'YXZ');
    // parts
    for (const m of w.tagged.mag ?? []) { m.userData.base ??= m.position.y; m.position.y = m.userData.base - magDrop; m.visible = magDrop < 0.22; }
    this.pumpT = Math.max(0, this.pumpT - dt);
    const pumpK = this.pumpT > 0 ? Math.sin((1 - this.pumpT / (def.interval * 0.85)) * Math.PI) : 0;
    for (const m of w.tagged.pump ?? []) { m.userData.base ??= m.position.z; m.position.z = m.userData.base + pumpK * 0.08; }
    for (const m of w.tagged.bolt ?? []) { m.userData.base ??= m.position.z; m.position.z = m.userData.base + pumpK * 0.1; }
    for (const m of w.tagged.slide ?? []) { m.userData.base ??= m.position.z; m.position.z = m.userData.base + Math.max(0, kz) * 0.6; }
    for (const m of w.tagged.drum ?? []) m.rotation.y += (ws.sinceShot < 0.1 ? 12 : 0) * dt;
    // muzzle flash
    w.muzzle.updateWorldMatrix(true, false);
    this.flashT -= dt;
    this.flash.visible = this.flashT > 0 && !this.hiddenForScope;
    if (this.flash.visible) {
      const mp = new THREE.Vector3();
      w.muzzle.getWorldPosition(mp);
      this.root.worldToLocal(mp);
      this.flash.position.copy(mp);
    }
    // muzzle position in main-camera space -> world (approximate, used for tracers)
    const local = new THREE.Vector3();
    w.muzzle.getWorldPosition(local); // in vm camera space (vm camera at origin)
    this.muzzleWorld.copy(local).applyMatrix4(this.camera.matrixWorld);
    this.hiddenForScope = !!r.scope && ads > 0.85;
    this.root.visible = !this.hiddenForScope;
  }
}
