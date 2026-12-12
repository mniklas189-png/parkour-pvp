import { runnerSilhouette } from './runner';
import * as THREE from 'three';
import { NetPlayer, MoveState, MOVE, WEAPON_IDS, WEAPONS, SKIN_BY_ID, EMOTES } from '@vr/shared';
import { settings } from '../engine/settings';
import { tpWeaponIfReady, runnerIfReady } from './models';
import { applyCharacterSkin, applyWeaponFinish } from './finish';
import { WeaponId } from '@vr/shared';

/**
 * Remote player avatars: a procedural, low-poly armored runner rig (shared geometries & materials),
 * animated from network state (run cycle, crouch, slide, air, wall-run lean, aim pitch).
 * Two LOD levels keep distant players cheap.
 */
const geo = {
  torso: new THREE.BoxGeometry(0.5, 0.62, 0.3),
  chest: new THREE.BoxGeometry(0.54, 0.26, 0.34),
  pelvis: new THREE.BoxGeometry(0.42, 0.2, 0.26),
  head: new THREE.BoxGeometry(0.28, 0.3, 0.3),
  visor: new THREE.BoxGeometry(0.24, 0.07, 0.02),
  thigh: new THREE.BoxGeometry(0.17, 0.44, 0.19).translate(0, -0.22, 0),
  shin: new THREE.BoxGeometry(0.15, 0.46, 0.17).translate(0, -0.23, 0),
  boot: new THREE.BoxGeometry(0.16, 0.1, 0.27).translate(0, -0.05, -0.04),
  upperArm: new THREE.BoxGeometry(0.13, 0.32, 0.14).translate(0, -0.16, 0),
  foreArm: new THREE.BoxGeometry(0.12, 0.3, 0.12).translate(0, -0.15, 0),
  gun: new THREE.BoxGeometry(0.07, 0.1, 0.62).translate(0, 0, -0.2),
  pack: new THREE.BoxGeometry(0.36, 0.4, 0.14),
  shoulder: new THREE.BoxGeometry(0.18, 0.08, 0.2),
  lod: runnerSilhouette(),
  dummyPost: new THREE.CylinderGeometry(0.04, 0.04, 0.3, 6),
};

export const TEAM_COLORS = { get enemy() { return settings.teamColors.enemy; }, get friend() { return settings.teamColors.friend; }, neutral: '#e5a34a' };

const armor = new THREE.MeshStandardMaterial({ color: '#59606a', roughness: 0.55, metalness: 0.3 });
const cloth = new THREE.MeshStandardMaterial({ color: '#757c86', roughness: 0.9 });
const gunMat = new THREE.MeshStandardMaterial({ color: '#16181b', roughness: 0.5, metalness: 0.5 });
const dummyMat = new THREE.MeshStandardMaterial({ color: '#c9b48a', roughness: 0.9 });
const dummyHead = new THREE.MeshStandardMaterial({ color: '#d5c39b', roughness: 0.9 });

interface Avatar {
  root: THREE.Group;
  lod: THREE.LOD;
  parts: Record<string, THREE.Object3D>;
  accent: THREE.MeshBasicMaterial;
  phase: number;
  deadT: number;
  hitT: number;
  bodyMats: THREE.Material[];
  dummy: boolean;
  label?: THREE.Sprite;
  gunModel?: THREE.Object3D;
  gunId?: string;
  gunFin?: string;
  pistol?: boolean;
  slash?: number;
  emote?: { e: number; t: number };
  /** Built from the Blender runner (false = box fallback while it loads). */
  modeled: boolean;
  skin?: string;
  model?: THREE.Object3D;
}

