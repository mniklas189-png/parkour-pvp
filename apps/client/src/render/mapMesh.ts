import * as THREE from 'three';
import { BF, World, Brush, MapDef, BrushDef, coplanarLift, inflatedVertex } from '@vr/shared';
import { customVisual } from './environment/structures';
import { layer } from './environment/paint';
import { MaterialLib } from './materials';
import { loadProp } from './models';
import { vehicle } from './environment/cars';
import { detailMaterial } from './finish';

/** Render-only z-fight fixes per map (computed once). */
const liftCache = new Map<string, Map<number, number>>();

// Small arenas fit in a single sector. A district is about 98 m across.
const SECTOR = 96;
type Pass = 'solid' | 'detail' | 'light' | 'glass';

interface Bucket {
  pos: number[];
  nrm: number[];
  uv: number[];
  col: number[];
  margin: number[];
  finish: number[];
  idx: number[];
}

const BOX_FACES = [
  [0, 1, 3, 2],
  [4, 5, 7, 6],
  [0, 1, 5, 4],
  [2, 3, 7, 6],
  [0, 2, 6, 4],
  [1, 3, 7, 5],
];
const RAMP_FACES = [
  [0, 1, 3, 2],
  [2, 3, 5, 4],
  [0, 1, 5, 4],
  [0, 2, 4],
  [1, 3, 5],
];

/**
 * Converts the brush world into a handful of merged, chunked meshes (one per pass per sector)
 * so static geometry costs few draw calls and still benefits from frustum culling.
 */
export function buildMapMeshes(map: MapDef, world: World, mats: MaterialLib, shadows = true): THREE.Group {
  const group = new THREE.Group();
  group.name = 'map';
  const buckets = new Map<string, Bucket>();
  const v = new THREE.Vector3(),
    n = new THREE.Vector3(),
    t = new THREE.Vector3(),
    bt = new THREE.Vector3(),
    c = new THREE.Vector3();
  const e1 = new THREE.Vector3(),
    e2 = new THREE.Vector3(),
    up = new THREE.Vector3(0, 1, 0);

  let lifts = liftCache.get(map.id);
  if (!lifts) {
    lifts = coplanarLift(map.brushes);
    liftCache.set(map.id, lifts);
  }
  const props = new THREE.Group();
  props.name = 'props';
  group.add(props);

  for (const b of world.brushes) {
    if (b.def.model) {
      spawnProp(b.def, props, mats, shadows);
      continue;
    }
    if (b.flags & BF.INVISIBLE) continue;
    if (customVisual(map, b.def)) continue;
    const def = b.def;
    const lift = lifts.get(b.index) ?? 0;
    const md = mats.def(def.mat);
    const cx = (b.min.x + b.max.x) / 2,
      cz = (b.min.z + b.max.z) / 2;
    const pass: Pass = md.glow
      ? 'light'
      : md.transparent
        ? 'glass'
        : md.noShadow || (b.flags & BF.DECOR && Math.min(...def.s) < 0.18)
          ? 'detail'
          : 'solid';
    const key = map.royale ? `${pass}|${Math.round(cx / SECTOR)}|${Math.round(cz / SECTOR)}` : pass;
    let bk = buckets.get(key);
    if (!bk) buckets.set(key, (bk = { pos: [], nrm: [], uv: [], col: [], margin: [], finish: [], idx: [] }));
    const faces = (def.shape ?? 'box') === 'box' ? BOX_FACES : RAMP_FACES;
    // The lifted corner is shared by the adjacent faces. Compute the
    // plane intersection once and reuse it for normal and UV calculations.
    const corners = lift ? b.verts.map((_, i) => inflatedVertex(b, i, lift)) : b.verts;
    // The box centre lies exactly on a ramp's incline. Use a strictly interior
    // point so the winding test always points the riding surface outward.
    const center = c.set(cx, b.min.y + (b.max.y - b.min.y) / 3, cz);
    const yaw = ((def.yaw ?? 0) * Math.PI) / 180;
    const lx = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const lz = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const tint = 0.94 + (((b.index * 2654435761) % 1000) / 1000) * 0.1;
    const rgb = new THREE.Color(md.color);
    const tex = layer(md.tex);
    const lit = pass === 'solid' || pass === 'detail';
    const gleam = Math.max(0.03, 1 - (md.rough ?? 0.8));
    const bevel =
      Math.min(...def.s) < 0.24 || def.shape === 'ramp' || md.tex === 'window'
        ? 0
        : md.tex === 'rock' || md.tex === 'stucco'
          ? 0.45
          : 1;
    for (const f of faces) {
      const vs = f.map(i => corners[i]);
      e1.set(vs[1].x - vs[0].x, vs[1].y - vs[0].y, vs[1].z - vs[0].z);
      e2.set(vs[2].x - vs[0].x, vs[2].y - vs[0].y, vs[2].z - vs[0].z);
      n.crossVectors(e1, e2).normalize();
      const fc = new THREE.Vector3();
      for (const p of vs) fc.add(v.set(p.x, p.y, p.z));
      fc.multiplyScalar(1 / vs.length);
      let order = f;
      if (n.dot(fc.sub(center)) < 0) {
        n.negate();
        order = [...f].reverse();
      }
      // skip faces that are fully buried in the ground slab or hidden bottoms (cheap culling)
      if (n.y < -0.9 && b.min.y <= 0.01 && !(b.flags & BF.DECOR)) continue;
      // tangent frame for UVs
      if (def.shape === 'ramp' && n.y > 0) {
        t.copy(lx);
        bt.crossVectors(lx, n).normalize();
      } else if (Math.abs(n.y) > 0.7) {
        t.copy(lx);
        bt.copy(lz);
      } else {
        t.crossVectors(up, n).normalize();
        bt.crossVectors(n, t).normalize();
      }
      const base = bk.pos.length / 3;
      let u0 = Infinity,
        u1 = -Infinity,
        y0 = Infinity,
        y1 = -Infinity;
      const frame = order.map(i => {
        const p = corners[i];
        v.set(p.x, p.y, p.z);
        const u = v.dot(t),
          y = v.dot(bt);
        u0 = Math.min(u0, u);
        u1 = Math.max(u1, u);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
        return { p, u, y };
      });
      const bed = n.y > 0.99 && b.max.y < 0.2 && !md.glow && !def.mat.startsWith('paint') ? 1 : 0;
      const terrain = bed && map.royale && b.min.y < 0;
      const path = map.id === 'timberfall' && n.y > 0.3 && def.mat === 'reef' && def.shape === 'ramp';
      const faceColor = path ? new THREE.Color('#a5a059') : rgb;
      // Negative V on walls makes painted labels and the upper frame of
      // each window read upright on all faces, including rotated districts.
      const k = md.glow ? (def.mat === 'lamp' ? 2.1 : 1.55) : (n.y < -0.5 ? 0.73 : 1) * tint;
      for (const { p, u, y } of frame) {
        bk.pos.push(p.x, p.y, p.z);
        bk.nrm.push(n.x, n.y, n.z);
        if (terrain) bk.col.push(1, 1, 1);
        else bk.col.push(faceColor.r * k, faceColor.g * k, faceColor.b * k);
        if (!lit) continue;
        const along = (u - u0) / Math.max(0.0001, u1 - u0),
          rise = (y1 - y) / Math.max(0.0001, y1 - y0);
        let U = u / md.scale,
          V = -y / md.scale;
        if (md.tex === 'crate') {
          U = along;
          V = rise;
        }
        if (md.tex === 'window') {
          U = along * Math.max(0.25, Math.round((u1 - u0) / 1.44) / 4) + (b.index % 64) * 0.25;
          V = rise * 0.5 + (Math.floor(b.index / 3) % 2) * 0.5;
        }
        if (md.tex === 'timber' && Math.abs(n.y) > 0.9 && def.s[2] > def.s[0]) [U, V] = [V, U];
        bk.uv.push(U, V);
        bk.margin.push(u - u0, y - y0, u1 - u, y1 - y);
        // Ground overlays share the shadow atlas but keep their own albedo.
        bk.finish.push(path ? layer('grass') : tex, bevel, gleam, bed && map.royale && !terrain ? -1 : bed);
      }
      const count = order.length;
      for (let i = 1; i < count - 1; i++) bk.idx.push(base, base + i, base + i + 1);
    }
  }

  for (const [key, bk] of buckets) {
    if (!bk.idx.length) continue;
    const pass = key.split('|')[0] as Pass;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(bk.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(bk.nrm, 3));
    if (bk.uv.length) {
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(bk.uv, 2));
      geo.setAttribute('margin', new THREE.Float32BufferAttribute(bk.margin, 4));
      geo.setAttribute('finish', new THREE.Float32BufferAttribute(bk.finish, 4));
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(bk.col, 3));
    geo.setIndex(bk.idx);
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    const mesh = new THREE.Mesh(geo, mats.get(pass));
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = pass === 'solid';
    mesh.receiveShadow = pass !== 'light';
    if (pass === 'glass') mesh.renderOrder = 2;
    mesh.name = key;
    group.add(mesh);
  }
  return group;
}

