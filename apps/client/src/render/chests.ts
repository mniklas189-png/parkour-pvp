import * as T from 'three';
import { CHEST_SCALE } from './environment/supplies';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MapDef, CrateId, LootDrop, dropTier, LOOT_TIERS, ROYALE_MAX } from '@vr/shared';

interface ChestStyle {
  body: string; trim: string; strap: string; lid: string; lamp: string;
  /** Signal glow colour [r, g, b] at full brightness, and the beacon behind gold chests. */
  signal: [number, number, number]; fieldScale: number; beam?: string; metal: number; rough: number;
}
// Everyday chests are weathered brown wood and iron. Gold chests are larger and shine a beacon skyward.
const BROWN: ChestStyle = { body: '#6a4125', trim: '#3a2616', strap: '#9ca2aa', lid: '#8a5832', lamp: '#ffd9a0', signal: [.22, 1, 1], fieldScale: CHEST_SCALE.common, metal: .31, rough: .5 };
const GOLD: ChestStyle = { body: '#c8931c', trim: '#7a540c', strap: '#fff0a6', lid: '#f1c340', lamp: '#fff7cf', signal: [1, .82, .26], fieldScale: CHEST_SCALE.gold, beam: '#ffd45a', metal: .75, rough: .28 };
// Prime crates only exist in the shop: blued steel with ice-white fittings.
const STEEL: ChestStyle = { body: '#2c4a6e', trim: '#16263b', strap: '#d4e6ff', lid: '#3d6594', lamp: '#c8e8ff', signal: [.45, .82, 1], fieldScale: CHEST_SCALE.common, metal: .6, rough: .32 };
const CRATE_STYLE: Record<CrateId, ChestStyle> = { supply: BROWN, prime: STEEL, apex: GOLD };

function tinted(g: T.BufferGeometry, hex: string) {
  if (g.index) g = g.toNonIndexed();
  const color = new T.Color(hex), attr = new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
  for (let i=0;i<attr.count;i++) attr.setXYZ(i,color.r,color.g,color.b);
  g.setAttribute('color',attr);
  return g;
}
const box = (w:number,h:number,d:number,x:number,y:number,z:number,hex:string) =>
  tinted(new RoundedBoxGeometry(w,h,d,1,.03).translate(x,y,z),hex);
/** Half cylinder along x, flat side down, spanning z 0..1 in hinge space (the lid hinges at z = 0). */
const dome = (r:number,len:number,x:number,hex:string,segments=20,squash=.6) =>
  tinted(new T.CylinderGeometry(r,r,len,segments,1,false,0,Math.PI).rotateZ(Math.PI/2).scale(1,squash,1).translate(x,0,.5),hex);

/**
 * Chest geometry shared by the Battle Royale chests and the shop crates: planked body with iron
 * corners and straps, a domed lid that hinges at the back (lid parts are in hinge space), and glowing
 * seams, lock and marker.
 */
