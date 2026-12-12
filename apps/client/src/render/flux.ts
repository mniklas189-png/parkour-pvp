import * as T from 'three';
import { FluxSkin, fluxSkin } from '@vr/shared';

// Stylised hard-light shard. The same geometry is used in both camera views.
export function fluxKnife(firstPerson: boolean) {
  const root = new T.Group(), body = new T.Group();
  body.name = 'body';
  root.add(body);
  const dark = new T.MeshStandardMaterial({ color: '#222940', metalness: .32, roughness: .43 });
  const graphite = new T.MeshStandardMaterial({ color: '#454e65', metalness: .48 });
  const panel = new T.MeshStandardMaterial({ name: 'Armor', color: '#fff3df' });
  const glow = (color: string) => new T.MeshBasicMaterial({ color, toneMapped: false, side: T.DoubleSide });
  const ember = glow('#ff4c11'), gold = glow('#ffad38'), core = glow('#fff7c0');
  ember.name = 'flux-band'; core.name = 'flux-core';
  const face = glow('#ff4c11');
  face.name = 'flux-face'; gold.name = 'flux-bevel';
  function add(parent: T.Group, g: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0) {
    const mesh = new T.Mesh(g, m);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  // Facets meet on a bright central ridge.
  const a = [-.027, .087, 0], b = [.023, .087, 0], c = [.026, .254, 0];
  const tip = [-.027, .377, 0], d = [-.036, .168, 0];
  function facet(mat: T.Material, ...pts: number[][]) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pts.flat(), 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(pts.flatMap(([x,y]) => [(x+.036)/.062, (y-.087)/.29]), 2));
    add(body, g, mat);
  }
  for (const side of [-1, 1]) {
    const r = [-.006, .1, side * .014], t = [-.004, .243, side * .011];
    facet(face, a, r, d, d, r, t, d, t, tip);
    facet(gold, b, c, r, r, c, t, c, tip, t);
    facet(core, t, tip, [-.011, .243, side * .011], r, t, [-.011, .243, side * .011]);
  }
  for (const y of [-.085, .074, .1]) {
    add(body, new T.CylinderGeometry(.034, .032, .023, 8), dark, 0, y);
    add(body, new T.CylinderGeometry(.035, .035, .005, 8), ember, 0, y);
  }
  add(body, new T.CylinderGeometry(.018, .021, .16, 8), graphite);
  for (const y of [-.055, -.033, -.011, .011, .033]) {
    const ring = add(body, new T.CylinderGeometry(.0218, .0218, .006, 10), dark, 0, y);
    ring.rotation.z = -.16;
  }
  for (const side of [-1,1]) {
    add(body, new T.BoxGeometry(.009, .097, .004), dark, 0, -.006, side * .021);
    add(body, new T.BoxGeometry(.003, .079, .004), ember, 0, -.006, side * .022);
  }
  add(body, new T.BoxGeometry(.091, .019, .042), panel, 0, .068).rotation.z = -.16;
  body.rotation.set(-.76, -.1, .41);
  if (!firstPerson) return root;

  const arm = new T.Group();
  arm.name = 'arm_r';
  root.add(arm);
  const wrist = new T.Group();
  wrist.name = 'bracer';
  wrist.position.set(.03, -.028, .038);
  wrist.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(.37, -.35, 1).normalize());
  arm.add(wrist);
  add(wrist, new T.CylinderGeometry(.07, .042, .42, 10), dark, 0, .21);
  for (const y of [.054, .16, .248]) {
    add(wrist, new T.CylinderGeometry(.058 + y * .065, .049 + y * .065, .077, 9), panel, 0, y);
    add(wrist, new T.CylinderGeometry(.056 + y * .065, .054 + y * .065, .01, 9), ember, 0, y + .02);
  }
  const glove = new T.Group();
  glove.name = 'glove';
  glove.rotation.copy(body.rotation);
  arm.add(glove);
  add(glove, new T.SphereGeometry(1, 12, 8).scale(.047, .067, .055), dark, .027, 0, -.006);
  for (let i = 0; i < 4; i++) {
    const y = .036 - i * .024;
    const finger = new T.Group();
    finger.name = 'digit' + i;
    finger.position.set(.024, y, .034);
    glove.add(finger);
    add(finger, new T.CapsuleGeometry(.015, .048 - i * .003, 3, 8), graphite, -.03, 0, .004).rotation.z = 1.57;
    add(finger, new T.BoxGeometry(.026, .016, .012), dark, -.027, 0, .017);
  }
  add(glove, new T.CapsuleGeometry(.019, .046, 3, 8), dark, -.027, .027, .055).rotation.z = -.82;
  return root;
}