/** Two-bone IK for the runner's rigid arms (all in spine space): hand at `target`, elbow toward `pole`. */
const UP_LEN = 0.28, FORE_LEN = 0.3, DOWN = new THREE.Vector3(0, -1, 0);
const _S = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3(), _E = new THREE.Vector3(), _q = new THREE.Quaternion();
function solveArm(sh: THREE.Object3D, el: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3) {
  _S.copy(sh.position);
  _d.copy(target).sub(_S);
  const d = Math.min(_d.length(), UP_LEN + FORE_LEN - 0.005);
  _d.normalize();
  const cosA = (UP_LEN * UP_LEN + d * d - FORE_LEN * FORE_LEN) / (2 * UP_LEN * d);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  _p.copy(pole).sub(_S); _p.addScaledVector(_d, -_p.dot(_d)).normalize();
  _E.copy(_S).addScaledVector(_d, UP_LEN * cosA).addScaledVector(_p, UP_LEN * sinA);
  sh.quaternion.setFromUnitVectors(DOWN, _p.copy(_E).sub(_S).normalize());
  const hand = _d.clone().multiplyScalar(d).add(_S);
  _q.copy(sh.quaternion).invert();
  el.quaternion.setFromUnitVectors(DOWN, hand.sub(_E).normalize().applyQuaternion(_q));
}
const GUN_POS = new THREE.Vector3(0.1, 0.4, -0.3);
// hand targets in gun space (grip / handguard / support hand for pistols)
const HAND_R = new THREE.Vector3(0.03, -0.1, 0.1), HAND_L = new THREE.Vector3(-0.01, -0.05, -0.17), HAND_LP = new THREE.Vector3(-0.03, -0.1, 0.06);
const POLE_R = new THREE.Vector3(0.6, -0.2, 0.2), POLE_L = new THREE.Vector3(-0.6, -0.5, 0), POLE_LP = new THREE.Vector3(-0.5, -0.4, 0.1);
const _t = new THREE.Vector3();
/** Hands follow the gun (which tilts with the aim): IK solved in spine space every frame. */
function poseArms(P: Record<string, THREE.Object3D>, pistol: boolean, emote?: { e: number; t: number }, knife = false) {
  const g = P.gun;
  const toSpine = (v: THREE.Vector3) => _t.copy(v).applyEuler(g.rotation).add(g.position);
  const r = toSpine(HAND_R).clone(), l = toSpine(pistol ? HAND_LP : HAND_L).clone();
  if (knife) l.copy(DOWN_L);
  let pr = POLE_R, pl = pistol ? POLE_LP : POLE_L;
  if (emote) {
    const em = emoteHands(emote.e, emote.t);
    const w = emoteWeight(emote);
    r.lerp(em.r, w); l.lerp(em.l, w);
    if (w > 0.5) { pr = em.pr; pl = em.pl; }
  }
  solveArm(P.shR, P.elR, r, pr);
  solveArm(P.shL, P.elL, l, pl);
}

/** 0..1 blend in/out of an emote. */
function emoteWeight(em: { e: number; t: number }) {
  const def = EMOTES[em.e];
  const k = Math.min(1, em.t / 0.25, def.loop ? 1 : Math.max(0, (def.dur - em.t) / 0.3));
  return k * k * (3 - 2 * k);
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const DOWN_R = V(0.27, 0.02, 0.02), DOWN_L = V(-0.27, 0.02, 0.02), DP_R = V(0.5, 0.3, 0.6), DP_L = V(-0.5, 0.3, 0.6);
/** Hand targets + elbow poles in spine space for each emote over time. */
function emoteHands(e: number, t: number): { r: THREE.Vector3; l: THREE.Vector3; pr: THREE.Vector3; pl: THREE.Vector3 } {
  switch (EMOTES[e].id) {
    case 'wave': return { r: V(0.42 + 0.1 * Math.sin(t * 9), 0.98, -0.08), l: DOWN_L, pr: V(0.9, 0.3, 0.3), pl: DP_L };
    case 'salute': return { r: V(0.11, 0.75, -0.13), l: DOWN_L, pr: V(0.8, 0.45, -0.1), pl: DP_L };
    case 'cheer': { const b = 0.05 * Math.abs(Math.sin(t * 8)); return { r: V(0.27, 1.06 + b, -0.06), l: V(-0.27, 1.06 + b, -0.06), pr: V(0.8, 0.6, 0.3), pl: V(-0.8, 0.6, 0.3) }; }
    case 'dance': { const s = Math.sin(t * 7); return { r: V(0.3, 0.46 + 0.28 * s, -0.26), l: V(-0.3, 0.46 - 0.28 * s, -0.26), pr: V(0.7, -0.2, 0.3), pl: V(-0.7, -0.2, 0.3) }; }
    case 'point': return { r: V(0.17, 0.56, -0.62), l: V(-0.21, 0.06, -0.06), pr: V(0.6, -0.3, 0.3), pl: V(-0.7, 0.1, 0.2) };
    case 'clap': { const c = 0.045 + 0.08 * Math.max(0, Math.sin(t * 11)); return { r: V(c, 0.46, -0.33), l: V(-c, 0.46, -0.33), pr: V(0.6, -0.3, 0.2), pl: V(-0.6, -0.3, 0.2) }; }
    default: return { r: DOWN_R, l: DOWN_L, pr: DP_R, pl: DP_L };
  }
}

const farMats = new Map<string, THREE.MeshStandardMaterial>();
function farMaterial(skin: string) {
  let m = farMats.get(skin);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: skin === 'dummy' ? '#c9b48a' : SKIN_BY_ID[skin]?.armor ?? '#5d646e', roughness: 0.6, metalness: 0.2 }); farMats.set(skin, m); }
  return m;
}