function chestParts(style: ChestStyle, field: boolean) {
  // Field cases keep the straps, hinge and lock of the larger shop model.
  // A hard-edged profile saves over a hundred triangles per plank.
  const part = field ? (w:number,h:number,d:number,x:number,y:number,z:number,hex:string) =>
    tinted(new T.BoxGeometry(w,h,d).translate(x,y,z),hex) : box;
  const {body,trim,strap,lid:lidColor,lamp} = style;
  const base=[part(1.52,.13,1,0,.09,0,trim)];
  const lining = '#1c2b43';
  if (field) {
    // Hollow tray. These inside faces are only visible once the lid lifts.
    base.push(part(1.42,.115,.9,0,.19,0,lining));
    for (const s of [-1,1]) {
      base.push(part(1.45,.54,.092,0,.421,s*.424,body), part(.085,.54,.802,s*.686,.42,0,body));
      base.push(part(1.461,.047,.1,0,.696,s*.425,trim), part(.096,.047,.83,s*.685,.696,0,trim));
      base.push(part(1.41,.03,.072,0,.265,s*.339,trim));
    }
  } else {
    base.push(part(1.4,.6,.88,0,.41,0,trim));
    for (const y of [.2,.4,.6]) base.push(part(1.46,.18,.94,0,y,0,body));
  }
  for (const x of [-.72,.72]) for (const z of [-.46,.46]) base.push(part(.11,.64,.11,x,.41,z,strap));
  const segments=field?8:20;
  const lid=[dome(.5,1.48,0,lidColor,segments),part(1.54,.07,1.02,0,.035,.5,trim)];
  for (const s of [-1,1]) {
    if (field) {
      for (const z of [-.47,.47]) base.push(part(.14,.587,.065,s*.42,.411,z,strap));
    } else base.push(part(.14,.6,1,s*.42,.41,0,strap));
    lid.push(dome(.512,.15,s*.42,strap,segments),dome(.51,.05,s*.75,trim,segments));
  }
  // Lock plate on the front of the lid and the body.
  base.push(part(.3,.3,.07,0,.55,.49,strap));
  lid.push(part(.26,.16,.08,0,.02,1.01,strap));
  const lights=[part(1.56,.035,1.03,0,.728,0,lamp),part(.07,.12,.02,0,.53,.53,lamp),part(.1,.03,.02,0,.6,.53,lamp)];
  if (field) {
    lid.push(part(1.418,.02,.864,0,-.012,.5,strap),part(1.35,.025,.79,0,-.024,.5,lining));
    for(const s of [-1,1]) {
      lid.push(part(.088,.016,.363,0,0,0,strap).rotateY(s*.526).translate(s*.091,-.049,.5));
      lid.push(part(.026,.02,.61,s*.526,-.049,.5,trim));
    }
    // Corner shoes, recessed lock and a light that switches off on use.
    base.push(part(.23,.22,.025,0,.55,.536,trim));
    for (const x of [-.69,.69]) base.push(part(.18,.15,1.03,x,.14,0,strap));
    lights.push(tinted(new T.OctahedronGeometry(.15).scale(.84,1.36,.84).translate(0,1.4,0),lamp));
    lights.push(part(.1,.1,.02,0,0,0,lamp).rotateZ(.785).translate(0,.55,.556));
  }
  return { base: mergeGeometries(base), lid: mergeGeometries(lid), lights: mergeGeometries(lights) };
}

/** Quick spring release, with a small rebound against the hinge stop. */
function lidAngle(t: number) {
  return -1.92 * (1 - (1 - t) ** 3 * Math.cos(t * Math.PI * 3.2));
}

/** A faceted seal rises out of the lit tray. The light shafts taper out above the lid. */
function releaseEffect(style: ChestStyle) {
  const accent = new T.Color(...style.signal);
  const group = new T.Group(), seal = new T.Group();
  const crystal = new T.MeshStandardMaterial({ color: style === GOLD ? '#ff7a0a' : '#1ac3ff', flatShading: true,
    metalness: .68, roughness: .22, emissive: accent, emissiveIntensity: .065 });
  const rim = new T.MeshBasicMaterial({ color: style.lamp, toneMapped: false });
  seal.add(new T.Mesh(new T.OctahedronGeometry(.2).scale(1,1.38,1), crystal));
  for (const flip of [-1,1]) {
    const ring = new T.Mesh(new T.TorusGeometry(.32, .012, 5, 4), rim);
    ring.rotation.y = flip * .55;
    ring.scale.y = 1.15;
    seal.add(ring);
  }
  const pos: number[] = [], rgba: number[] = [];
  for (let i=0; i<17; i++) {
    const t = i/16-.5, x = t*.99, z = (i%3)*.1-.08;
    const width = i%3 === 0 ? .058 : .016, height = .35 + ((i*7)%17)*.046;
    for (const [s,h] of [[-1,0],[1,0],[1,1],[-1,0],[1,1],[-1,1]]) {
      pos.push((x+s*width)*(1+h*.64), h*height, z-h*.16);
      rgba.push(accent.r,accent.g,accent.b, h ? 0 : .68);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color', new T.Float32BufferAttribute(rgba,4));
  const rays = new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors:true, transparent:true, depthWrite:false,
    toneMapped:false, side:T.DoubleSide, forceSinglePass:true }));
  group.position.y = .75;
  group.add(rays, seal);
  group.visible = false;
  return {
    group,
    update(t: number) {
      group.visible = t > .04;
      const rise = 1 - (1-t)**3;
      seal.rotation.y = t * Math.PI * 1.45;
      seal.position.set(0, .48*rise + .1*Math.sin(t*Math.PI), .05);
      seal.scale.setScalar(Math.min(1, 4*t) * (.8 + .32*t));
      rays.scale.y = rise;
      rays.material.opacity = 1 - t*.46;
    },
    dispose() { crystal.dispose(); rim.dispose(); rays.material.dispose(); },
  };
}

