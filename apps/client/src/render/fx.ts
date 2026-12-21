import * as THREE from 'three';

/**
 * Pooled combat effects: tracers, impact sparks/dust, bullet decals, muzzle flashes.
 * Everything is preallocated (instanced meshes / point buffers) — no allocations while firing.
 */
const MAX_TRACERS = 64;
const MAX_PARTICLES = 600;
const MAX_DECALS = 96;
/** Bullet holes stay this long, then shrink away. */
const DECAL_LIFE = 6;
/** Tracers are short streaks: fast, short-lived and capped in length so they never linger across the sky. */
const TRACER_SPEED_LOCAL = 900;
const TRACER_SPEED_REMOTE = 650;
const TRACER_MAX_LIFE = 0.22;
const MAX_FLASHES = 16;

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), d = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, 1);
const col = new THREE.Color();

export class Effects {
  readonly group = new THREE.Group();
  private tracers: THREE.InstancedMesh;
  private tracerLife = new Float32Array(MAX_TRACERS);
  private tracerData: { a: THREE.Vector3; b: THREE.Vector3; t: number; len: number; speed: number; head: boolean; age: number }[] = [];
  private decalBorn = new Float32Array(MAX_DECALS).fill(-1);
  private decalM = Array.from({ length: MAX_DECALS }, () => new THREE.Matrix4());
  private clock = 0;
  private tracerIdx = 0;
  private points: THREE.Points;
  private pPos: Float32Array; private pVel: Float32Array; private pLife: Float32Array; private pCol: Float32Array; private pMaxLife: Float32Array;
  private pIdx = 0;
  private decals: THREE.InstancedMesh;
  private decalIdx = 0;
  private flashes: THREE.InstancedMesh;
  private flashLife = new Float32Array(MAX_FLASHES);
  private flashIdx = 0;
  readonly light = new THREE.PointLight(0xffc27a, 0, 9, 2);
  private lightT = 0;
  density = 1;

