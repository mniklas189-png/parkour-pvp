import { runnerSilhouette } from './runner';
import * as THREE from 'three';
import { applyBlade } from './flux';
import { World, bladeModel, NetPlayer, MoveState, MOVE, WEAPON_IDS, WEAPONS, SKIN_BY_ID, EMOTES, bladeFinish } from '@vr/shared';
import { settings } from '../engine/settings';
import { tpWeaponIfReady, runnerIfReady } from './models';
import { applyCharacterSkin, applyWeaponFinish } from './finish';
import { WeaponId } from '@vr/shared';
import { EmotePose, emotePose, newPose } from './emotes';
import { EmoteFx, EmoteRun } from './emoteFx';
import { Trail } from './trail';
import { KNIFE_SWINGS, KNIFE_SWING_TIME, swingPose, mix, nextSwing, wrapAngle, ss } from './anim';
import { Move, MoveHistory, LocalMotion, MOVE_ARMS, moveWeight, movePose, trackMove, vaultPlant } from './moves';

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

export interface PlayerView {
  p: NetPlayer;
  name: string;
  friendly: boolean;
  isLocal: boolean;
  emote?: { e: number; t: number; key: number };
  skin?: string;
  blade?: string;
  fin?: Partial<Record<WeaponId, string>>;
  wall?: number;
  motion?: LocalMotion;
}

interface Avatar extends MoveHistory {
  root: THREE.Group;
  lod: THREE.LOD;
  parts: Record<string, THREE.Object3D>;
  accent: THREE.MeshBasicMaterial;
  phase: number;
  deadT: number;
  hitT: number;
  bodyMats: THREE.MeshStandardMaterial[];
  dummy: boolean;
  label?: THREE.Sprite;
  gunModel?: THREE.Object3D;
  gunId?: string;
  gunFin?: string;
  blade?: string;
  reactor?: THREE.Object3D;
  pistol?: boolean;
  /** Knife swing: time left, which swing, its light trail. */
  slash?: number;
  slashV: number;
  slashTrail?: Trail;
  /** Emote clock (`out` >= 0: fading out after it ended early) and its effects. */
  emote?: { e: number; t: number; key: number; out: number };
  run?: EmoteRun;
  teamCol: THREE.Color;
  /** Rest rotations of joints that only emotes turn. */
  rest: { neckY: number; neckZ: number; spineZ: number; kneeLZ: number; kneeRZ: number };
  /** Built from the Blender runner (false = box fallback while it loads). */
  modeled: boolean;
  skin?: string;
  model?: THREE.Object3D;
  airT?: number;
  idleT?: number;
  /** The whole-body transform was moved off rest last frame. */
  posed?: boolean;
  /** Knife hand that isn't holding anything, eased between poses. */
  freeL?: THREE.Vector3;
}