/** The store can afford finer hardware than the instanced chests in the arena. */
export function crateModel(id: CrateId, animated = false) {
  const style = CRATE_STYLE[id], parts = chestParts(style, false);
  const lit = new T.MeshStandardMaterial({ vertexColors: true, metalness: style.metal, roughness: style.rough });
  const enamel = new T.MeshStandardMaterial({ vertexColors: true, metalness: .65, roughness: .24 });
  const signal = new T.MeshBasicMaterial({ color: new T.Color(...style.signal), toneMapped: false });
  const root = new T.Group(), hinge = new T.Group(), lock = new T.Group();
  hinge.position.set(0, .73, -.5);
  lock.position.set(0, .61, .545);
  root.add(new T.Mesh(parts.base, lit), hinge, lock, new T.Mesh(parts.lights, signal));
  hinge.add(new T.Mesh(parts.lid, lit));
  const { strap, trim } = style;
  const rivet = (x: number, y: number, z: number) =>
    tinted(new T.CylinderGeometry(.026, .031, .022, 8).rotateX(Math.PI / 2).translate(x, y, z), trim);
  const fittings = [box(1.56, .055, 1.03, 0, .145, 0, strap), box(1.56, .05, 1.03, 0, .68, 0, trim)];
  const bands = [dome(.505, .32, 0, trim), dome(.511, .245, 0, strap)];
  for (const side of [-1, 1]) {
    for (const x of [.42, .72]) for (const y of [.23, .6]) fittings.push(rivet(x * side, y, .515));
    fittings.push(box(.21,.105,1.08,side*.62,.055,0,trim),
      box(.1,.14,.56,side*.755,.405,0,trim), box(.095,.07,.45,side*.783,.41,0,strap));
    bands.push(dome(.511,.055,side*.32,trim), dome(.511,.055,side*.52,trim));
    if (id !== 'supply') {
      bands.push(dome(.518,.027,side*.65,strap));
      fittings.push(box(.035,.48,.97,.29*side,.415,0,strap));
    }
  }
  hinge.add(new T.Mesh(mergeGeometries(bands), enamel));
  lock.add(new T.Mesh(mergeGeometries([
    box(.32,.32,.083,0,0,0,trim).rotateZ(Math.PI / 4),
    box(.265,.265,.085,0,0,.026,strap).rotateZ(Math.PI / 4),
    box(.205,.205,.09,0,0,.044,trim).rotateZ(Math.PI / 4),
  ]), enamel), new T.Mesh(new T.OctahedronGeometry(.111).scale(1,1,.6).translate(0,0,.095), signal));
  const effect = animated ? releaseEffect(style) : null;
  if (effect) {
    const lining = [
      box(1.44,.03,.91,0,-.013,.5,strap),
      box(1.37,.03,.84,0,-.018,.5,trim),
      box(1.28,.03,.74,0,-.023,.5,'#18223c'),
    ];
    for (const side of [-1,1]) {
      lining.push(box(.043,.024,.76,side*.54,-.032,.5,strap));
      fittings.push(box(.055,.04,.84,side*.68,.737,0,trim));
    }
    hinge.add(new T.Mesh(mergeGeometries(lining), enamel));
    root.add(effect.group, new T.Mesh(mergeGeometries([
      box(1.46,.01,.89,0,.752,0,trim), box(1.38,.01,.78,0,.759,0,'#1c263c'),
    ]), enamel), new T.Mesh(new T.BoxGeometry(1.24,.008,.63).translate(0,.768,0), signal));
  }
  root.add(new T.Mesh(mergeGeometries(fittings), enamel));
  return {
    root,
    pose(pull: number, open: number) {
      lock.position.set(0, .61 - .32 * open, .545 + .095 * pull);
      lock.rotation.z = pull * Math.PI / 4;
      lock.scale.setScalar(1 - .52 * open);
      hinge.rotation.x = lidAngle(open);
      signal.color.setRGB(...style.signal).multiplyScalar(1 + pull * 1.6 * (1-open));
      effect?.update(open);
    },
    dispose() {
      root.traverse(o => { if (o instanceof T.Mesh) o.geometry.dispose(); });
      effect?.dispose();
      for (const m of [lit, enamel, signal]) m.dispose();
    },
  };
}