function nameSprite(name: string, color: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const x = c.getContext('2d')!;
  x.font = '600 34px "Barlow Condensed", sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 6; x.strokeStyle = 'rgba(0,0,0,0.7)';
  x.strokeText(name.toUpperCase(), 128, 32);
  x.fillStyle = color; x.fillText(name.toUpperCase(), 128, 32);
  const t = new THREE.CanvasTexture(c);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.scale.set(1.4, 0.35, 1);
  s.position.y = 2.15;
  s.renderOrder = 10;
  return s;
}

export class PlayerViews {
  readonly group = new THREE.Group();
  private avatars = new Map<number, Avatar>();

  constructor() { this.group.name = 'players'; }

  private create(id: number, dummy: boolean, skin: string): Avatar {
    const src = runnerIfReady();
    if (src) return this.createModeled(src, dummy, skin);
    const root = new THREE.Group();
    const accent = new THREE.MeshBasicMaterial({ color: TEAM_COLORS.enemy, toneMapped: false });
    const parts: Record<string, THREE.Object3D> = {};
    const full = new THREE.Group();
    const add = (name: string, g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      parent.add(mesh);
      parts[name] = mesh;
      return mesh;
    };
    const body = dummy ? dummyMat : armor;
    const hips = new THREE.Group(); hips.position.y = 0.92; full.add(hips); parts.hips = hips;
    add('pelvis', geo.pelvis, dummy ? dummyMat : cloth, hips, 0, 0, 0);
    const spine = new THREE.Group(); spine.position.y = 0.08; hips.add(spine); parts.spine = spine;
    add('torso', geo.torso, body, spine, 0, 0.32, 0);
    add('chest', geo.chest, body, spine, 0, 0.5, -0.01);
    if (!dummy) {
      add('pack', geo.pack, cloth, spine, 0, 0.38, 0.2);
      const stripe = add('stripe', new THREE.BoxGeometry(0.55, 0.04, 0.35), accent, spine, 0, 0.42, -0.005);
      stripe.castShadow = false;
    }
    const neck = new THREE.Group(); neck.position.y = 0.66; spine.add(neck); parts.neck = neck;
    add('head', geo.head, dummy ? dummyHead : armor, neck, 0, 0.17, 0);
    if (!dummy) { const v = add('visor', geo.visor, accent, neck, 0, 0.2, -0.155); v.castShadow = false; }
    for (const side of [-1, 1]) {
      const s = side < 0 ? 'L' : 'R';
      const hip = new THREE.Group(); hip.position.set(side * 0.12, -0.05, 0); hips.add(hip); parts['hip' + s] = hip;
      add('thigh' + s, geo.thigh, dummy ? dummyMat : cloth, hip);
      const knee = new THREE.Group(); knee.position.y = -0.44; hip.add(knee); parts['knee' + s] = knee;
      add('shin' + s, geo.shin, body, knee);
      add('boot' + s, geo.boot, armor, knee, 0, -0.44, 0);
      const sh = new THREE.Group(); sh.position.set(side * 0.33, 0.6, 0); spine.add(sh); parts['sh' + s] = sh;
      if (!dummy) add('pad' + s, geo.shoulder, body, sh, 0, 0.03, 0);
      add('upper' + s, geo.upperArm, dummy ? dummyMat : cloth, sh);
      const el = new THREE.Group(); el.position.y = -0.3; sh.add(el); parts['el' + s] = el;
      add('fore' + s, geo.foreArm, body, el);
    }
    if (!dummy) {
      const gun = add('gun', geo.gun, gunMat, spine, 0.12, 0.42, -0.35);
      parts.gun = gun;
      const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, -0.52); gun.add(muzzle); parts.muzzle = muzzle;
      // arms reach the gun
      parts.shR.rotation.set(-1.25, 0, -0.2); parts.elR.rotation.set(-0.3, 0, 0);
      parts.shL.rotation.set(-1.35, 0, 0.55); parts.elL.rotation.set(-0.35, 0, 0);
    } else {
      parts.shR.rotation.z = -0.15; parts.shL.rotation.z = 0.15;
      const post = new THREE.Mesh(geo.dummyPost, gunMat); post.position.y = 0.15; full.add(post);
    }
    const low = new THREE.Mesh(geo.lod, dummy ? dummyMat : armor);
    const lod = new THREE.LOD();
    lod.addLevel(full, 0);
    lod.addLevel(low, 70);
    root.add(lod);
    const bodyMats: THREE.Material[] = [];
    this.group.add(root);
    return { root, lod, parts, accent, phase: Math.random() * 10, deadT: 0, hitT: 0, bodyMats, dummy, modeled: false };
  }

  /** Avatar from the Blender runner: joints by name, team-coloured visor/lights, skin materials. */
  private createModeled(src: THREE.Object3D, dummy: boolean, skin: string): Avatar {
    const root = new THREE.Group();
    const model = src.clone(true);
    const accent = new THREE.MeshBasicMaterial({ color: TEAM_COLORS.enemy, toneMapped: false });
    const visor = new THREE.MeshStandardMaterial({ color: TEAM_COLORS.enemy, roughness: 0.15, metalness: 0.2, emissive: TEAM_COLORS.enemy, emissiveIntensity: 1.6 });
    applyCharacterSkin(model, dummy ? 'dummy' : skin);
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const name = (Array.isArray(m.material) ? m.material[0] : m.material).userData.vrSrc?.name ?? (m.material as THREE.Material).name;
      if (name === 'Accent') m.material = accent;
      else if (name === 'Visor') m.material = visor;
    });
    const parts: Record<string, THREE.Object3D> = {};
    for (const n of ['hips', 'spine', 'neck', 'shL', 'shR', 'elL', 'elR', 'hipL', 'hipR', 'kneeL', 'kneeR']) parts[n] = model.getObjectByName(n)!;
    parts.scarf = model.getObjectByName('scarf')!;
    if (dummy) parts.scarf.visible = false;
    // only the big parts cast shadows (halves the shadow-pass draw calls)
    const SHADOW = new Set(['neck_Armor','m_spine', 'm_hips', 'm_hipL', 'm_hipR', 'm_kneeL', 'm_kneeR']);
    model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = SHADOW.has(m.name) || SHADOW.has(m.parent?.name ?? ''); });
    const lod = new THREE.LOD();
    lod.addLevel(model, 0);
    // far away: a single cheap silhouette in the skin's armour colour
    const far = new THREE.Mesh(geo.lod, farMaterial(dummy ? 'dummy' : skin));
    far.castShadow = true;
    lod.addLevel(far, 55);
    root.add(lod);
    if (!dummy) {
      const gun = new THREE.Object3D();
      gun.position.copy(GUN_POS);
      parts.spine.add(gun);
      parts.gun = gun;
      const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, -0.52); gun.add(muzzle); parts.muzzle = muzzle;
      poseArms(parts, false);
    } else {
      parts.shR.rotation.z = 0.12; parts.shL.rotation.z = -0.12;
      const post = new THREE.Mesh(geo.dummyPost, gunMat); post.position.y = 0.15; root.add(post);
    }
    this.group.add(root);
    // visor shares the accent colour
    const a: Avatar = { root, lod, parts, accent, phase: Math.random() * 10, deadT: 0, hitT: 0, bodyMats: [visor], dummy, modeled: true, skin, model };
    return a;
  }

  /** Start an emote on a player's avatar (moving or firing cancels it). */
  playEmote(id: number, e: number) { const a = this.avatars.get(id); if (a && !a.dummy && EMOTES[e]) a.emote = { e, t: 0 }; }
  slash(id: number) { const a = this.avatars.get(id); if (a) a.slash = .42; }
  isEmoting(id: number) { return !!this.avatars.get(id)?.emote; }
  stopEmote(id: number) { const a = this.avatars.get(id); if (a) a.emote = undefined; }

  /** Mark a player as recently hit (white flash). */
  flashHit(id: number) { const a = this.avatars.get(id); if (a) a.hitT = 0.08; }

  muzzlePos(id: number, out: THREE.Vector3): boolean {
    const a = this.avatars.get(id);
    if (!a || !a.root.visible) return false;
    a.parts.muzzle?.getWorldPosition(out) ?? a.root.getWorldPosition(out);
    return !!a.parts.muzzle;
  }

  sync(list: { p: NetPlayer; name: string; friendly: boolean; isLocal: boolean; localEmote?: { e: number; t: number }; skin?: string; fin?: Partial<Record<WeaponId, string>> }[], dt: number, camera: THREE.Camera) {
    const seen = new Set<number>();
    for (const { p, name, friendly, isLocal, localEmote, skin = 'runner', fin } of list) {
      seen.add(p.id);
      const dummy = (p.flags & 32) !== 0;
      let a = this.avatars.get(p.id);
      const emote = a?.emote;
      // (re)build when first seen, when the Blender model finishes loading, or when the skin changes
      if (a && !isLocal && ((!a.modeled && runnerIfReady()) || (a.modeled && !dummy && a.skin !== skin))) {
        this.release(a); this.avatars.delete(p.id); a = undefined;
      }
      if (!a) { a = this.create(p.id, dummy, skin); a.emote = emote; this.avatars.set(p.id, a); }
      if (isLocal) { a.root.visible = false; continue; }
      const alive = (p.flags & 1) !== 0;
      if (!alive) {
        a.deadT += dt;
        a.root.visible = a.deadT < 0.6;
        if (a.root.visible) { a.root.rotation.x = -Math.min(1.4, a.deadT * 4); a.root.position.y -= dt * 0.5; }
        continue;
      }
      a.deadT = 0;
      a.root.visible = true;
      a.root.rotation.x = 0;
      const col = dummy ? '#ffffff' : friendly ? TEAM_COLORS.friend : TEAM_COLORS.enemy;
      a.accent.color.set(col);
      for (const m of a.bodyMats) { const sm = m as THREE.MeshStandardMaterial; sm.color.set(col); sm.emissive.set(col); }
      if (a.label) a.label.visible = friendly;
      if (friendly && !a.label && !dummy) { a.label = nameSprite(name, TEAM_COLORS.friend); a.root.add(a.label); }
      a.root.position.set(p.x, p.y, p.z);
      a.root.rotation.y = p.yaw;
      if (localEmote) a.emote = { ...localEmote };
      else if (a.emote) {
        a.emote.t += dt;
        const def = EMOTES[a.emote.e];
        const moving = Math.hypot(p.vx, p.vz) > 1.2 || (p.flags & 4) !== 0 || p.state !== MoveState.Ground;
        if (moving || (!def.loop && a.emote.t >= def.dur) || (def.loop && a.emote.t >= def.dur)) a.emote = undefined;
      }
      this.animate(a, p, dt);
      a.lod.update(camera);
      // hit flash
      if (a.hitT > 0) { a.hitT -= dt; a.accent.color.set('#ffffff'); }
      this.syncGun(a, WEAPON_IDS[p.weapon], fin?.[WEAPON_IDS[p.weapon]]);
    }
    for (const [id, a] of this.avatars) {
      if (!seen.has(id)) { this.release(a); this.avatars.delete(id); }
    }
  }

  /** Third-person weapon: the same Blender model as first person (body mesh only, shared geometry). */
  private syncGun(a: Avatar, id: WeaponId, finish?: string) {
    if (!a.parts.gun || (a.gunId === id && a.gunFin === finish)) return;
    const src = tpWeaponIfReady(id);
    if (!src) return;
    // Blender names the decimated copy 'body.001' -> 'body001'
    const body = src.getObjectByName('body') ?? src.children.find((c) => c.name.startsWith('body')) ?? src.children[0];
    if (!body) return;
    if (a.gunModel) a.gunModel.removeFromParent();
    const g = new THREE.Group();
    const m = body.clone(true);
    m.traverse((o) => { o.castShadow = true; o.frustumCulled = true; });
    applyWeaponFinish(m, id, finish);
    g.add(m);
    a.pistol = WEAPONS[id].slot === 'secondary';
    if (id === 'knife') g.position.copy(HAND_R);
    else g.position.set(0.0, -0.04, 0.12);
    a.parts.gun.add(g);
    if ((a.parts.gun as THREE.Mesh).isMesh) (a.parts.gun as THREE.Mesh).material = new THREE.MeshBasicMaterial({ visible: false });
    a.gunModel = g;
    a.gunId = id;
    a.gunFin = finish;
  }

  /**
   * Procedural locomotion. Conventions (joint space): rotation.x > 0 swings a limb forward (-Z),
   * so knees flex with NEGATIVE x (foot goes back) and a forward body lean is negative x.
   * The lower body turns toward the movement direction when strafing/backpedalling while the
   * upper body (which holds the gun) keeps facing the aim direction.
   */
  private animate(a: Avatar, p: NetPlayer, dt: number) {
    const P = a.parts;
    const hs = Math.hypot(p.vx, p.vz);
    const crouched = (p.flags & 2) !== 0;
    const state = p.state as MoveState;
    const k = Math.min(1, dt * 12);
    const ease = (o: THREE.Object3D, axis: 'x' | 'y' | 'z', v: number, kk = k) => { o.rotation[axis] += (v - o.rotation[axis]) * kk; };
    // movement direction relative to facing
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    const fwd = p.vx * fx + p.vz * fz, right = p.vx * rx + p.vz * rz;
    const moving = hs > 0.4;
    let moveAng = moving ? Math.atan2(right, fwd) : 0;
    let dir = 1;
    if (Math.abs(moveAng) > 1.95) { dir = -1; moveAng -= Math.sign(moveAng) * Math.PI; } // backpedal: legs cycle in reverse
    const legYaw = state === MoveState.Ground && moving ? Math.max(-1.1, Math.min(1.1, -moveAng)) : 0;
    // cadence: ~1.5 Hz walking, ~2.3 Hz sprinting
    const cadence = 0.9 + Math.min(hs, 12) * 0.18;
    a.phase += dt * Math.PI * 2 * cadence * dir * (moving ? 1 : 0);
    const ph = a.phase;
    const run = Math.min(1, hs / MOVE.sprintSpeed);
    if (P.scarf) {
      ease(P.scarf, 'x', -.55 - .91 * run + .12 * Math.sin(ph) * run);
      ease(P.scarf, 'z', .1 - right * .05 + .15 * Math.cos(ph) * run);
    }
    const amp = moving ? 0.3 + 0.5 * run : 0;
    // gait: thigh swing, knee flex peaking while the leg swings through, light flex in stance
    const knee = (q: number) => -(0.12 + (0.25 + 1.15 * run) * Math.max(0, Math.cos(q + 0.35)) + 0.18 * run * Math.max(0, -Math.cos(q + 0.35)));
    let thighL = amp * Math.sin(ph), thighR = amp * Math.sin(ph + Math.PI);
    let kneeL = moving ? knee(ph) : -0.06, kneeR = moving ? knee(ph + Math.PI) : -0.06;
    let hipsY = 0.92 - (moving ? 0.035 * run * Math.abs(Math.cos(ph)) : 0) + (moving ? 0.02 : 0);
    let leanF = moving ? 0.06 + run * 0.14 : 0; // forward lean (radians)
    let roll = 0;
    if (state === MoveState.Slide) {
      // sitting back on the leading leg, trailing leg tucked
      hipsY = 0.42; leanF = -0.35; thighL = 1.35; kneeL = -0.2; thighR = 0.75; kneeR = -1.35; roll = 0.08;
    } else if (state === MoveState.Air) {
      const up = p.vy > 0;
      thighL = up ? 0.9 : 0.35; kneeL = up ? -1.3 : -0.5;
      thighR = up ? 0.2 : 0.55; kneeR = up ? -0.7 : -0.9;
      leanF = 0.12;
    } else if (state === MoveState.WallRun) {
      const w = ph * 1.15;
      thighL = 0.75 * Math.sin(w); thighR = 0.75 * Math.sin(w + Math.PI);
      kneeL = knee(w) * 1.1; kneeR = knee(w + Math.PI) * 1.1;
      leanF = 0.2; roll = 0.22;
    } else if (state === MoveState.Mantle) {
      thighL = 1.4; kneeL = -1.6; thighR = 0.4; kneeR = -0.9; leanF = 0.45;
    } else if (crouched) {
      // crouch walk: low hips, deep knees, short steps
      hipsY = 0.64 - (moving ? 0.02 * Math.abs(Math.cos(ph)) : 0);
      thighL = 0.95 + thighL * 0.45; thighR = 0.95 + thighR * 0.45;
      kneeL = -1.75 + (kneeL + 0.12) * 0.3; kneeR = -1.75 + (kneeR + 0.12) * 0.3;
      leanF = 0.32;
    }
    // Animate toward the beat pose so the offsets never accumulate between frames.
    if (a.emote) {
      const action = EMOTES[a.emote.e].id, w = emoteWeight(a.emote);
      if (action === 'dance') {
        const beat = Math.abs(Math.sin(a.emote.t * 7)) * w;
        hipsY -= .05 * beat;
        kneeL -= .35 * beat; kneeR -= .35 * beat;
        thighL += .18 * beat; thighR += .18 * beat;
      } else if (action === 'cheer') hipsY += .03 * Math.abs(Math.sin(a.emote.t * 8)) * w;
    }
    P.hips.position.y += (hipsY - P.hips.position.y) * Math.min(1, dt * 14);
    const stance = state === MoveState.Ground && !moving ? .085 : .02;
    ease(P.hipL, 'z', -stance); ease(P.hipR, 'z', stance);
    // lower body faces the movement direction; the upper body counter-rotates to keep aiming
    ease(P.hips, 'y', legYaw, Math.min(1, dt * 8));
    ease(P.hips, 'x', -leanF * 0.35);
    ease(P.hips, 'z', roll + (moving && state === MoveState.Ground ? 0.045 * run * Math.sin(ph) : 0));
    P.spine.rotation.y = -P.hips.rotation.y + (moving ? 0.05 * run * Math.sin(ph) : 0);
    ease(P.spine, 'x', -leanF * 0.65 + (P.gun ? p.pitch * 0.45 : 0));
    P.neck.rotation.x = p.pitch * 0.5 + leanF * 0.6;
    // the weapon follows the aim, not the torso lean
    if (P.gun) P.gun.rotation.x = p.pitch * 0.55 - (P.hips.rotation.x + P.spine.rotation.x - p.pitch * 0.45);
    if (a.modeled && P.gun) {
      const knife = a.gunId === 'knife';
      a.slash = Math.max(0, (a.slash ?? 0) - dt);
      const arc = knife ? Math.sin(Math.PI * a.slash / .42) : 0;
      P.gun.position.copy(GUN_POS);
      if (knife) P.gun.position.x += .13 - arc * .48;
      P.gun.rotation.z = arc * 1.6;
      poseArms(P, !!a.pistol, a.emote, knife);
    }
    if (a.gunModel) a.gunModel.visible = !a.emote || emoteWeight(a.emote) < 0.35;
    if (a.emote && EMOTES[a.emote.e].id === 'dance') {
      // hips sway, bounce and a twist on the beat
      const w = emoteWeight(a.emote), t = a.emote.t;
      P.hips.rotation.z = 0.16 * Math.sin(t * 7) * w;
      P.spine.rotation.y += 0.3 * Math.sin(t * 3.5) * w;
    } else if (a.emote && EMOTES[a.emote.e].id === 'salute') {
      P.neck.rotation.x += 0.12 * emoteWeight(a.emote);
    }
    ease(P.hipL, 'x', thighL, Math.min(1, dt * 20)); ease(P.hipR, 'x', thighR, Math.min(1, dt * 20));
    ease(P.kneeL, 'x', kneeL, Math.min(1, dt * 20)); ease(P.kneeR, 'x', kneeR, Math.min(1, dt * 20));
    if (a.dummy) { P.hips.rotation.set(0, 0, 0); P.spine.rotation.set(0, 0, 0); for (const j of [P.hipL, P.hipR, P.kneeL, P.kneeR]) j.rotation.x = 0; }
  }

  private release(a: Avatar) {
    this.group.remove(a.root);
    a.accent.dispose();
    a.bodyMats.forEach(m => m.dispose());
    a.label?.material.map?.dispose();
    a.label?.material.dispose();
  }

  clear() { for (const a of this.avatars.values()) this.release(a); this.avatars.clear(); }
}
