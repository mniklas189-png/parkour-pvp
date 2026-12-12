import * as THREE from 'three';

/**
 * Additive light ribbon swept by two moving points (a blade's tip and middle, a hand and a point
 * above it). Samples fade out over `life` seconds; nothing is drawn once they are all gone.
 */
export class Trail {
  readonly mesh: THREE.Mesh;
  readonly color: THREE.Color;
  private a: Float32Array;
  private b: Float32Array;
  private born: Float32Array;
  private head = 0;
  private count = 0;
  private clock = 0;
  private pos: Float32Array;
  private col: Float32Array;
  private geo: THREE.BufferGeometry;

  constructor(private max = 40, public life = 0.2, color: THREE.ColorRepresentation = '#ff7a2a') {
    this.color = new THREE.Color(color);
    this.a = new Float32Array(max * 3);
    this.b = new Float32Array(max * 3);
    this.born = new Float32Array(max);
    this.pos = new Float32Array(max * 6);
    this.col = new Float32Array(max * 6);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let i = 0; i < max - 1; i++) { const v = i * 2; idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
    this.geo.setIndex(idx);
    this.geo.setDrawRange(0, 0);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 6;
  }

  /** Add a sample; `age` back-dates it (sub-frame samples of a fast swing). */
  push(a: THREE.Vector3, b: THREE.Vector3, age = 0) {
    const i = this.head;
    this.a[i * 3] = a.x; this.a[i * 3 + 1] = a.y; this.a[i * 3 + 2] = a.z;
    this.b[i * 3] = b.x; this.b[i * 3 + 1] = b.y; this.b[i * 3 + 2] = b.z;
    this.born[i] = this.clock - age;
    this.head = (i + 1) % this.max;
    this.count = Math.min(this.max, this.count + 1);
  }

  /** Breaks the ribbon: the next sample starts a new streak. */
  clear() { this.count = 0; this.mesh.visible = false; }

  get active() { return this.mesh.visible; }

  advance(dt: number) { this.clock += dt; }

  update(dt: number) {
    this.advance(dt);
    let n = 0;
    const { r, g, b } = this.color;
    for (let k = this.count - 1; k >= 0; k--) {
      // oldest first
      const i = (this.head - 1 - k + this.max * 2) % this.max;
      const age = this.clock - this.born[i];
      if (age > this.life) continue;
      const f = 1 - age / this.life;
      const c = f * f;
      const o = n * 6;
      this.pos[o] = this.a[i * 3]; this.pos[o + 1] = this.a[i * 3 + 1]; this.pos[o + 2] = this.a[i * 3 + 2];
      this.pos[o + 3] = this.b[i * 3]; this.pos[o + 4] = this.b[i * 3 + 1]; this.pos[o + 5] = this.b[i * 3 + 2];
      // the outer edge burns brighter than the inner one
      this.col[o] = r * c; this.col[o + 1] = g * c; this.col[o + 2] = b * c;
      this.col[o + 3] = r * c * 0.25; this.col[o + 4] = g * c * 0.25; this.col[o + 5] = b * c * 0.25;
      n++;
    }
    this.mesh.visible = n >= 2;
    if (n === 0) this.count = 0;
    if (n < 2) return;
    this.geo.setDrawRange(0, (n - 1) * 6);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }

  dispose() { this.geo.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