/** A gold beacon fades at its tip and stays visible above buildings. */
function beacon() {
  const shape = new T.CylinderGeometry(.13, .26, 18, 8, 6, true);
  const pts = shape.attributes.position;
  const rgba = new T.BufferAttribute(new Float32Array(4 * pts.count), 4);
  for (let i = 0; i < pts.count; i++) {
    const t = (pts.getY(i) + 9) / 18;
    rgba.setXYZW(i, 1, 1, 1, 1 - t*t);
  }
  shape.setAttribute('color', rgba);
  return shape.translate(0, 9.4, 0);
}

// Instanced draws for each kind of chest, including independently hinged lids.
export function chestField(parent:T.Group, map:MapDef, angles:readonly number[]) {
  const spots=map.royale!.chests;
  const pivot=new T.Matrix4(), matrix=new T.Matrix4();
  function kind(style:ChestStyle, ids:number[]) {
    if (!ids.length) return ()=>{};
    const parts=chestParts(style,true);
    function batch(geo:T.BufferGeometry, material:T.Material, shadows=true) {
      const mesh=new T.InstancedMesh(geo,material,ids.length);
      mesh.frustumCulled=false; mesh.castShadow=shadows; parent.add(mesh);
      return mesh;
    }
    const lit=new T.MeshStandardMaterial({vertexColors:true,metalness:style.metal*.7,roughness:style.rough+.12});
    const cases=batch(parts.base,lit), lids=batch(parts.lid,lit);
    const glow=new T.MeshBasicMaterial({color:new T.Color(...style.signal),toneMapped:false});
    const signals=batch(parts.lights,glow,false);
    const beam=style.beam ? batch(beacon(),
      new T.MeshBasicMaterial({color:style.beam,vertexColors:true,transparent:true,opacity:.17,depthWrite:false,blending:T.AdditiveBlending}),false) : null;
    const label = style.beam ? 'Gold' : 'Common';
    cases.name = label + ' caches';
    lids.name = label + ' lids';
    signals.name = label + ' markers';
    if (beam) beam.name = 'Gold beacons';
    const transforms=ids.map((id,n)=>{
      const {x,y,z}=spots[id];
      const yaw=angles[id];
      const k=style.fieldScale;
      const transform=new T.Matrix4().makeRotationY(yaw).setPosition(x,y+.026,z).scale(new T.Vector3(k,k,k));
      cases.setMatrixAt(n,transform);
      return transform;
    });
    const angle=new Float32Array(ids.length).fill(-1);
    return (opened:number[],dt:number,time:number,still:boolean)=>{
      let dirty=false;
      ids.forEach((id,n)=>{
        const target=opened[id]?1:0;
        if(angle[n]===target) return;
        dirty=true;
        angle[n]=still?target:Math.min(target,Math.max(0,angle[n])+dt*2);
        pivot.makeRotationX(lidAngle(angle[n])).setPosition(0,.73,-.5);
        lids.setMatrixAt(n,matrix.multiplyMatrices(transforms[n],pivot));
        const scale=target?0:1;
        pivot.makeScale(scale,scale,scale);
        signals.setMatrixAt(n,matrix.multiplyMatrices(transforms[n],pivot));
        if (beam) beam.setMatrixAt(n,pivot.setPosition(spots[id].x,spots[id].y+.02,spots[id].z));
      });
      if (dirty) {
        lids.instanceMatrix.needsUpdate=signals.instanceMatrix.needsUpdate=true;
        if (beam) beam.instanceMatrix.needsUpdate=true;
      }
      const pulse=still?1:.86+.14*Math.sin(time*4);
      glow.color.setRGB(style.signal[0]*pulse,style.signal[1]*pulse,style.signal[2]*pulse);
    };
  }
  const all=spots.map((_,i)=>i);
  const sets=[kind(BROWN,all.filter(i=>!spots[i].gold)),kind(GOLD,all.filter(i=>spots[i].gold))];
  for(const update of sets) update([],0,0,true);
  return (opened:number[],dt:number,time:number,still:boolean)=>{
    for(const update of sets) update(opened,dt,time,still);
  };
}