const paintCache = new Map<string, THREE.MeshStandardMaterial>();
/** Blender prop (parked car, ...) placed at the brush position; paint tinted from the map material. */
function spawnProp(def: BrushDef, parent: THREE.Group, mats: MaterialLib, shadows: boolean) {
  loadProp(def.model!)
    .then(src => {
      const tint = def.tint ? mats.def(def.tint).color : '#c7c9cc';
      const car = def.model!.startsWith('car_');
      const m = car ? vehicle(src, tint) : src.clone(true);
      m.position.set(def.p[0], def.p[1], def.p[2]);
      m.rotation.y = ((def.yaw ?? 0) * Math.PI) / 180;
      m.traverse(o => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = shadows;
        mesh.receiveShadow = shadows;
        if (car) return;
        const swap = (mat: THREE.Material) => {
          const sm = mat as THREE.MeshStandardMaterial;
          if (sm.name === 'Paint') {
            const k = sm.uuid + tint;
            let pm = paintCache.get(k);
            if (!pm) {
              pm = detailMaterial(sm, { pattern: 'solid', colors: [tint], metal: 0.45, rough: 0.3 }, 0.3);
              paintCache.set(k, pm);
            }
            return pm;
          }
          return detailMaterial(sm, null, 0.4);
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
      });
      m.updateMatrixWorld(true);
      m.matrixAutoUpdate = false;
      parent.add(m);
    })
    .catch(e => console.warn('prop load failed', def.model, e));
}

export function brushCount(world: World): number {
  return world.brushes.filter((b: Brush) => !(b.flags & BF.INVISIBLE)).length;
}
