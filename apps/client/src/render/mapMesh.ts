import * as THREE from 'three';
import { BF, World, Brush, MapDef } from '@vr/shared';
import { MaterialLib } from './materials';

const CHUNK = 40;

interface Bucket { pos: number[]; nrm: number[]; uv: number[]; col: number[]; idx: number[] }

const BOX_FACES = [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]];
const RAMP_FACES = [[0, 1, 3, 2], [2, 3, 5, 4], [0, 1, 5, 4], [0, 2, 4], [1, 3, 5]];

/**
 * Converts the brush world into a handful of merged, chunked meshes (one per material per 40m chunk)
 * so static geometry costs few draw calls and still benefits from frustum culling.
 */
export function buildMapMeshes(map: MapDef, world: World, mats: MaterialLib, shadows: boolean): THREE.Group {
  const group = new THREE.Group();
  group.name = 'map';
  const buckets = new Map<string, Bucket>();
  const v = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3(), bt = new THREE.Vector3(), c = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

  for (const b of world.brushes) {
    if (b.flags & BF.INVISIBLE) continue;
    const def = b.def;
    const md = mats.def(def.mat);
    const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
    const key = `${def.mat}|${Math.floor(cx / CHUNK)}|${Math.floor(cz / CHUNK)}`;
    let bk = buckets.get(key);
    if (!bk) buckets.set(key, (bk = { pos: [], nrm: [], uv: [], col: [], idx: [] }));
    const faces = (def.shape ?? 'box') === 'box' ? BOX_FACES : RAMP_FACES;
    const center = c.set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
    const yaw = ((def.yaw ?? 0) * Math.PI) / 180;
    const lx = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const lz = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const tint = 0.94 + ((b.index * 2654435761) % 1000) / 1000 * 0.1;
    const height = b.max.y - b.min.y;
    for (const f of faces) {
      const vs = f.map((i) => b.verts[i]);
      e1.set(vs[1].x - vs[0].x, vs[1].y - vs[0].y, vs[1].z - vs[0].z);
      e2.set(vs[2].x - vs[0].x, vs[2].y - vs[0].y, vs[2].z - vs[0].z);
      n.crossVectors(e1, e2).normalize();
      let fc = new THREE.Vector3();
      for (const p of vs) fc.add(v.set(p.x, p.y, p.z));
      fc.multiplyScalar(1 / vs.length);
      let order = f;
      if (n.dot(fc.sub(center)) < 0) { n.negate(); order = [...f].reverse(); }
      // skip faces that are fully buried in the ground slab or hidden bottoms (cheap culling)
      if (n.y < -0.9 && b.min.y <= 0.01 && !(b.flags & BF.DECOR)) continue;
      // tangent frame for UVs
      if (Math.abs(n.y) > 0.7) { t.copy(lx); bt.copy(lz); }
      else { t.crossVectors(up, n).normalize(); bt.crossVectors(n, t).normalize(); }
      const base = bk.pos.length / 3;
      for (const i of order) {
        const p = b.verts[i];
        bk.pos.push(p.x, p.y, p.z);
        bk.nrm.push(n.x, n.y, n.z);
        v.set(p.x, p.y, p.z);
        bk.uv.push(v.dot(t) / md.scale, v.dot(bt) / md.scale);
        // cheap baked ambient occlusion: darken toward the bottom of vertical faces & under-sides
        let ao = 1;
        if (n.y < -0.5) ao = 0.5;
        else if (Math.abs(n.y) < 0.5) {
          const h01 = height > 0 ? (p.y - b.min.y) / Math.min(height, 2.5) : 1;
          ao = 0.66 + 0.34 * Math.min(1, h01);
        }
        ao *= tint;
        bk.col.push(ao, ao, ao);
      }
      const k = order.length;
      for (let i = 1; i < k - 1; i++) bk.idx.push(base, base + i, base + i + 1);
    }
  }

  for (const [key, bk] of buckets) {
    if (!bk.idx.length) continue;
    const matId = key.split('|')[0];
    const md = mats.def(matId);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(bk.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(bk.nrm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(bk.uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(bk.col, 3));
    geo.setIndex(bk.idx);
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    const mesh = new THREE.Mesh(geo, mats.get(matId));
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = shadows && !md.noShadow && !md.glow;
    mesh.receiveShadow = shadows && !md.glow;
    if (md.transparent) mesh.renderOrder = 2;
    mesh.name = key;
    group.add(mesh);
  }
  void map;
  return group;
}

export function brushCount(world: World): number { return world.brushes.filter((b: Brush) => !(b.flags & BF.INVISIBLE)).length; }