// A small illuminated pack and a matching marker, batched across all eliminations.
export function dropField(parent: T.Group, chestCount:number) {
  const box = (w:number,h:number,d:number,x:number,y:number,z:number) =>
    new RoundedBoxGeometry(w,h,d,2,.035).translate(x,y,z);
  function batch(parts:T.BufferGeometry[], material:T.Material) {
    const mesh = new T.InstancedMesh(mergeGeometries(parts), material, ROYALE_MAX+chestCount);
    mesh.frustumCulled = false;
    mesh.count = 0;
    parent.add(mesh);
    return mesh;
  }
  const pack = batch([box(.84,.51,.56,0,.32,0), box(.31,.1,.18,0,.61,0),
    ...[-1,1].map(s=>box(.15,.32,.5,s*.43,.24,0))],
    new T.MeshStandardMaterial({color:'#29324f', metalness:.3, roughness:.48}));
  const signal = batch([box(.87,.05,.6,0,.46,0),
    ...[-1,1].map(s=>box(.08,.51,.59,s*.28,.32,0)),
    box(.24,.056,.61,0,.28,0),box(.056,.24,.61,0,.28,0)],
    new T.MeshBasicMaterial({toneMapped:false}));
  const marker = batch([new T.OctahedronGeometry(.15).scale(1,1.42,1)],
    new T.MeshBasicMaterial({toneMapped:false,wireframe:true}));
  const beam = batch([new T.CylinderGeometry(.055,.16,2.4,8).translate(0,1.45,0)],
    new T.MeshBasicMaterial({transparent:true,opacity:.23,depthWrite:false,blending:T.AdditiveBlending}));
  const meshes = [pack,signal,marker,beam];
  const appeared = new Map<number, number>();
  const matrix = new T.Matrix4(), color = new T.Color();
  return (drops:LootDrop[], time:number, still:boolean) => {
    drops.forEach((drop,i)=>{
      const {x,y,z} = drop.pos;
      if (drop.owner === 0 && !appeared.has(drop.uid)) appeared.set(drop.uid, time);
      const age = Math.min(1, (time - (appeared.get(drop.uid) ?? time)) / .55);
      const lift = still ? 0 : (1 - age) ** 2 * Math.cos(age * Math.PI * 3);
      const raised = drop.owner === 0 ? .87 - .55 * lift : 0;
      matrix.makeRotationY(Math.atan2(x,z)).setPosition(x,y+.04+raised,z);
      color.set(drop.guns.length ? LOOT_TIERS[dropTier(drop)].color : '#55ffe0');
      for (const mesh of [pack,signal,beam]) mesh.setMatrixAt(i,matrix);
      for (const mesh of [signal,marker,beam]) mesh.setColorAt(i,color);
      const t = still ? 0 : time*2+i;
      marker.setMatrixAt(i,matrix.makeRotationY(t).setPosition(x,y+raised+1.36+.08*Math.sin(t),z));
    });
    for (const mesh of meshes) {
      mesh.count = drops.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  };
}
