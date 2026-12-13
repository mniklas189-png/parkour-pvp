import * as T from 'three';
import { bladeModel, FluxSkin, fluxSkin } from '@vr/shared';

// Stylised hard-light shard. The same geometry is used in both camera views.
const templates = new Map<string, T.Group>();

export function applyBlade(root: T.Object3D, id?: string) {
  const shape = bladeModel(id).id;
  const slot = root.getObjectByName('blade');
  if (!slot || slot.userData.shape === shape) return;
  if (!templates.has(shape)) fluxKnife(false, shape);
  slot.clear();
  for (const piece of templates.get(shape)!.children) slot.add(piece.clone());
  slot.userData.shape = shape;
}

export function fluxKnife(firstPerson: boolean, shape = 'flux') {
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
  const blade = new T.Group();
  blade.name = 'blade';
  blade.userData.shape = shape;
  body.add(blade);
  // Facets meet on a bright central ridge.
  const a = [-.027, .087, 0], b = [.023, .087, 0], c = [.026, .254, 0];
  const tip = [-.027, .377, 0], d = [-.036, .168, 0];
  const facets = new Map<T.Material, number[][]>();
  function facet(mat: T.Material, ...pts: number[][]) {
    if (!facets.has(mat)) facets.set(mat, []);
    facets.get(mat)!.push(...pts);
  }
  // A spine of [left edge, right edge, height] sections defines each silhouette.
  function crystal(...rows: [number, number, number][]) {
    for (const side of [-1,1]) {
      const strip = rows.map(([l,r,y]) => {
        const x = l + (r-l)*.63, z = side*Math.min(.016, (r-l)*.32);
        return [[l,y,0], [x-(r-l)*.09,y,z], [x,y,z], [r,y,0]];
      });
      for (let j=1; j<strip.length; j++) {
        const lo = strip[j-1], hi = strip[j];
        [face, core, gold].forEach((mat,i) => facet(mat,lo[i],lo[i+1],hi[i],hi[i],lo[i+1],hi[i+1]));
      }
    }
  }
  if (shape === 'raven') {
    // Layered hook with a scalloped outer silhouette and a narrow luminous channel.
    const rows = [
      [-.026,.03,.095],[-.016,.057,.127],[-.018,.046,.144],[-.022,.052,.168],
      [-.026,.071,.18],[-.036,.046,.192],[-.05,.037,.216],[-.063,.043,.238],
      [-.076,.012,.242],[-.096,-.017,.264],[-.121,-.061,.282],[-.168,-.168,.301],
    ];
    const silver = glow('#ccd5ed'), shadow = glow('#424864');
    for (const side of [-1,1]) {
      const strip = rows.map(([l,r,y]) => {
        const w = r-l, z = side*Math.min(.015,w*.3);
        return [[l,y,0],[l+.19*w,y,z*.81],[l+.43*w,y,z],[l+.53*w,y,z],
          [r-.18*w,y,z*.78],[r-.07*w,y,z*.4],[r,y,0]];
      });
      for (let j=1;j<strip.length;j++) {
        const lo=strip[j-1],hi=strip[j];
        [silver,face,core,face,shadow,silver].forEach((mat,i) =>
          facet(mat,lo[i],lo[i+1],hi[i],hi[i],lo[i+1],hi[i+1]));
      }
      add(blade,new T.TorusGeometry(.04,.003,8,36),silver,0,-.127,.009*side);
      const rail = add(blade,new T.TorusGeometry(.17,.007,8,28,.97),ember,-.117,-.004,.012*side);
      rail.rotation.z=-.49;
    }
    add(blade,new T.TorusGeometry(.04,.012,10,36),graphite,0,-.127);
    add(blade,new T.TorusGeometry(.032,.003,8,36),silver,0,-.127);
  } else if (shape === 'zenith') {
    // Open diamond with a suspended inner star.
    for (const side of [-1,1]) {
      const half = (x:number,w:number,y:number):[number,number,number] => [side*x-w,side*x+w,y];
      crystal(half(0,.026,.097),half(.055,.016,.184),half(.064,.012,.219),
        half(.036,.014,.284),half(0,0,.395));
      crystal(half(.018,.012,.114),half(.065,.009,.138),half(.108,0,.11));
    }
    crystal([0,0,.154],[-.026,.026,.21],[0,0,.275]);
  } else if (shape === 'razor') {
    // Broad swept fin with a stepped back.
    crystal([-.021,.022,.09],[-.036,.024,.185],[-.088,.058,.202],[-.134,.058,.22],
      [-.12,.018,.257],[-.122,-.04,.285],[-.135,-.135,.331]);
    crystal([-.129,-.087,.221],[-.134,-.134,.154]);
    crystal([.016,.027,.175],[.054,.054,.14]);
  } else if (shape === 'crescent') {
    crystal([-.023,.022,.09],[-.016,.052,.145],[-.021,.06,.192],[-.04,.048,.236],
      [-.068,.011,.274],[-.103,-.048,.304],[-.135,-.135,.32]);
    add(blade,new T.TorusGeometry(.032,.009,8,24),graphite,0,-.121);
    add(blade,new T.TorusGeometry(.032,.003,8,24),ember,0,-.121,.008);
  } else if (shape === 'forklight') {
    for (const s of [-1,1]) {
      crystal([Math.min(0,s*.029),Math.max(0,s*.029),.09],[s*.036-.022,s*.036+.022,.166],
        [s*.043-.014,s*.043+.014,.31],[s*.059,s*.059,.374]);
    }
    const gem = add(blade,new T.OctahedronGeometry(.012),core,0,.225);
    gem.scale.y = 4;
    gem.name = 'spark';
  } else if (shape === 'shard') {
    crystal([-.024,.024,.09],[-.07,.043,.19],[-.042,.065,.285],[.034,.034,.362]);
    crystal([-.068,-.038,.14],[-.09,-.064,.202],[-.083,-.083,.267]);
    crystal([.053,.053,.139],[.055,.087,.194],[.079,.079,.304]);
  } else for (const side of [-1, 1]) {
    const r = [-.006, .1, side * .014], t = [-.004, .243, side * .011];
    facet(face, a, r, d, d, r, t, d, t, tip);
    facet(gold, b, c, r, r, c, t, c, tip, t);
    facet(core, t, tip, [-.011, .243, side * .011], r, t, [-.011, .243, side * .011]);
  }
  // One draw per material, independent of the number of segments or prongs.
  const details = [...blade.children];
  blade.clear();
  for (const [mat, pts] of facets) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pts.flat(), 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(pts.flatMap(([x,y]) =>
      [shape === 'flux' ? (x+.036)/.062 : (x+.14)/.24, (y-.087)/.29]), 2));
    add(blade, g, mat);
  }
  for (const detail of details) blade.add(detail);
  if (!templates.has(shape)) templates.set(shape, blade.clone(true));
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
  const raven = skin.id === 'factory' && root.getObjectByName('blade')?.userData.shape === 'raven';
  const key = raven ? 'raven-default' : skin.id;
  const colors = raven ? ['','#191d33','#8960ff','#bc97ff'] : skin.colors;
  let mats = palettes.get(key);
  if (!mats) {
    mats = new Map();
    const texture = skin.id === 'factory' ? null : artwork(skin);
    for (const [part, color] of [
      ['face', colors[1]], ['bevel', colors[2]], ['band', colors[2]], ['core', colors[3]],
    ]) {
      const map = part === 'face' || part === 'bevel' ? texture : null;
      const name = 'flux-' + part;
      mats.set(name, new T.MeshBasicMaterial({ name, map, color: map ? (part === 'face' ? '#b9bddb' : '#ffffff') : color,
        side: T.DoubleSide, toneMapped: false }));
    }
    palettes.set(key, mats);
  }
  root.traverse(o => {
    if (o instanceof T.Mesh) o.material = mats.get(o.material.name) ?? o.material;
  });
}