// Both sides share a continuous UV layout. Bake the artwork once per colourway.
const palettes = new Map<string, Map<string, T.MeshBasicMaterial>>();
function artwork(skin: FluxSkin) {
  const [shadow, face, trail, edge] = skin.colors;
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 576;
  const c = canvas.getContext('2d')!;
  const fill = c.createLinearGradient(0, 0, 120, 576);
  const stops = skin.id === 'prism'
    ? ['#fff147', '#ff6b17', '#ff248d', '#9d27ed', '#2d63ff', '#00e9ff', '#2affa5']
    : [edge, trail, face, shadow];
  stops.forEach((v,i) => fill.addColorStop(i / (stops.length - 1), v));
  c.fillStyle = fill;
  c.fillRect(0,0,128,576);
  let seed = 907;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  c.fillStyle = edge;
  c.strokeStyle = trail;
  switch (skin.id) {
    case 'glacier':
    case 'prism':
      for (let i=0; i<32; i++) {
        const y = rand()*620-20;
        c.fillStyle = i % 2 ? '#ffffff44' : '#12105e38';
        c.beginPath(); c.moveTo(0,y); c.lineTo(128,y+rand()*120-60);
        c.lineTo(rand()*128,y+rand()*172-86); c.fill();
      }
      break;
    case 'viper':
      for (let i=0; i<10; i++) {
        c.lineWidth = i % 3 ? 9 : 22;
        c.strokeStyle = i % 3 ? shadow : trail;
        c.beginPath(); c.moveTo(0,i*60); c.lineTo(56,i*60-45); c.lineTo(128,i*60); c.stroke();
      }
      break;
    case 'sakura':
      for (let i=0; i<14; i++) {
        c.save(); c.translate(16+rand()*96, i*39+12);
        c.globalAlpha = .52+rand()*.46;
        for (let j=0; j<5; j++) {
          c.rotate(2*Math.PI/5);
          c.beginPath(); c.ellipse(0,11,5,9,0,0,Math.PI*2); c.fill();
        }
        c.restore();
      }
      break;
    case 'nebula':
      for (let i=0; i<125; i++) {
        const x = rand()*128, y = rand()*576, r = i%11 ? 1 : 3.5;
        c.fillRect(x-r,y-1,2*r,2); c.fillRect(x-1,y-r*1.6,2,3.2*r);
      }
      break;
    case 'eclipse':
      c.fillStyle = shadow; c.fillRect(0,0,128,576);
      for (let i=0; i<16; i++) {
        c.lineWidth = i%4 ? 2 : 8;
        c.beginPath(); c.arc(62,280,30+i*18,0,2*Math.PI); c.stroke();
      }
      break;
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function applyFluxSkin(root: T.Object3D, id?: string) {
  const skin = fluxSkin(id);
  let mats = palettes.get(skin.id);
  if (!mats) {
    mats = new Map();
    const texture = skin.id === 'factory' ? null : artwork(skin);
    for (const [part, color] of [
      ['face', skin.colors[1]], ['bevel', skin.colors[2]], ['band', skin.colors[2]], ['core', skin.colors[3]],
    ]) {
      const map = part === 'face' || part === 'bevel' ? texture : null;
      const name = 'flux-' + part;
      mats.set(name, new T.MeshBasicMaterial({ name, map, color: map ? (part === 'face' ? '#b9bddb' : '#ffffff') : color,
        side: T.DoubleSide, toneMapped: false }));
    }
    palettes.set(skin.id, mats);
  }
  root.traverse(o => {
    if (o instanceof T.Mesh) o.material = mats.get(o.material.name) ?? o.material;
  });
}