  constructor() {
    this.group.name = 'fx';
    // tracers: unit-length box along +Z, scaled per instance
    const tg = new THREE.BoxGeometry(0.025, 0.025, 1).translate(0, 0, 0.5);
    const tm = new THREE.MeshBasicMaterial({ color: 0xffe2a8, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.tracers = new THREE.InstancedMesh(tg, tm, MAX_TRACERS);
    this.tracers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.tracers.frustumCulled = false;
    this.tracers.count = MAX_TRACERS;
    for (let i = 0; i < MAX_TRACERS; i++) { this.tracers.setMatrixAt(i, m4.makeScale(0, 0, 0)); this.tracerData.push({ a: new THREE.Vector3(), b: new THREE.Vector3(), t: 0, len: 0, speed: 0, head: false, age: 0 }); }
    this.tracers.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_TRACERS * 3).fill(1), 3);
    this.group.add(this.tracers);

    // particles
    this.pPos = new Float32Array(MAX_PARTICLES * 3).fill(-9999);
    this.pVel = new Float32Array(MAX_PARTICLES * 3);
    this.pLife = new Float32Array(MAX_PARTICLES);
    this.pMaxLife = new Float32Array(MAX_PARTICLES).fill(1);
    this.pCol = new Float32Array(MAX_PARTICLES * 3);
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3).setUsage(THREE.DynamicDrawUsage));
    pg.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3).setUsage(THREE.DynamicDrawUsage));
    const pm = new THREE.PointsMaterial({ size: 0.07, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.points = new THREE.Points(pg, pm);
    this.points.frustumCulled = false;
    this.group.add(this.points);

    // decals
    const dg = new THREE.PlaneGeometry(0.09, 0.09);
    const dc = document.createElement('canvas'); dc.width = dc.height = 64;
    const ctx = dc.getContext('2d')!;
    const grd = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grd.addColorStop(0, 'rgba(10,10,10,1)'); grd.addColorStop(0.35, 'rgba(25,25,25,0.9)'); grd.addColorStop(1, 'rgba(40,40,40,0)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, 64, 64);
    const dm = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(dc), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.decals = new THREE.InstancedMesh(dg, dm, MAX_DECALS);
    this.decals.frustumCulled = false;
    for (let i = 0; i < MAX_DECALS; i++) this.decals.setMatrixAt(i, m4.makeScale(0, 0, 0));
    this.group.add(this.decals);

    // world muzzle flashes (remote players)
    const fc = document.createElement('canvas'); fc.width = fc.height = 64;
    const fx = fc.getContext('2d')!;
    const fg = fx.createRadialGradient(32, 32, 1, 32, 32, 30);
    fg.addColorStop(0, 'rgba(255,250,220,1)'); fg.addColorStop(0.3, 'rgba(255,190,90,0.8)'); fg.addColorStop(1, 'rgba(255,120,30,0)');
    fx.fillStyle = fg; fx.fillRect(0, 0, 64, 64);
    const fm = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(fc), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.flashes = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.5, 0.5), fm, MAX_FLASHES);
    this.flashes.frustumCulled = false;
    for (let i = 0; i < MAX_FLASHES; i++) this.flashes.setMatrixAt(i, m4.makeScale(0, 0, 0));
    this.group.add(this.flashes);
    this.group.add(this.light);
  }

  tracer(from: THREE.Vector3, to: THREE.Vector3, local: boolean) {
    const i = this.tracerIdx++ % MAX_TRACERS;
    const t = this.tracerData[i];
    t.a.copy(from); t.b.copy(to);
    t.len = Math.min(from.distanceTo(to), (local ? TRACER_SPEED_LOCAL : TRACER_SPEED_REMOTE) * TRACER_MAX_LIFE);
    if (t.len < from.distanceTo(to)) t.b.copy(to).sub(from).setLength(t.len).add(from);
    t.t = 0;
    t.age = 0;
    t.speed = local ? TRACER_SPEED_LOCAL : TRACER_SPEED_REMOTE;
    this.tracerLife[i] = 1;
  }

  /** A short upward spray for gates and chest lids. Shares the existing particle pool. */
  burst(x: number, y: number, z: number, color: string, count: number, radius = .5) {
    col.set(color);
    for (let k = 0; k < count * this.density; k++) {
      const i = this.pIdx++ % MAX_PARTICLES, n = i * 3;
      const a = Math.random() * Math.PI * 2, speed = 1 + Math.random() * 2.4;
      this.pPos[n] = x + radius * Math.cos(a);
      this.pPos[n+1] = y + Math.random() * .24;
      this.pPos[n+2] = z + radius * Math.sin(a);
      this.pVel[n] = speed * Math.cos(a);
      this.pVel[n+1] = 2 + Math.random() * 4.2;
      this.pVel[n+2] = speed * Math.sin(a);
      this.pLife[i] = this.pMaxLife[i] = .34 + Math.random() * .44;
      this.pCol[n] = col.r; this.pCol[n+1] = col.g; this.pCol[n+2] = col.b;
    }
  }

  impact(at: THREE.Vector3, normal: THREE.Vector3, kind: 'world' | 'player' | 'head', decal = true) {
    const n = Math.round((kind === 'world' ? 7 : 10) * this.density);
    for (let k = 0; k < n; k++) {
      const i = this.pIdx++ % MAX_PARTICLES;
      this.pPos[i * 3] = at.x + normal.x * 0.03; this.pPos[i * 3 + 1] = at.y + normal.y * 0.03; this.pPos[i * 3 + 2] = at.z + normal.z * 0.03;
      const sp = kind === 'world' ? 3 + Math.random() * 4 : 2 + Math.random() * 3;
      this.pVel[i * 3] = (normal.x + (Math.random() - 0.5) * 1.4) * sp;
      this.pVel[i * 3 + 1] = (normal.y + (Math.random() - 0.3) * 1.4) * sp;
      this.pVel[i * 3 + 2] = (normal.z + (Math.random() - 0.5) * 1.4) * sp;
      const life = 0.18 + Math.random() * 0.25;
      this.pLife[i] = life; this.pMaxLife[i] = life;
      if (kind === 'world') col.setRGB(1, 0.75 + Math.random() * 0.2, 0.4);
      else if (kind === 'head') col.setRGB(1, 0.35, 0.25);
      else col.setRGB(0.95, 0.95, 0.95);
      this.pCol[i * 3] = col.r; this.pCol[i * 3 + 1] = col.g; this.pCol[i * 3 + 2] = col.b;
    }
    if (decal && kind === 'world') {
      const i = this.decalIdx++ % MAX_DECALS;
      q.setFromUnitVectors(FWD, normal);
      const sc = 0.8 + Math.random() * 0.6;
      p.copy(at).addScaledVector(normal, 0.004);
      m4.compose(p, q, s.set(sc, sc, sc));
      this.decals.setMatrixAt(i, m4);
      this.decalM[i].copy(m4);
      this.decalBorn[i] = this.clock;
      this.decals.instanceMatrix.needsUpdate = true;
    }
  }

  /** Muzzle flash billboard in the world (remote players). */
  flash(at: THREE.Vector3, camera: THREE.Camera, scale = 1) {
    const i = this.flashIdx++ % MAX_FLASHES;
    this.flashLife[i] = 0.05;
    q.copy(camera.quaternion);
    m4.compose(at, q, s.set(scale, scale, scale));
    this.flashes.setMatrixAt(i, m4);
    this.flashes.instanceMatrix.needsUpdate = true;
  }

  localFlash(at: THREE.Vector3) {
    this.light.position.copy(at);
    this.light.intensity = 6;
    this.lightT = 0.04;
  }

  update(dt: number) {
    // tracers fly as short streaks from muzzle to target
    for (let i = 0; i < MAX_TRACERS; i++) {
      if (this.tracerLife[i] <= 0) continue;
      const t = this.tracerData[i];
      t.t += dt * t.speed;
      t.age += dt;
      const fade = Math.max(0, 1 - t.age / TRACER_MAX_LIFE);
      this.tracers.instanceColor!.setXYZ(i, fade, fade, fade);
      const streak = Math.min(4, t.len * 0.5);
      const head = Math.min(t.len, t.t);
      const tail = Math.max(0, head - streak);
      if (tail >= t.len - 0.01 || fade <= 0) { this.tracerLife[i] = 0; this.tracers.setMatrixAt(i, m4.makeScale(0, 0, 0)); continue; }
      d.copy(t.b).sub(t.a).normalize();
      p.copy(t.a).addScaledVector(d, tail);
      q.setFromUnitVectors(FWD, d);
      m4.compose(p, q, s.set(1, 1, Math.max(0.01, head - tail)));
      this.tracers.setMatrixAt(i, m4);
    }
    this.tracers.instanceMatrix.needsUpdate = true;
    this.tracers.instanceColor!.needsUpdate = true;
    // bullet holes: shrink away after their lifetime
    this.clock += dt;
    let dch = false;
    for (let i = 0; i < MAX_DECALS; i++) {
      const born = this.decalBorn[i];
      if (born < 0) continue;
      const age = this.clock - born;
      if (age < DECAL_LIFE) continue;
      const k = 1 - (age - DECAL_LIFE) / 0.6;
      if (k <= 0) { this.decalBorn[i] = -1; this.decals.setMatrixAt(i, m4.makeScale(0, 0, 0)); }
      else { m4.copy(this.decalM[i]).multiply(new THREE.Matrix4().makeScale(k, k, k)); this.decals.setMatrixAt(i, m4); }
      dch = true;
    }
    if (dch) this.decals.instanceMatrix.needsUpdate = true;
    // particles
    let any = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.pLife[i] <= 0) continue;
      any = true;
      this.pLife[i] -= dt;
      if (this.pLife[i] <= 0) { this.pPos[i * 3 + 1] = -9999; continue; }
      this.pVel[i * 3 + 1] -= 12 * dt;
      this.pPos[i * 3] += this.pVel[i * 3] * dt; this.pPos[i * 3 + 1] += this.pVel[i * 3 + 1] * dt; this.pPos[i * 3 + 2] += this.pVel[i * 3 + 2] * dt;
      const f = this.pLife[i] / this.pMaxLife[i];
      this.pCol[i * 3] *= 0.9 + f * 0.1; this.pCol[i * 3 + 1] *= 0.88 + f * 0.1; this.pCol[i * 3 + 2] *= 0.85 + f * 0.1;
    }
    if (any) {
      (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.points.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    }
    let fl = false;
    for (let i = 0; i < MAX_FLASHES; i++) {
      if (this.flashLife[i] <= 0) continue;
      this.flashLife[i] -= dt;
      if (this.flashLife[i] <= 0) { this.flashes.setMatrixAt(i, m4.makeScale(0, 0, 0)); fl = true; }
    }
    if (fl) this.flashes.instanceMatrix.needsUpdate = true;
    if (this.lightT > 0) { this.lightT -= dt; if (this.lightT <= 0) this.light.intensity = 0; }
    void UP;
  }

  clear() {
    for (let i = 0; i < MAX_DECALS; i++) this.decals.setMatrixAt(i, m4.makeScale(0, 0, 0));
    this.decalBorn.fill(-1);
    this.decals.instanceMatrix.needsUpdate = true;
    this.pLife.fill(0); this.pPos.fill(-9999);
    this.tracerLife.fill(0);
  }
}
