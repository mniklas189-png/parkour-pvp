import * as T from 'three';

/**
 * Preserve the authored vehicle silhouettes, normals and wheel detail. Bake
 * the nine opaque paint/trim finishes into one mesh per model. Keep a mesh at
 * each parking spot for frustum culling, including the sun's shadow camera.
 */
const cars = new WeakMap<T.Group, T.BufferGeometry>();
const finishes = new Map<string, T.MeshLambertMaterial>();
const colours: Record<string, string> = {
  Trim: '#374159',
  Glass: '#2d4763',
  Chrome: '#b4c6cf',
  Rubber: '#212235',
  Rim: '#798996',
  LightF: '#ffefbc',
  LightR: '#ed3532',
  Plate: '#f1e6ce',
  Paint: '#fff7ed',
};

function geometry(src: T.Group) {
  const pos: number[] = [],
    norm: number[] = [],
    pigment: number[] = [],
    indices: number[] = [],
    trim: number[] = [];
  src.updateMatrixWorld(true);
  src.traverse(o => {
    const mesh = o as T.Mesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry,
      material = mesh.material as T.MeshStandardMaterial;
    const tag = material.name,
      v = g.attributes.position,
      n = g.attributes.normal;
    const m = new T.Matrix3().getNormalMatrix(o.matrixWorld);
    const p = new T.Vector3(),
      color = new T.Color(colours[tag] ?? material.color);
    const base = pos.length / 3;
    for (let i = 0; i < v.count; i++) {
      p.fromBufferAttribute(v, i).applyMatrix4(o.matrixWorld);
      pos.push(p.x, p.y, p.z);
      p.fromBufferAttribute(n, i).applyNormalMatrix(m);
      norm.push(p.x, p.y, p.z);
      pigment.push(color.r, color.g, color.b);
      trim.push(
        tag === 'Paint' ? 1 : 0,
        tag === 'Glass' ? 1 : tag === 'Paint' ? 0.24 : 0.08,
        tag.startsWith('Light') ? 0.57 : 0
      );
    }
    for (let i = 0; i < (g.index?.count ?? v.count); i++) indices.push(base + (g.index ? g.index.getX(i) : i));
  });
  const result = new T.BufferGeometry();
  result.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  result.setAttribute('normal', new T.Float32BufferAttribute(norm, 3));
  result.setAttribute('color', new T.Float32BufferAttribute(pigment, 3));
  result.setAttribute('trim', new T.Float32BufferAttribute(trim, 3));
  result.setIndex(indices);
  result.computeBoundingSphere();
  cars.set(src, result);
  return result;
}

function finish(ink: string) {
  const mat = new T.MeshLambertMaterial({ vertexColors: true, color: ink });
  mat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec3 trim;
        varying vec3 vTrim; varying vec3 vBody;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTrim = trim; vBody = position;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTrim; varying vec3 vBody;`
      )
      .replace(
        '#include <color_fragment>',
        `
        diffuseColor.rgb=vColor.rgb*mix(vec3(1.),diffuse,vTrim.x);
        totalEmissiveRadiance+=diffuseColor.rgb*vTrim.z;
        if(vTrim.y>.95) {
          float glint=vBody.z+vBody.x-.6*vBody.y;
          float dash=1.-smoothstep(.082,.112,abs(fract(glint*.926)-.5));
          float reflected=.46*smoothstep(.92,1.76,vBody.y)+.16*dash;
          totalEmissiveRadiance+=vec3(.29,.50,.66)*reflected;
        }
        diffuseColor.rgb*=mix(.48,1.,smoothstep(.26,.86,vBody.y));
        float rim=1.-abs(dot(normalize(vNormal),normalize(vViewPosition)));
        totalEmissiveRadiance+=vTrim.y*(.05+.47*rim*rim)*vec3(.29,.64,1.);
      `
      );
  };
  mat.customProgramCacheKey = () => 'vr-vehicle';
  finishes.set(ink, mat);
  return mat;
}
export function vehicle(src: T.Group, ink: string) {
  return new T.Mesh(cars.get(src) ?? geometry(src), finishes.get(ink) ?? finish(ink));
}
