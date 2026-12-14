import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ChestDef, CrateId, LootDrop, dropTier, LOOT_TIERS, ROYALE_MAX } from '@vr/shared';

interface ChestStyle {
  body: string; trim: string; strap: string; lid: string; lamp: string;
  /** Signal glow colour [r, g, b] at full brightness, and the beacon behind gold chests. */
  signal: [number, number, number]; size: number; beam?: string; metal: number; rough: number;
}
// Everyday chests are weathered brown wood and iron. Gold chests are larger and shine a beacon skyward.
const BROWN: ChestStyle = { body: '#6a4125', trim: '#3a2616', strap: '#9ca2aa', lid: '#8a5832', lamp: '#ffd9a0', signal: [.22, 1, 1], size: 1, metal: .31, rough: .5 };
const GOLD: ChestStyle = { body: '#c8931c', trim: '#7a540c', strap: '#fff0a6', lid: '#f1c340', lamp: '#fff7cf', signal: [1, .82, .26], size: 1.2, beam: '#ffd45a', metal: .75, rough: .28 };
// Prime crates only exist in the shop: blued steel with ice-white fittings.
const STEEL: ChestStyle = { body: '#2c4a6e', trim: '#16263b', strap: '#d4e6ff', lid: '#3d6594', lamp: '#c8e8ff', signal: [.45, .82, 1], size: 1, metal: .6, rough: .32 };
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
const dome = (r:number,len:number,x:number,hex:string,squash=.6) =>
  tinted(new T.CylinderGeometry(r,r,len,20,1,false,0,Math.PI).rotateZ(Math.PI/2).scale(1,squash,1).translate(x,0,.5),hex);

/**
 * Chest geometry shared by the Battle Royale chests and the shop crates: planked body with iron
 * corners and straps, a domed lid that hinges at the back (lid parts are in hinge space), and glowing
 * seams, lock and marker.
 */
function chestParts(style: ChestStyle, marker: boolean) {
  const {body,trim,strap,lid:lidColor,lamp} = style;
  const base=[box(1.4,.6,.88,0,.41,0,trim),box(1.52,.13,1,0,.09,0,trim)];
  for (const y of [.2,.4,.6]) base.push(box(1.46,.18,.94,0,y,0,body));
  for (const x of [-.72,.72]) for (const z of [-.46,.46]) base.push(box(.11,.64,.11,x,.41,z,strap));
  const lid=[dome(.5,1.48,0,lidColor),box(1.54,.07,1.02,0,.035,.5,trim)];
  for (const s of [-1,1]) {
    base.push(box(.14,.6,1,s*.42,.41,0,strap));
    lid.push(dome(.512,.15,s*.42,strap),dome(.51,.05,s*.75,trim));
  }
  // Lock plate on the front of the lid and the body.
  base.push(box(.3,.3,.07,0,.55,.49,strap));
  lid.push(box(.26,.16,.08,0,.02,1.01,strap));
  const lights=[box(1.56,.035,1.03,0,.728,0,lamp),box(.07,.12,.02,0,.53,.53,lamp),box(.1,.03,.02,0,.6,.53,lamp)];
  if (marker) lights.push(box(.14,.14,.14,0,0,0,lamp).rotateZ(.78).translate(0,1.36,0));
  return { base: mergeGeometries(base), lid: mergeGeometries(lid), lights: mergeGeometries(lights) };
}

/** One crate for shop art: closed, or open with light pouring out. */
export function crateModel(id: CrateId, open: boolean): T.Group {
  const style = CRATE_STYLE[id], parts = chestParts(style, false);
  const lit = new T.MeshStandardMaterial({vertexColors:true,metalness:style.metal,roughness:style.rough});
  const root = new T.Group(), hinge = new T.Group();
  root.add(new T.Mesh(parts.base,lit), hinge);
  hinge.position.set(0,.73,-.5);
  hinge.rotation.x = open ? -1.95 : 0;
  hinge.add(new T.Mesh(parts.lid,lit));
  root.add(new T.Mesh(parts.lights,new T.MeshBasicMaterial({color:new T.Color(...style.signal),toneMapped:false})));
  if (open) root.add(new T.Mesh(new T.BoxGeometry(1.3,.04,.8).translate(0,.7,0),new T.MeshBasicMaterial({color:style.lamp,toneMapped:false})));
  return root;
}

// Instanced draws for each kind of chest, including independently hinged lids.
export function chestField(parent:T.Group, spots:ChestDef[]) {
  const pivot=new T.Matrix4(), matrix=new T.Matrix4();
  function kind(style:ChestStyle, ids:number[]) {
    if (!ids.length) return ()=>{};
    const parts=chestParts(style,true);
    function batch(geo:T.BufferGeometry, material:T.Material, shadows=true) {
      const mesh=new T.InstancedMesh(geo,material,ids.length);
      mesh.frustumCulled=false; mesh.castShadow=shadows; parent.add(mesh);
      return mesh;
    }
    const lit=new T.MeshStandardMaterial({vertexColors:true,metalness:style.metal,roughness:style.rough});
    const cases=batch(parts.base,lit), lids=batch(parts.lid,lit);
    const glow=new T.MeshBasicMaterial({color:new T.Color(...style.signal),toneMapped:false});
    const signals=batch(parts.lights,glow,false);
    const beam=style.beam ? batch(new T.CylinderGeometry(.16,.55,18,10,1,true).translate(0,9.4,0),
      new T.MeshBasicMaterial({color:style.beam,transparent:true,opacity:.2,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide}),false) : null;
    const transforms=ids.map((id,n)=>{
      const {x,y,z}=spots[id];
      const transform=new T.Matrix4().makeRotationY(Math.atan2(x,z)).setPosition(x,y+.02,z).scale(new T.Vector3(style.size,style.size,style.size));
      cases.setMatrixAt(n,transform);
      return transform;
    });
    const angle=new Float32Array(ids.length);
    return (opened:number[],dt:number,time:number,still:boolean)=>{
      ids.forEach((id,n)=>{
        const target=opened[id]?1:0;
        angle[n]=still?target:Math.min(target,angle[n]+dt*3);
        const k=1-(1-angle[n])**3;
        pivot.makeRotationX(-1.88*k).setPosition(0,.73,-.5);
        lids.setMatrixAt(n,matrix.multiplyMatrices(transforms[n],pivot));
        const scale=target?0:1;
        pivot.makeScale(scale,scale,scale);
        signals.setMatrixAt(n,matrix.multiplyMatrices(transforms[n],pivot));
        beam?.setMatrixAt(n,matrix.copy(pivot).premultiply(pivot.makeTranslation(spots[id].x,spots[id].y+.02,spots[id].z)));
      });
      lids.instanceMatrix.needsUpdate=signals.instanceMatrix.needsUpdate=true;
      if (beam) beam.instanceMatrix.needsUpdate=true;
      const pulse=still?1:.86+.14*Math.sin(time*4);
      glow.color.setRGB(style.signal[0]*pulse,style.signal[1]*pulse,style.signal[2]*pulse);
    };
  }
  const all=spots.map((_,i)=>i);
  const sets=[kind(BROWN,all.filter(i=>!spots[i].gold)),kind(GOLD,all.filter(i=>spots[i].gold))];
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
  const matrix = new T.Matrix4(), color = new T.Color();
  return (drops:LootDrop[], time:number, still:boolean) => {
    drops.forEach((drop,i)=>{
      const {x,y,z} = drop.pos;
      const raised = drop.owner === 0 ? .8 : 0;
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