/** Two-bone IK for the runner's rigid arms (all in spine space): hand at `target`, elbow toward `pole`. */
const UP_LEN = 0.28, FORE_LEN = 0.3, DOWN = new THREE.Vector3(0, -1, 0);
const _S = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3(), _E = new THREE.Vector3(), _q = new THREE.Quaternion();
function solveArm(sh: THREE.Object3D, el: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3) {
  _S.copy(sh.position);
  _d.copy(target).sub(_S);
  const d = THREE.MathUtils.clamp(_d.length(), Math.abs(UP_LEN - FORE_LEN) + .005, UP_LEN + FORE_LEN - .005);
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
/** Hands follow the gun (which tilts with the aim): IK solved in spine space every frame. Emotes blend in by `w`. */
const _pr = new THREE.Vector3(), _pl = new THREE.Vector3();
function poseArms(P: Record<string, THREE.Object3D>, pistol: boolean, E: EmotePose | null = null, w = 0, knife = false, wL = w, freeL: THREE.Vector3 | null = null) {
  const g = P.gun;
  const toSpine = (v: THREE.Vector3) => _t.copy(v).applyEuler(g.rotation).add(g.position);
  const r = toSpine(HAND_R).clone(), l = toSpine(pistol ? HAND_LP : HAND_L).clone();
  if (knife) l.copy(freeL ?? DOWN_L);
  _pr.copy(POLE_R); _pl.copy(pistol ? POLE_LP : POLE_L);
  if (E && w > 0) { r.lerp(E.hR, w); _pr.lerp(E.pR, w); }
  if (E && wL > 0) { l.lerp(E.hL, wL); _pl.lerp(E.pL, wL); }
  solveArm(P.shR, P.elR, r, _pr);
  solveArm(P.shL, P.elL, l, _pl);
}

const DOWN_L = new THREE.Vector3(-0.27, 0.02, 0.02), FREE_L = new THREE.Vector3();
const FADE_IN = 0.2, FADE_OUT = 0.3, CANCEL_FADE = 0.22;
/** 0..1 blend in/out of an emote (also when it is cut short). */
function emoteWeight(em: { e: number; t: number; out: number }) {
  const dur = EMOTES[em.e].dur;
  let k = Math.max(0, Math.min(1, em.t / FADE_IN, (dur - em.t) / FADE_OUT));
  if (em.out >= 0) k *= Math.max(0, 1 - em.out / CANCEL_FADE);
  return k * k * (3 - 2 * k);
}
const POSE = newPose();
/** The whole body flips around the hips. */
const PIVOT = 0.95;
const _e = new THREE.Euler(), _pv = new THREE.Vector3(), KV: number[] = [];
const bodyRotation = new THREE.Quaternion();
const WHITE = new THREE.Color('#ffffff');
const TIP = new THREE.Vector3(-0.027, 0.377, 0), MID = new THREE.Vector3(-0.005, 0.18, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
const FX_CTX = { feet: new THREE.Vector3(), handR: new THREE.Vector3(), handL: new THREE.Vector3(), head: new THREE.Vector3() };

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

// Match the portrait palette in the lobby, where there is no team colour.
const LOBBY_ACCENTS: Record<string, string> = {
  nightfall: '#32d8ff', regent: '#ffc34c', warden: '#a6eb53', oni: '#ff304a', voltage: '#ffed34',
  phantom: '#b084ff', tundra: '#64ffe0', scout: '#ffaf52', specter: '#83bcff', valkyrie: '#ffbc28',
};

export class PlayerViews {
  readonly group = new THREE.Group();
  readonly fx = new EmoteFx();
  private avatars = new Map<number, Avatar>();

  constructor(private readonly world?: World) { this.group.name = 'players'; this.group.add(this.fx.group); }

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
    const bodyMats: THREE.MeshStandardMaterial[] = [];
    this.group.add(root);
    return { root, lod, parts, accent, phase: Math.random() * 10, deadT: 0, hitT: 0, bodyMats, dummy, modeled: false, slashV: -1, teamCol: new THREE.Color(), rest: { neckY: 0, neckZ: 0, spineZ: 0, kneeLZ: 0, kneeRZ: 0 } };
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
    const rest = { neckY: parts.neck.rotation.y, neckZ: parts.neck.rotation.z, spineZ: parts.spine.rotation.z, kneeLZ: parts.kneeL.rotation.z, kneeRZ: parts.kneeR.rotation.z };
    const a: Avatar = { root, lod, parts, accent, phase: Math.random() * 10, deadT: 0, hitT: 0, bodyMats: [visor], dummy, modeled: true, skin, model, slashV: -1, teamCol: new THREE.Color(), rest };
    return a;
  }

  /** Pose the same rig and weapon used in a match for the lobby's single frame. */
  poseLobby(src: THREE.Group, skin: string, weapon: WeaponId, finish: string) {
    const a = this.createModeled(src, false, skin);
    this.avatars.set(0, a);
    this.syncGun(a, weapon, finish);
    const p = a.parts;
    a.root.rotation.y = 1.8;
    p.hipL.rotation.x = 1.75; p.kneeL.rotation.x = -1.68;
    p.hipR.rotation.x = -0.42; p.kneeR.rotation.x = -0.93;
    p.hips.rotation.set(-0.34, -0.44, 0);
    p.spine.rotation.set(-0.06, 0.53, 0);
    p.neck.rotation.set(0.28, 0.15, 0);
    // Bring compact weapons clear of the chest while keeping both grips within reach.
    if (a.pistol) p.gun.position.set(0, 0.46, -0.57);
    else p.gun.position.set(0.02, 0.42, -0.33);
    p.gun.rotation.x = a.pistol ? 0.34 : 0.23;
    poseArms(p, !!a.pistol);
    const accent = LOBBY_ACCENTS[skin] ?? '#ff5f16';
    a.accent.color.set(accent);
    for (const visor of a.bodyMats) {
      visor.color.set(accent);
      visor.emissive.set(accent);
    }
  }

  /** A knife swing; the seed picks which swing, the same one the attacker sees. */
  slash(id: number, seed: number) {
    const a = this.avatars.get(id);
    if (!a) return;
    a.slashV = nextSwing(seed, a.slashV);
    a.slash = KNIFE_SWING_TIME;
    a.slashTrail?.clear();
  }

  private beginEmote(a: Avatar, em: { e: number; t: number; key: number }) {
    if (a.run) this.fx.end(a.run);
    a.emote = { e: em.e, t: em.t, key: em.key, out: -1 };
    a.run = this.fx.start(EMOTES[em.e].id);
  }
  private endEmote(a: Avatar) {
    if (a.run) this.fx.end(a.run);
    a.run = undefined;
    a.emote = undefined;
    a.lod.position.set(0, 0, 0);
    a.lod.quaternion.identity();
  }

  /** Mark a player as recently hit (white flash). */
  flashHit(id: number) { const a = this.avatars.get(id); if (a) a.hitT = 0.08; }

  muzzlePos(id: number, out: THREE.Vector3): boolean {
    const a = this.avatars.get(id);
    if (!a || !a.root.visible) return false;
    a.parts.muzzle?.getWorldPosition(out) ?? a.root.getWorldPosition(out);
    return !!a.parts.muzzle;
  }

  /**
   * `emote`: what the player is performing at the rendered moment (from the server's snapshots, or
   * predicted for the local player); `key` identifies one performance.
   */
  sync(list: PlayerView[], dt: number, camera: THREE.Camera) {
    const seen = new Set<number>();
    for (const { p, name, friendly, isLocal, emote, skin = 'runner', blade, fin, wall = 0, motion } of list) {
      seen.add(p.id);
      const dummy = (p.flags & 32) !== 0;
      let a = this.avatars.get(p.id);
      // (re)build when first seen, when the Blender model finishes loading, or when the skin changes
      if (a && !isLocal && ((!a.modeled && runnerIfReady()) || (a.modeled && !dummy && a.skin !== skin))) {
        this.release(a); this.avatars.delete(p.id); a = undefined;
      }
      if (!a) { a = this.create(p.id, dummy, skin); this.avatars.set(p.id, a); }
      if (isLocal) {
        if (a.emote) this.endEmote(a);
        a.root.visible = false;
        a.move = undefined; a.prevState = p.state; a.prevVy = p.vy; a.impact = 0;
        continue;
      }
      const alive = (p.flags & 1) !== 0;
      if (!alive) {
        if (a.emote) this.endEmote(a);
        a.move = undefined; a.prevState = undefined; a.impact = 0;
        if (a.posed) { a.lod.position.set(0, 0, 0); a.lod.quaternion.identity(); a.posed = false; }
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
      a.teamCol.set(col);
      for (const sm of a.bodyMats) { sm.color.set(col); sm.emissive.set(col); }
      if (a.label) a.label.visible = friendly;
      if (friendly && !a.label && !dummy) { a.label = nameSprite(name, TEAM_COLORS.friend); a.root.add(a.label); }
      a.root.position.set(p.x, p.y, p.z);
      a.root.rotation.y = p.yaw;
      if (emote && !dummy) {
        if (!a.emote || a.emote.key !== emote.key) this.beginEmote(a, emote);
        else { a.emote.t = emote.t; a.emote.out = -1; }
      } else if (a.emote) {
        // ended early (moved, fired...): finish the motion while blending back out
        if (a.emote.out < 0) a.emote.out = 0;
        a.emote.out += dt; a.emote.t += dt;
        if (a.emote.out >= CANCEL_FADE) this.endEmote(a);
      }
      const w = this.animate(a, p, dt, wall, motion);
      if (a.emote && a.run) this.driveFx(a, w, dt, fin?.knife, blade);
      this.slashTrail(a);
      a.lod.update(camera);
      // hit flash
      if (a.hitT > 0) { a.hitT -= dt; a.accent.color.set('#ffffff'); }
      else if (a.run && a.run.flash > 0) a.accent.color.lerp(WHITE, 0.75);
      this.syncGun(a, WEAPON_IDS[p.weapon], fin?.[WEAPON_IDS[p.weapon]], blade);
      if (a.reactor) a.reactor.rotation.z += dt * 2;
    }
    for (const [id, a] of this.avatars) {
      if (!seen.has(id)) { this.release(a); this.avatars.delete(id); }
    }
    this.fx.update(dt, camera);
  }

  /** Emote effects need the posed avatar's world positions (hands, head, feet). */
  private driveFx(a: Avatar, w: number, dt: number, knifeSkin?: string, blade?: string) {
    const P = a.parts;
    a.root.updateMatrixWorld(true);
    a.root.getWorldPosition(FX_CTX.feet);
    P.elR.localToWorld(FX_CTX.handR.set(0, -FORE_LEN, 0));
    P.elL.localToWorld(FX_CTX.handL.set(0, -FORE_LEN, 0));
    P.neck.localToWorld(FX_CTX.head.set(0, 0.2, 0));
    this.fx.drive(a.run!, { knifeSkin, blade, root: a.root, spine: P.spine, color: a.teamCol, t: Math.max(0, a.emote!.t), dt, w, pose: POSE, ...FX_CTX });
  }

  /** A light trail behind the knife's edge during the cutting part of a swing. */
  private slashTrail(a: Avatar) {
    if (!a.slash || a.gunId !== 'knife' || !a.gunModel?.visible || !a.root.visible) return;
    const k = 1 - a.slash / KNIFE_SWING_TIME, [h0, h1] = KNIFE_SWINGS[a.slashV].hit;
    if (k < h0 || k > h1) return;
    const color = bladeFinish(a.blade,a.gunFin).colors[2];
    if (!a.slashTrail) a.slashTrail = this.fx.trail(0.16, color, 24);
    else a.slashTrail.color.set(color);
    a.root.updateMatrixWorld(true);
    const blade = a.gunModel.children[0];
    const [tx, ty] = bladeModel(a.blade).tip;
    TIP.set(tx, ty, 0);
    a.slashTrail.push(blade.localToWorld(_a.copy(TIP)), blade.localToWorld(_b.copy(MID)));
  }

  /** Third-person weapon: the same Blender model as first person (body mesh only, shared geometry). */
  private syncGun(a: Avatar, id: WeaponId, finish?: string, blade?: string) {
    if (!a.parts.gun || (a.gunId === id && a.gunFin === finish && a.blade === blade)) return;
    const src = tpWeaponIfReady(id);
    if (!src) return;
    // Blender names the decimated copy 'body.001' -> 'body001'
    const body = src.getObjectByName('body') ?? src.children.find((c) => c.name.startsWith('body')) ?? src.children[0];
    if (!body) return;
    if (a.gunModel) a.gunModel.removeFromParent();
    const g = new THREE.Group();
    const m = body.clone(true);
    m.traverse((o) => { o.castShadow = true; o.frustumCulled = true; });
    if (id === 'knife') applyBlade(m, blade);
    a.blade = blade;
    a.reactor = m.getObjectByName('reactor');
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
   * Parkour moves (moves.ts) and emotes blend over it.
   */
  private animate(a: Avatar, p: NetPlayer, dt: number, wall: number, motion?: LocalMotion) {
    const P = a.parts;
    const hs = Math.hypot(p.vx, p.vz);
    const crouched = (p.flags & 2) !== 0;
    const state = p.state as MoveState;
    const k = Math.min(1, dt * 12);
    const ease = (o: THREE.Object3D, axis: 'x' | 'y' | 'z', v: number, kk = k) => { o.rotation[axis] += (v - o.rotation[axis]) * kk; };
    // movement direction relative to facing
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    const fwd = p.vx * fx + p.vz * fz, right = p.vx * rx + p.vz * rz;
    if (state === MoveState.WallRun && wall) a.wallSide = wall;
    const previousMove = a.move;
    if (!a.dummy) trackMove(a, p, dt, fwd, right, motion);
    if (this.world && a.move !== previousMove && a.move?.kind === Move.Vault) {
      a.move.plant = vaultPlant(this.world, p);
    }
    // Resume the gait on the same foot that reached down off the rail.
    if (previousMove?.airborneExit && state === MoveState.Ground) a.phase = 2.5;
    a.airT = state === MoveState.Air ? (a.airT ?? 0) + dt : 0;
    const moving = hs > 0.4;
    let moveAng = moving ? Math.atan2(right, fwd) : 0;
    let dir = 1;
    if (Math.abs(moveAng) > 1.95) { dir = -1; moveAng -= Math.sign(moveAng) * Math.PI; } // backpedal: legs cycle in reverse
    const legYaw = state === MoveState.Ground && moving ? Math.max(-1.1, Math.min(1.1, -moveAng)) : 0;
    // cadence: ~1.5 Hz walking, ~2.3 Hz sprinting
    const cadence = 0.9 + Math.min(hs, 12) * 0.18;
    a.phase += dt * Math.PI * 2 * cadence * dir * (moving ? 1 : 0);
    a.idleT = (a.idleT ?? 0) + dt;
    const ph = a.phase;
    const run = Math.min(1, hs / MOVE.sprintSpeed);
    if (P.scarf) {
      // Fold the tails along the back through the ground-contact part of a roll.
      const fold = a.move?.kind === Move.Roll ? ss(a.move.t, .09, .18) * (1 - ss(a.move.t, .285, .42)) : 0;
      P.scarf.scale.y = 1 - .96 * fold;
      ease(P.scarf, 'x', -.55 - .91 * run + .12 * Math.sin(ph) * run - (state === MoveState.Air ? Math.max(0, -p.vy) * .03 : 0));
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
      hipsY = .43; leanF = -.33; thighL = 1.22; kneeL = -.23; thighR = 1.31; kneeR = -2.54; roll = .08;
    } else if (state === MoveState.Air) {
      // rising: knee driven up; falling: legs reach down for the landing (blended on vertical speed)
      const u = Math.max(0, Math.min(1, (p.vy + 3) / 7));
      thighL = mix(0.35, 0.9, u); kneeL = mix(-0.5, -1.3, u);
      thighR = mix(0.55, 0.2, u); kneeR = mix(-0.9, -0.7, u);
      if (a.lead === -1) {
        const thigh = thighL, knee = kneeL;
        thighL = thighR; kneeL = kneeR; thighR = thigh; kneeR = knee;
      }
      leanF = 0.12;
      // a long drop: legs pedal and the body opens up
      const fall = Math.max(0, Math.min(1, (-p.vy - 9) / 8)) * ss(a.airT, 0.45, 0.9);
      if (fall > 0) {
        const c = a.idleT * 9;
        thighL = mix(thighL, 0.25 + 0.45 * Math.sin(c), fall); kneeL = mix(kneeL, -0.55 - 0.45 * Math.max(0, Math.cos(c)), fall);
        thighR = mix(thighR, 0.25 - 0.45 * Math.sin(c), fall); kneeR = mix(kneeR, -0.55 - 0.45 * Math.max(0, -Math.cos(c)), fall);
        leanF = mix(leanF, -0.08, fall);
      }
      if (crouched) {
        // The airborne crouch raises the collision hull's feet. Gather the legs
        // underneath the runner instead of lifting a standing body with it.
        hipsY = .52; leanF = .42;
        thighL = 1.77; kneeL = -2.24; thighR = 1.35; kneeR = -2.32;
      }
    } else if (state === MoveState.WallRun) {
      // feet on the wall, body leaning away from it
      const w = ph * 1.15, side = a.wallSide || 1;
      thighL = 0.75 * Math.sin(w); thighR = 0.75 * Math.sin(w + Math.PI);
      kneeL = knee(w) * 1.1; kneeR = knee(w + Math.PI) * 1.1;
      // Push off each wall contact and counterbalance with the chest.
      const stride = Math.cos(2 * w);
      hipsY = .91 + .045 * stride;
      leanF = .28; roll = (.47 + .075 * stride) * side;
    } else if (state === MoveState.Mantle) {
      thighL = 1.4; kneeL = -1.6; thighR = 0.4; kneeR = -0.9; leanF = 0.45;
    } else if (crouched) {
      // crouch walk: low hips, deep knees, short steps
      hipsY = 0.64 - (moving ? 0.02 * Math.abs(Math.cos(ph)) : 0);
      thighL = 0.95 + thighL * 0.45; thighR = 0.95 + thighR * 0.45;
      kneeL = -1.75 + (kneeL + 0.12) * 0.3; kneeR = -1.75 + (kneeR + 0.12) * 0.3;
      leanF = 0.32;
    }
    // standing still: a slow breath
    const breath = state === MoveState.Ground && !moving ? 0.018 * Math.sin(a.idleT * 1.7) : 0;
    // emotes, or else a parkour move: blend the choreography over the locomotion pose
    let w = 0, wL = 0, E: EmotePose | null = null;
    const emoting = !!a.emote;
    if (a.emote) { a.move = undefined; w = emoteWeight(a.emote); if (w > 0) E = emotePose(EMOTES[a.emote.e].id, Math.max(0, a.emote.t), POSE); wL = w; }
    else if (a.move) {
      const m = a.move;
      w = moveWeight(m);
      if (w > 0) { E = movePose(m, POSE); wL = MOVE_ARMS.l * w; }
    }
    const armR = emoting ? w : MOVE_ARMS.r * w;
    // emotes set joints directly; moves blend from eased to direct as they take over
    const kd = (kk: number) => (!E ? kk : emoting ? 1 : mix(kk, 1, w));
    if (E) {
      thighL = mix(thighL, E.thighL, w); thighR = mix(thighR, E.thighR, w);
      kneeL = mix(kneeL, E.kneeL, w); kneeR = mix(kneeR, E.kneeR, w);
      hipsY = mix(hipsY, E.hipsY, w);
    }
    P.hips.position.y += (hipsY - P.hips.position.y) * kd(Math.min(1, dt * 14));
    const stance = state === MoveState.Slide ? .23 : state === MoveState.Ground && !moving ? .085 : .02;
    ease(P.hipL, 'z', E ? -mix(stance, E.splayL, w) : -stance, kd(k)); ease(P.hipR, 'z', E ? mix(stance, E.splayR, w) : stance, kd(k));
    // lower body faces the movement direction; the upper body counter-rotates to keep aiming
    ease(P.hips, 'y', E ? mix(legYaw, E.hipsYaw, w) : legYaw, kd(Math.min(1, dt * 8)));
    ease(P.hips, 'x', E ? mix(-leanF * 0.35, E.hipsX, w) : -leanF * 0.35, kd(k));
    const hz = roll + (moving && state === MoveState.Ground ? 0.045 * run * Math.sin(ph) : 0);
    ease(P.hips, 'z', E ? mix(hz, E.hipsZ, w) : hz, kd(k));
    const sy = -P.hips.rotation.y + (moving ? 0.05 * run * Math.sin(ph) : 0);
    P.spine.rotation.y = E ? mix(sy, E.spineY, w) : sy;
    const sx = -leanF * 0.65 + (P.gun ? p.pitch * 0.45 : 0) + breath;
    ease(P.spine, 'x', E ? mix(sx, E.spineX, w) : sx, kd(k));
    const counterLean = state === MoveState.WallRun ? -.35 * P.hips.rotation.z : 0;
    ease(P.spine, 'z', a.rest.spineZ + (E ? mix(counterLean, E.spineZ, w) : counterLean), kd(k));
    const nx = p.pitch * 0.5 + leanF * 0.6 - breath;
    P.neck.rotation.x = E ? mix(nx, E.neckX, w) : nx;
    P.neck.rotation.y = a.rest.neckY + (E ? E.neckY * w : 0);
    P.neck.rotation.z = a.rest.neckZ + (E ? E.neckZ * w : 0);
    // whole-body motion (flips, spins, rolls, lifts) turns the model about a pivot
    if (E || a.posed) {
      if (E) bodyRotation.setFromEuler(_e.set(wrapAngle(E.flip) * w, wrapAngle(E.turn) * w, wrapAngle(E.roll) * w, 'YXZ'));
      else bodyRotation.identity();
      // Faster than the authored spins, but limit the snap when a ledge or wall interrupts one.
      if (emoting) a.lod.quaternion.copy(bodyRotation);
      else a.lod.quaternion.rotateTowards(bodyRotation, 30 * dt);
      const pivot = E?.pivot ?? PIVOT;
      _pv.set(0, pivot, 0).applyQuaternion(a.lod.quaternion);
      a.lod.position.set(-_pv.x, pivot + (E?.lift ?? 0) * w - _pv.y, -_pv.z);
      a.posed = !!E || Math.abs(a.lod.quaternion.w) < 1;
    }
    // the weapon follows the aim, not the torso lean
    if (P.gun) P.gun.rotation.x = p.pitch * 0.55 - (P.hips.rotation.x + P.spine.rotation.x - p.pitch * 0.45);
    if (a.modeled && P.gun) {
      const knife = a.gunId === 'knife';
      a.slash = Math.max(0, (a.slash ?? 0) - dt);
      P.gun.position.copy(GUN_POS);
      P.gun.rotation.y = 0; P.gun.rotation.z = 0;
      let freeL: THREE.Vector3 | null = null;
      if (knife) {
        P.gun.position.x += .13;
        if (a.slash > 0 && a.slashV >= 0) {
          // the same swing the attacker sees in first person, scaled to arm's length, the torso following
          swingPose(1 - a.slash / KNIFE_SWING_TIME, KNIFE_SWINGS[a.slashV].keys, KV);
          P.gun.position.x += KV[0] * 1.3; P.gun.position.y += KV[1] * 1.3; P.gun.position.z += KV[2] * 1.2;
          P.gun.rotation.x += KV[3]; P.gun.rotation.y += KV[4]; P.gun.rotation.z += KV[5];
          P.spine.rotation.y += KV[4] * 0.45;
        }
        // the free hand pumps while running and reaches out for balance on slides and walls
        if (state === MoveState.Ground && moving) freeL = FREE_L.set(-0.27, 0.06 + 0.1 * run * Math.max(0, Math.sin(ph)), 0.02 - 0.26 * run * Math.sin(ph));
        else if (state === MoveState.Slide) freeL = FREE_L.set(-0.5, 0.05, 0.12);
        else if (state === MoveState.WallRun) freeL = FREE_L.set(-0.42, 0.35, -0.1);
        else if (state === MoveState.Air) freeL = FREE_L.set(-0.4, 0.25, 0.05);
        if (freeL) a.freeL = (a.freeL ?? new THREE.Vector3().copy(DOWN_L)).lerp(freeL, Math.min(1, dt * 14));
        else if (a.freeL) a.freeL.lerp(DOWN_L, Math.min(1, dt * 10));
        freeL = a.freeL ?? null;
      }
      if (E && wL > 0 && a.move?.plant) {
        // Solve in the posed spine frame so the palm stays on the same spot
        // while the shoulder crosses the rail. Ease off before full extension.
        const target = P.spine.worldToLocal(_t.copy(a.move.plant));
        const reach = target.distanceTo(P.shL.position);
        E.hL.lerp(target, 1 - ss(reach, .58, 1.3));
      }
      poseArms(P, !!a.pistol, E, armR, knife, wL, freeL);
    }
    // Stow the held model whenever the right hand leaves it, including two-handed plants.
    if (a.gunModel) a.gunModel.visible = armR < .35;
    ease(P.hipL, 'x', thighL, kd(Math.min(1, dt * 20))); ease(P.hipR, 'x', thighR, kd(Math.min(1, dt * 20)));
    ease(P.kneeL, 'x', kneeL, kd(Math.min(1, dt * 20))); ease(P.kneeR, 'x', kneeR, kd(Math.min(1, dt * 20)));
    // with the thigh level, a knee turn about its z folds the shin sideways (left knee +z, right -z)
    P.kneeL.rotation.z = a.rest.kneeLZ + (E ? E.foldL * w : 0);
    P.kneeR.rotation.z = a.rest.kneeRZ - (E ? E.foldR * w : 0);
    if (a.dummy) { P.hips.rotation.set(0, 0, 0); P.spine.rotation.set(0, 0, 0); for (const j of [P.hipL, P.hipR, P.kneeL, P.kneeR]) j.rotation.x = 0; }
    return emoting ? w : 0;
  }

  private release(a: Avatar) {
    if (a.run) this.fx.end(a.run);
    if (a.slashTrail) this.fx.dropTrail(a.slashTrail);
    this.group.remove(a.root);
    a.accent.dispose();
    a.bodyMats.forEach(m => m.dispose());
    a.label?.material.map?.dispose();
    a.label?.material.dispose();
  }

  clear() { for (const a of this.avatars.values()) this.release(a); this.avatars.clear(); }
}
