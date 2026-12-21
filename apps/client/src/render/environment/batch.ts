import * as T from 'three';
import { TAU } from './direction';

export type Point = [number, number, number];
export type Pigment = string | T.Color;
export const tint = (colour: Pigment, factor: number) => new T.Color(colour).multiplyScalar(factor);
export const mix = (a: Pigment, b: Pigment, k: number) => new T.Color(a).lerp(new T.Color(b), k);
export function offset(x: number, y: number, z: number, yaw: number, u: number, v: number, depth: number): Point {
  return [x + u * Math.cos(yaw) + depth * Math.sin(yaw), y + v, z + depth * Math.cos(yaw) - u * Math.sin(yaw)];
}
const a = new T.Vector3(),
  b = new T.Vector3();
const white = new T.Color();

/** Accumulate flat-shaded facets directly into indexed buffers. No individual
 * scene object, material or temporary geometry per leaf, sill, railing or bolt. */
export class Batch {
  private p: number[] = [];
  private n: number[] = [];
  private rgb: number[] = [];
  private idx: number[] = [];
  face(points: Point[], color: Pigment, foot = 1) {
    const start = this.p.length / 3,
      base = points[0];
    a.fromArray(points[1]).sub(b.fromArray(base));
    b.set(points[2][0] - base[0], points[2][1] - base[1], points[2][2] - base[2]);
    a.cross(b);
    if (a.lengthSq() < 1e-14) return;
    a.normalize();
    white.set(color);
    for (let i = 0; i < points.length; i++) {
      const pt = points[i],
        k = i < 2 ? foot : 1;
      this.p.push(pt[0], pt[1], pt[2]);
      this.n.push(a.x, a.y, a.z);
      this.rgb.push(white.r * k, white.g * k, white.b * k);
    }
    for (let i = 1; i < points.length - 1; i++) this.idx.push(start, start + i, start + i + 1);
  }
  /** x,y,z at centre. Width along local X, front towards local +Z. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, colour: Pigment, yaw = 0, foot = 1) {
    const p = (u: number, v: number, t: number) => offset(x, y, z, yaw, (u * w) / 2, (v * h) / 2, (t * d) / 2);
    const lo = [p(-1, -1, 1), p(1, -1, 1), p(1, -1, -1), p(-1, -1, -1)];
    const hi = [p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1)];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.face([lo[i], lo[j], hi[j], hi[i]], colour, foot);
    }
    this.face(hi, colour);
    this.face(lo.reverse(), foot === 1 ? colour : tint(colour, foot));
  }
  /** Local coordinates parallel to a wall or a rotated container. */
  frame(x: number, y: number, z: number, yaw: number) {
    return (u: number, v: number, depth: number, w: number, h: number, d: number, colour: Pigment) => {
      this.box(...offset(x, y, z, yaw, u, v, depth), w, h, d, colour, yaw);
    };
  }
  plane(x: number, y: number, z: number, w: number, h: number, yaw: number, colour: Pigment, foot = 1) {
    this.face(
      [
        offset(x, y, z, yaw, -w / 2, -h / 2, 0),
        offset(x, y, z, yaw, w / 2, -h / 2, 0),
        offset(x, y, z, yaw, w / 2, h / 2, 0),
        offset(x, y, z, yaw, -w / 2, h / 2, 0),
      ],
      colour,
      foot
    );
  }
  /** Beam, spar or wire with polygon cross-section. */
  rod(start: Point, end: Point, radius: number, colour: Pigment, tip = radius, sides = 6, closed = false) {
    const axis = new T.Vector3().fromArray(end).sub(new T.Vector3().fromArray(start));
    if (axis.lengthSq() < 1e-12) return;
    axis.normalize();
    const u = new T.Vector3(...(Math.abs(axis.y) > 0.94 ? [1, 0, 0] : [0, 1, 0])).cross(axis).normalize();
    const v = new T.Vector3().crossVectors(axis, u);
    const low: Point[] = [],
      high: Point[] = [];
    for (let i = 0; i < sides; i++) {
      const ang = ((i + 0.5) * TAU) / sides,
        c = Math.cos(ang),
        s = Math.sin(ang);
      const dx = c * u.x + s * v.x,
        dy = c * u.y + s * v.y,
        dz = c * u.z + s * v.z;
      low.push([start[0] + radius * dx, start[1] + radius * dy, start[2] + radius * dz]);
      high.push([end[0] + tip * dx, end[1] + tip * dy, end[2] + tip * dz]);
    }
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      this.face(tip > 0 ? [low[i], low[j], high[j], high[i]] : [low[i], low[j], end], colour);
    }
    if (closed) {
      this.face(low.reverse(), colour);
      if (tip > 0) this.face(high, colour);
    }
  }
  drum(x: number, y: number, z: number, r: number, h: number, colour: Pigment, top = r, sides = 12) {
    this.rod([x, y, z], [x, y + h, z], r, colour, top, sides, true);
  }
  /** A horizontal annulus, optionally only part of a turn. */
  ring(x: number, y: number, z: number, r: number, w: number, colour: Pigment, start = 0, end = TAU, n = 48) {
    const p = (t: number, d: number): Point => [x + Math.sin(t) * d, y, z + Math.cos(t) * d];
    for (let i = 0; i < n; i++) {
      const t = start + ((end - start) * i) / n,
        u = start + ((end - start) * (i + 1)) / n;
      this.face([p(t, r), p(t, r + w), p(u, r + w), p(u, r)], colour);
    }
  }
  /** Only one submission per populated sector and lighting pass. */
  add(parent: T.Group, name: string, type: 'solid' | 'detail' | 'lit' | 'skyline', region = 0) {
    if (!this.idx.length) return;
    const basic = type === 'lit' || type === 'skyline';
    const options = { vertexColors: true, side: T.DoubleSide };
    const mat = basic ? new T.MeshBasicMaterial({ ...options, fog: type !== 'skyline' }) : new T.MeshLambertMaterial(options);
    if (region && this.idx.length > 5000) {
      // Every face owns its vertices, and all its triangles use the first
      // vertex as the fan centre. A single dense remap therefore serves
      // every sector, even when a large polygon crosses a sector boundary.
      const local = new Int32Array(this.p.length / 3).fill(-1);
      const sectors = new Map<number, { indices: number[]; vertices: number[] }>();
      for (let i = 0; i < this.idx.length; i += 3) {
        const k = this.idx[i] * 3,
          id = Math.floor(this.p[k] / region) * 4096 + Math.floor(this.p[k + 2] / region);
        let chunk = sectors.get(id);
        if (!chunk) sectors.set(id, (chunk = { indices: [], vertices: [] }));
        for (let j = i; j < i + 3; j++) {
          const index = this.idx[j];
          if (local[index] === -1) {
            local[index] = chunk.vertices.length;
            chunk.vertices.push(index);
          }
          chunk.indices.push(local[index]);
        }
      }
      for (const { indices, vertices } of sectors.values()) {
        const take = (src: number[]) => {
          const out = new Float32Array(vertices.length * 3);
          for (let v = 0; v < vertices.length; v++) {
            const k = vertices[v] * 3;
            out[3 * v] = src[k];
            out[3 * v + 1] = src[k + 1];
            out[3 * v + 2] = src[k + 2];
          }
          return out;
        };
        submit(take(this.p), take(this.n), take(this.rgb), indices);
      }
    } else submit(this.p, this.n, this.rgb, this.idx);
    // Animated callbacks may retain the kit. Drop the temporary arrays now
    // that the renderer owns the typed buffers.
    this.p = [];
    this.n = [];
    this.rgb = [];
    this.idx = [];
    function submit(
      pos: number[] | Float32Array,
      norm: number[] | Float32Array,
      col: number[] | Float32Array,
      index: number[]
    ) {
      const g = new T.BufferGeometry();
      const attr = (v: number[] | Float32Array) =>
        new T.BufferAttribute(v instanceof Float32Array ? v : new Float32Array(v), 3);
      g.setAttribute('position', attr(pos));
      // Ultra's ambient occlusion pass reads normals even on unlit
      // meshes. Omitting them makes the skyline and signs turn black.
      g.setAttribute('normal', attr(norm));
      g.setAttribute('color', attr(col));
      g.setIndex(index);
      g.computeBoundingSphere();
      const mesh = new T.Mesh(g, mat);
      mesh.name = name;
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = type === 'solid';
      mesh.receiveShadow = !basic;
      parent.add(mesh);
    }
  }
}

/** A building front has its own local tangent and normal, including after
 * a 90° district rotation. These small helpers keep decals flush to it. */
export function sides(x: number, y: number, z: number, w: number, d: number, yaw = 0) {
  return [0, 1, 2, 3].map(i => {
    const angle = yaw + (i * Math.PI) / 2,
      len = i % 2 ? d : w,
      depth = i % 2 ? w : d;
    const at = (u: number, v: number, out: number) => offset(x, y, z, angle, u, v, depth / 2 + out);
    return { angle, len, at };
  });
}
