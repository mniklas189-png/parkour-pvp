import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Trail } from './trail';
import { audio } from '../audio/audio';
import { ss, bell } from './anim';
import { EmotePose, ROBOT_BEATS, JUGGLE_THROWS, JUGGLE_CATCHES } from './emotes';
import { bladeFinish } from '@vr/shared';
import { applyBlade, applyFluxSkin } from './flux';
import { tpWeaponIfReady } from './models';

/**
 * Emote effects: sparks, confetti, floor shockwaves, light pillars, light trails and per-emote
 * props (hard-light throne, orbiting orbs, the juggled knife). Pooled; nothing allocates per frame.
 * Everything is driven by the emote clock, so all players see the same show at the same moment.
 */
const MAX_SPARKS = 480, MAX_BITS = 360, MAX_RINGS = 14, MAX_PILLARS = 4;
const CONFETTI = ['#ff4f7b', '#ffd23f', '#3fd0ff', '#7dff6a', '#b06bff', '#ff8a3d', '#ffffff'].map((c) => new THREE.Color(c));
const EMBER = new THREE.Color('#ff6a1f'), WHITE = new THREE.Color('#ffffff'), DUST = new THREE.Color('#8d8a83');

function canvasTex(size: number, draw: (x: CanvasRenderingContext2D, s: number) => void) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const signTex = canvasTex(128, x => {
  x.shadowColor = '#ff2387'; x.shadowBlur = 12;
  x.strokeStyle = '#ff3286'; x.lineWidth = 28;
  x.beginPath(); x.moveTo(46, 19); x.lineTo(46, 94); x.lineTo(101, 94); x.stroke();
  x.strokeStyle = '#fff5a8'; x.lineWidth = 14; x.stroke();
});
const glowTex = canvasTex(64, (x, s) => {
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
});
const ringTex = canvasTex(128, (x, s) => {
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.62, 'rgba(255,255,255,0)'); g.addColorStop(0.86, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.93, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
});
const beamTex = (() => {
  const c = document.createElement('canvas'); c.width = 4; c.height = 128;
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 128, 0, 0);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 4, 128);
  return new THREE.CanvasTexture(c);
})();
const flatPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), camQ = new THREE.Quaternion();
const sv = new THREE.Vector3(), pv = new THREE.Vector3(), av = new THREE.Vector3(), bv = new THREE.Vector3(), dirV = new THREE.Vector3();
const c3 = new THREE.Color();

/** Instanced particles: additive camera-facing glows, or spinning confetti quads. */
class Particles {
  readonly mesh: THREE.InstancedMesh;
  private pos: Float32Array; private vel: Float32Array; private rgb: Float32Array; private axis: Float32Array;
  private age: Float32Array; private life: Float32Array; private size: Float32Array; private spin: Float32Array; private grav: Float32Array; private drag: Float32Array;
  private idx = 0;
  private busyUntil = 0;
  private clock = 0;

  constructor(private n: number, private glow: boolean) {
    const mat = glow
      ? new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
      : new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(glow ? new THREE.PlaneGeometry(1, 1) : new THREE.PlaneGeometry(1, 0.62), mat, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
    for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, m4.makeScale(0, 0, 0));
    this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.rgb = new Float32Array(n * 3); this.axis = new Float32Array(n * 3);
    this.age = new Float32Array(n).fill(1); this.life = new Float32Array(n).fill(1); this.size = new Float32Array(n);
    this.spin = new Float32Array(n); this.grav = new Float32Array(n); this.drag = new Float32Array(n);
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: THREE.Color, life: number, size: number, grav = 0, drag = 0, spin = 0) {
    const i = this.idx; this.idx = (i + 1) % this.n;
    const o = i * 3;
    this.pos[o] = x; this.pos[o + 1] = y; this.pos[o + 2] = z;
    this.vel[o] = vx; this.vel[o + 1] = vy; this.vel[o + 2] = vz;
    this.rgb[o] = color.r; this.rgb[o + 1] = color.g; this.rgb[o + 2] = color.b;
    av.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    this.axis[o] = av.x; this.axis[o + 1] = av.y; this.axis[o + 2] = av.z;
    this.age[i] = 0; this.life[i] = life; this.size[i] = size; this.grav[i] = grav; this.drag[i] = drag; this.spin[i] = spin;
    this.busyUntil = Math.max(this.busyUntil, this.clock + life);
    this.mesh.visible = true;
  }

  update(dt: number, camQ: THREE.Quaternion) {
    if (!this.mesh.visible) return;
    this.clock += dt;
    if (this.clock > this.busyUntil + 0.1) {
      this.mesh.visible = false;
      this.age.set(this.life);
      return;
    }
    const col = this.mesh.instanceColor!;
    for (let i = 0; i < this.n; i++) {
      const o = i * 3;
      if (this.age[i] >= this.life[i]) { this.mesh.setMatrixAt(i, m4.makeScale(0, 0, 0)); continue; }
      const a = (this.age[i] += dt);
      const k = Math.max(0, 1 - a / this.life[i]);
      const dk = Math.exp(-this.drag[i] * dt);
      this.vel[o] *= dk; this.vel[o + 2] *= dk;
      this.vel[o + 1] = this.vel[o + 1] * dk + this.grav[i] * dt;
      this.pos[o] += this.vel[o] * dt; this.pos[o + 1] += this.vel[o + 1] * dt; this.pos[o + 2] += this.vel[o + 2] * dt;
      pv.set(this.pos[o], this.pos[o + 1], this.pos[o + 2]);
      if (this.glow) {
        const s = this.size[i] * (0.4 + 0.6 * k);
        m4.compose(pv, camQ, sv.set(s, s, s));
        const f = k * k;
        col.setXYZ(i, this.rgb[o] * f, this.rgb[o + 1] * f, this.rgb[o + 2] * f);
      } else {
        // confetti flutters: sideways sway while it tumbles down
        pv.x += Math.sin(a * 7 + i) * 0.04; pv.z += Math.cos(a * 6 + i * 1.3) * 0.04;
        q.setFromAxisAngle(av.set(this.axis[o], this.axis[o + 1], this.axis[o + 2]), this.spin[i] * a);
        const s = this.size[i] * Math.min(1, k * 5);
        m4.compose(pv, q, sv.set(s, s, s));
        col.setXYZ(i, this.rgb[o], this.rgb[o + 1], this.rgb[o + 2]);
      }
      this.mesh.setMatrixAt(i, m4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    col.needsUpdate = true;
  }
}

interface Ring { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number; life: number; r0: number; r1: number; o: number }
interface Pillar { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number; life: number; h: number; r: number }

// ---------------------------------------------------------------- throne (hard-light, built once)
let throneGeo: { edges: THREE.BufferGeometry; faces: THREE.BufferGeometry } | null = null;
function throneGeometry() {
  if (throneGeo) return throneGeo;
  // [x, y, z, w, h, d]; the back of the chair is toward +Z (behind the sitter)
  const boxes = [
    [0, 0.44, 0.12, 0.62, 0.08, 0.56], [0, 1.05, 0.43, 0.64, 1.2, 0.07], [0, 1.72, 0.43, 0.3, 0.16, 0.07],
    [0.27, 1.72, 0.43, 0.08, 0.22, 0.07], [-0.27, 1.72, 0.43, 0.08, 0.22, 0.07],
    [0.37, 0.68, 0.12, 0.08, 0.06, 0.58], [-0.37, 0.68, 0.12, 0.08, 0.06, 0.58],
    [0.37, 0.56, -0.12, 0.06, 0.2, 0.06], [-0.37, 0.56, -0.12, 0.06, 0.2, 0.06],
    [0.27, 0.2, -0.12, 0.06, 0.4, 0.06], [-0.27, 0.2, -0.12, 0.06, 0.4, 0.06], [0.27, 0.2, 0.36, 0.06, 0.4, 0.06], [-0.27, 0.2, 0.36, 0.06, 0.4, 0.06],
  ];
  const faces: THREE.BufferGeometry[] = [], edges: THREE.BufferGeometry[] = [];
  for (const [x, y, z, w, h, d] of boxes) {
    const b = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    edges.push(new THREE.EdgesGeometry(b));
    faces.push(b.deleteAttribute('uv').deleteAttribute('normal'));
  }
  throneGeo = { edges: mergeGeometries(edges)!, faces: mergeGeometries(faces)! };
  return throneGeo;
}

/** Per-avatar state of one emote performance. */
export interface EmoteRun {
  id: string;
  prevT: number;
  trails: Trail[];
  disposables: THREE.Material[];
  props: THREE.Object3D[];
  knife?: THREE.Object3D;
  aura?: THREE.Mesh;
  orbs?: THREE.Sprite[];
  throne?: THREE.Group;
  sign?: THREE.Sprite;
  /** Visor flash (robot beats). */
  flash: number;
}

/** What the effects need from the avatar this frame (world positions are current). */
export interface EmoteCtx {
  knifeSkin?: string;
  blade?: string;
  root: THREE.Object3D;
  spine: THREE.Object3D;
  color: THREE.Color;
  t: number;
  dt: number;
  w: number;
  pose: EmotePose;
  feet: THREE.Vector3;
  handR: THREE.Vector3;
  handL: THREE.Vector3;
  head: THREE.Vector3;
}

export class EmoteFx {
  readonly group = new THREE.Group();
  private sparks = new Particles(MAX_SPARKS, true);
  private bits = new Particles(MAX_BITS, false);
  private rings: Ring[] = [];
  private ringIdx = 0;
  private pillars: Pillar[] = [];
  private pillarIdx = 0;
  private trails = new Set<Trail>();

  muted = false;
  constructor() {
    this.group.name = 'emote-fx';
    this.group.add(this.sparks.mesh, this.bits.mesh);
    for (let i = 0; i < MAX_RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0 });
      const mesh = new THREE.Mesh(flatPlane, mat);
      mesh.visible = false; mesh.renderOrder = 4; mesh.frustumCulled = false;
      this.group.add(mesh);
      this.rings.push({ mesh, mat, t: 1, life: 1, r0: 0, r1: 0, o: 0 });
    }
    const beam = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true).translate(0, 0.5, 0);
    for (let i = 0; i < MAX_PILLARS; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, opacity: 0 });
      const mesh = new THREE.Mesh(beam, mat);
      mesh.visible = false; mesh.frustumCulled = false;
      this.group.add(mesh);
      this.pillars.push({ mesh, mat, t: 1, life: 1, h: 1, r: 1 });
    }
  }

  /** Release match-owned buffers. Effect textures and the flat ring plane are shared. */
  dispose() {
    for (const { mesh } of [this.sparks, this.bits]) {
      mesh.dispose();
      mesh.geometry.dispose();
      for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) mat.dispose();
    }
    for (const ring of this.rings) ring.mat.dispose();
    for (const pillar of this.pillars) pillar.mat.dispose();
    this.pillars[0]?.mesh.geometry.dispose();
    for (const trail of this.trails) trail.dispose();
    this.trails.clear();
    this.group.clear();
  }

  // ---------------------------------------------------------------- primitives
  spark(p: THREE.Vector3, vx: number, vy: number, vz: number, color: THREE.Color, life: number, size: number, grav = 0, drag = 0) {
    this.sparks.emit(p.x, p.y, p.z, vx, vy, vz, color, life, size, grav, drag);
  }
  /** Radial spark burst (upward-biased by `up`). */
  burst(p: THREE.Vector3, n: number, color: THREE.Color, speed: number, up = 0.4, life = 0.7, size = 0.12, grav = -9) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, e = (Math.random() * 2 - 1) * (1 - up) + up;
      const h = Math.sqrt(Math.max(0, 1 - e * e)), s = speed * (0.4 + Math.random() * 0.6);
      this.sparks.emit(p.x, p.y, p.z, Math.cos(a) * h * s, e * s, Math.sin(a) * h * s, color, life * (0.6 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.8), grav, 1.5);
    }
  }
  /** Confetti cannon pointed along `dir`. */
  confetti(p: THREE.Vector3, dir: THREE.Vector3, n: number, speed: number, cone = 0.5) {
    for (let i = 0; i < n; i++) {
      const c = CONFETTI[(Math.random() * CONFETTI.length) | 0];
      const s = speed * (0.55 + Math.random() * 0.6);
      this.bits.emit(p.x, p.y, p.z, (dir.x + (Math.random() - 0.5) * cone * 2) * s, (dir.y + (Math.random() - 0.5) * cone) * s, (dir.z + (Math.random() - 0.5) * cone * 2) * s,
        c, 1.8 + Math.random() * 1.2, 0.06 + Math.random() * 0.04, -6, 2.6, 6 + Math.random() * 10);
    }
  }
  ring(p: THREE.Vector3, color: THREE.Color, r0: number, r1: number, life: number, opacity = 1) {
    const r = this.rings[this.ringIdx]; this.ringIdx = (this.ringIdx + 1) % MAX_RINGS;
    r.mesh.position.set(p.x, p.y + 0.04, p.z);
    r.mat.color.copy(color);
    r.t = 0; r.life = life; r.r0 = r0; r.r1 = r1; r.o = opacity;
    r.mesh.visible = true;
  }
  pillar(p: THREE.Vector3, color: THREE.Color, h: number, r: number, life: number) {
    const pl = this.pillars[this.pillarIdx]; this.pillarIdx = (this.pillarIdx + 1) % MAX_PILLARS;
    pl.mesh.position.copy(p);
    pl.mat.color.copy(color);
    pl.t = 0; pl.life = life; pl.h = h; pl.r = r;
    pl.mesh.visible = true;
  }
  trail(life: number, color: THREE.ColorRepresentation, max = 40): Trail {
    const t = new Trail(max, life, color);
    this.trails.add(t);
    this.group.add(t.mesh);
    return t;
  }
  /** Stop feeding a trail: it fades out, then is disposed. */
  dropTrail(t: Trail) { (t as Trail & { dropped?: boolean }).dropped = true; }

  update(dt: number, camera: THREE.Camera) {
    camera.getWorldQuaternion(camQ);
    this.sparks.update(dt, camQ);
    this.bits.update(dt, camQ);
    for (const r of this.rings) {
      if (!r.mesh.visible) continue;
      r.t += dt;
      const k = r.t / r.life;
      if (k >= 1) { r.mesh.visible = false; continue; }
      const e = 1 - (1 - k) * (1 - k);
      const s = (r.r0 + (r.r1 - r.r0) * e) * 2;
      r.mesh.scale.set(s, 1, s);
      r.mat.opacity = r.o * (1 - k) * (1 - k);
    }
    for (const p of this.pillars) {
      if (!p.mesh.visible) continue;
      p.t += dt;
      const k = p.t / p.life;
      if (k >= 1) { p.mesh.visible = false; continue; }
      const w = p.r * (0.35 + 0.65 * Math.min(1, k * 6)) * (1 - 0.6 * k);
      p.mesh.scale.set(w, p.h * Math.min(1, k * 5), w);
      p.mat.opacity = Math.min(1, (1 - k) * 1.6);
    }
    for (const t of this.trails) {
      t.update(dt);
      if ((t as Trail & { dropped?: boolean }).dropped && !t.active) { this.group.remove(t.mesh); t.dispose(); this.trails.delete(t); }
    }
  }

  // ---------------------------------------------------------------- emote performances
  start(id: string): EmoteRun { return { id, prevT: -1, trails: [], disposables: [], props: [], flash: 0 }; }

  end(run: EmoteRun) {
    for (const t of run.trails) this.dropTrail(t);
    for (const p of run.props) p.removeFromParent();
    for (const m of run.disposables) m.dispose();
    run.trails.length = run.props.length = run.disposables.length = 0;
    run.knife = run.aura = run.orbs = run.throne = undefined;
  }

  private aura(run: EmoteRun, c: EmoteCtx) {
    if (!run.aura) {
      const mat = new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0 });
      run.aura = new THREE.Mesh(flatPlane, mat);
      run.aura.position.y = 0.05;
      run.aura.renderOrder = 4;
      c.root.add(run.aura);
      run.props.push(run.aura); run.disposables.push(mat);
    }
    (run.aura.material as THREE.MeshBasicMaterial).color.copy(c.color);
    return run.aura;
  }

  /** Advance one avatar's emote effects (called after its pose is applied). */
  drive(run: EmoteRun, c: EmoteCtx) {
    const t = c.t, prev = run.prevT < 0 ? t - 1e-4 : run.prevT;
    run.prevT = t;
    const at = (k: number) => prev < k && t >= k;
    const col = c.color, f = c.feet;
    run.flash = Math.max(0, run.flash - c.dt);
    const say = (id: string, vol = 0.8, rate = 1, p = f) => !this.muted && audio.play3d(id, p.x, p.y + 1, p.z, vol, rate, 5);
    switch (run.id) {
      case 'loser':
      case 'shuffle':
      case 'disco':
      case 'dab': {
        if (run.id === 'loser') {
          if (!run.sign) {
            const mat = new THREE.SpriteMaterial({ map: signTex, toneMapped: false, transparent: true, depthWrite: false });
            run.sign = new THREE.Sprite(mat);
            c.spine.add(run.sign); run.props.push(run.sign); run.disposables.push(mat);
          }
          run.sign.position.copy(c.pose.hR).add(sv.set(.05, .2, -.09));
          run.sign.scale.setScalar(c.w * (.52 + .04 * Math.sin(4 * Math.PI * t)));
        }
        const beat = Math.floor(t * 2);
        if (at(beat * .5 + .18)) {
          const tint = CONFETTI[beat % CONFETTI.length];
          say('emote_beat', .45, beat % 2 ? 1.33 : .9);
          this.ring(f, tint, .12, 1.15, .46, .74);
          const origin = run.id === 'shuffle' ? f : run.id === 'dab' && beat % 2 ? c.handL : c.handR;
          this.burst(origin, 14, tint, 2.6, .48, .24, .08);
          if (run.id === 'disco' && beat % 2 === 0) this.confetti(c.handR, dirV.set(0, 1, 0), 28, 4, .9);
        }
        break;
      }
      case 'backflip': {
        if (!run.trails.length) run.trails.push(this.trail(0.32, col, 48));
        if (at(0.4)) { say('emote_whoosh', 0.8, 0.9); this.ring(f, DUST, 0.2, 1.3, 0.45, 0.7); }
        if (t > 0.45 && t < 1.1) run.trails[0].push(c.head, pv.copy(c.head).lerp(bv.set(f.x, f.y + c.pose.lift + 0.95, f.z), 0.35));
        if (at(1.12)) {
          say('land', 0.9, 0.8);
          this.ring(f, DUST, 0.3, 2.2, 0.6, 0.9);
          this.ring(f, col, 0.2, 1.6, 0.4, 0.8);
          for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; this.spark(pv.set(f.x + Math.cos(a) * 0.3, f.y + 0.1, f.z + Math.sin(a) * 0.3), Math.cos(a) * 2.5, 0.6, Math.sin(a) * 2.5, DUST, 0.6, 0.35, 0, 2.5); }
          this.burst(pv.set(f.x, f.y + 0.2, f.z), 18, col, 4, 0.5, 0.5, 0.1);
        }
        break;
      }
      case 'powerup': {
        const aura = this.aura(run, c);
        const charge = ss(t, 0.3, 1.7) * (1 - ss(t, 1.7, 1.8));
        const after = ss(t, 1.7, 1.8) * (1 - ss(t, 2.2, 3.0));
        const s = 1.2 + 1.4 * charge + 2.2 * after + 0.15 * Math.sin(t * 20) * charge;
        aura.scale.set(s, 1, s);
        (aura.material as THREE.MeshBasicMaterial).opacity = (0.35 + 0.5 * charge + 0.9 * after) * c.w;
        if (at(0.3)) say('emote_charge', 0.9);
        if (t > 0.35 && t < 1.7) {
          // energy streams in toward the chest
          const n = Math.random() < c.dt * 60 ? 2 : 1;
          for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2, e = Math.random() * 1.2 - 0.3, r = 1.3 + Math.random() * 0.4;
            const ox = Math.cos(a) * r, oy = e, oz = Math.sin(a) * r;
            this.spark(pv.set(f.x + ox, f.y + 1.1 + oy, f.z + oz), -ox * 2.6, -oy * 2.6, -oz * 2.6, col, 0.38, 0.12);
          }
        }
        if (at(1.7)) {
          say('emote_boom', 1);
          this.ring(f, col, 0.4, 7, 0.75, 1);
          this.ring(f, WHITE, 0.2, 4, 0.45, 0.8);
          this.pillar(f, col, 9, 0.7, 0.8);
          this.burst(pv.set(f.x, f.y + 1.1, f.z), 70, col, 10, 0.55, 0.9, 0.16, -10);
          this.burst(pv.set(f.x, f.y + 1.1, f.z), 25, WHITE, 6, 0.3, 0.5, 0.1, -6);
        }
        if (t > 1.75 && t < 2.8 && Math.random() < c.dt * 25) {
          const a = Math.random() * Math.PI * 2, r = Math.random() * 0.6;
          this.spark(pv.set(f.x + Math.cos(a) * r, f.y + 0.1, f.z + Math.sin(a) * r), 0, 1.8 + Math.random() * 1.5, 0, col, 1.0, 0.1, 0, 0.5);
        }
        break;
      }
      case 'robot':
        for (let i = 0; i < ROBOT_BEATS.length; i++) {
          if (!at(ROBOT_BEATS[i])) continue;
          say('emote_beat', 0.75, i % 2 ? 1.5 : 1);
          this.ring(f, col, 0.35, i % 4 === 3 ? 2.2 : 1.3, 0.35, 0.8);
          run.flash = 0.09;
        }
        break;
      case 'juggle': {
        if (!run.knife) {
          const src = tpWeaponIfReady('knife');
          const body = src?.getObjectByName('body');
          if (body) {
            const k = new THREE.Group();
            k.add(body.clone(true));
            applyBlade(k, c.blade);
            applyFluxSkin(k, c.knifeSkin);
            c.spine.add(k);
            run.knife = k; run.props.push(k);
          }
          run.trails.push(this.trail(0.22, bladeFinish(c.blade,c.knifeSkin).colors[2], 40));
        }
        const p = c.pose.knife;
        if (run.knife) {
          run.knife.visible = !!p && c.w > 0.35;
          if (p) { run.knife.position.copy(p); run.knife.rotation.set(c.pose.knifeSpin, 0, 0); }
        }
        for (const k of JUGGLE_THROWS) if (at(k)) say('emote_whoosh', 0.6, 1.5, c.handR);
        for (const k of JUGGLE_CATCHES) if (at(k)) say('emote_catch', 0.7, 1, c.handR);
        const airborne = JUGGLE_THROWS.some((a, i) => t > a && t < JUGGLE_CATCHES[i]) || (t > 2.8 && t < 3.1);
        if (run.knife && airborne) {
          run.knife.updateMatrixWorld(true);
          const body = run.knife.children[0];
          run.trails[0].push(body.localToWorld(pv.set(-0.027, 0.377, 0)), body.localToWorld(av.set(-0.005, 0.18, 0)));
        }
        if (at(3.0) && run.knife) { run.knife.children[0].localToWorld(pv.set(-0.027, 0.377, 0)); this.burst(pv, 14, run.trails[0].color, 2.5, 0.2, 0.4, 0.08, 0); }
        break;
      }
      case 'zen': {
        const aura = this.aura(run, c);
        const on = ss(t, 0.1, 0.9) * (1 - ss(t, 4.2, 4.9));
        const s = 1.6 + 0.2 * Math.sin(t * 2.4);
        aura.scale.set(s, 1, s);
        (aura.material as THREE.MeshBasicMaterial).opacity = 0.75 * on * c.w;
        if (!run.orbs) {
          run.orbs = [];
          for (let i = 0; i < 4; i++) {
            const mat = new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
            const o = new THREE.Sprite(mat);
            c.root.add(o);
            run.orbs.push(o); run.props.push(o); run.disposables.push(mat);
          }
        }
        for (let i = 0; i < run.orbs.length; i++) {
          const o = run.orbs[i], a = t * 2.2 + (i * Math.PI) / 2;
          o.position.set(Math.cos(a) * 0.75, c.pose.lift + 0.95 + 0.15 * Math.sin(t * 3 + i * 1.7), Math.sin(a) * 0.75);
          const sc = 0.32 * on;
          o.scale.set(sc, sc, sc);
          (o.material as THREE.SpriteMaterial).opacity = on * c.w;
        }
        if (at(0.2)) say('emote_chime', 0.8);
        if (at(2.6)) say('emote_chime', 0.7, 1.26);
        if (on > 0.3 && Math.random() < c.dt * 14) {
          const a = Math.random() * Math.PI * 2;
          this.spark(pv.set(f.x + Math.cos(a) * 0.65, f.y + 0.05, f.z + Math.sin(a) * 0.65), 0, 0.7 + Math.random() * 0.6, 0, col, 1.4, 0.09);
        }
        break;
      }
      case 'spin': {
        if (!run.trails.length) run.trails.push(this.trail(0.28, col, 44), this.trail(0.28, col, 44));
        if (t > 0.42 && t < 1.95) {
          run.trails[0].push(c.handR, pv.copy(c.handR).setY(c.handR.y + 0.14));
          run.trails[1].push(c.handL, av.copy(c.handL).setY(c.handL.y + 0.14));
          if (Math.random() < c.dt * 40) {
            const a = Math.random() * Math.PI * 2;
            this.spark(pv.set(f.x + Math.cos(a) * 0.5, f.y + 0.08, f.z + Math.sin(a) * 0.5), -Math.sin(a) * 3, 0.4, Math.cos(a) * 3, DUST, 0.5, 0.25, 0, 1.5);
          }
        }
        if (at(0.42)) say('emote_whoosh', 0.7, 0.9);
        if (at(0.9)) say('emote_whoosh', 0.7, 1.15);
        if (at(1.4)) say('emote_whoosh', 0.7, 1.4);
        if (at(1.95)) {
          say('emote_boom', 0.55, 1.4);
          this.ring(f, col, 0.3, 3.5, 0.5, 1);
          this.burst(pv.set(f.x, f.y + 0.3, f.z), 30, col, 5, 0.3, 0.5, 0.1);
        }
        break;
      }
      case 'hype': {
        const pop = (p: THREE.Vector3, n: number) => this.confetti(p, dirV.set(0, 1, 0), n, 5.5, 0.6);
        if (at(0.32)) { say('emote_pop', 0.9); pop(c.handR, 40); pop(c.handL, 40); }
        if (at(1.0)) { say('emote_pop', 0.9, 1.15); pop(c.handR, 50); pop(c.handL, 50); }
        if (at(1.7)) { say('emote_pop', 1, 0.85); this.confetti(pv.copy(c.head).setY(c.head.y + 0.4), dirV.set(0, 1, 0), 90, 6.5, 1.1); this.burst(pv, 20, WHITE, 4, 0.6, 0.4, 0.1); }
        if (at(0.7)) say('land', 0.4, 1.1);
        if (at(1.5)) say('land', 0.5, 1);
        break;
      }
      case 'throne': {
        if (!run.throne) {
          const g = throneGeometry();
          const lineMat = new THREE.LineBasicMaterial({ color: col, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
          const faceMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
          const th = new THREE.Group();
          th.add(new THREE.LineSegments(g.edges, lineMat), new THREE.Mesh(g.faces, faceMat));
          c.root.add(th);
          run.throne = th; run.props.push(th); run.disposables.push(lineMat, faceMat);
        }
        const build = ss(t, 0, 0.7) * (1 - ss(t, 4.8, 5.5));
        run.throne.scale.set(1, Math.max(0.01, build), 1);
        const mats = run.throne.children.map((o) => (o as THREE.Mesh).material as THREE.Material & { opacity: number; color: THREE.Color });
        const glint = 1 + 0.6 * bell(t, 0.5, 0.9);
        mats[0].opacity = Math.min(1, build * 1.3) * c.w;
        mats[0].color.copy(c3.copy(col).multiplyScalar(glint));
        mats[1].opacity = 0.14 * build * c.w;
        mats[1].color.copy(col);
        if (at(0.02)) say('emote_shimmer', 0.8);
        if (at(4.8)) say('emote_shimmer', 0.6, 0.8);
        if ((t < 0.7 || (t > 4.8 && t < 5.5)) && Math.random() < c.dt * 40) {
          pv.set((Math.random() - 0.5) * 0.7, Math.random() * 1.7 * build, 0.1 + Math.random() * 0.35);
          c.root.localToWorld(pv);
          this.spark(pv, 0, 0.6, 0, col, 0.5, 0.08);
        }
        break;
      }
    }
  }
}
