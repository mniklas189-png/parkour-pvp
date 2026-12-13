import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { WeaponId } from '@vr/shared';

// Reuse the authored rigs, animations, hand poses and worn metal materials.
const variants = {
  helix:   { rig:'kestrel', shell:0x47535d, detail:0x257788, glow:0x76ecff },
  quasar:  { rig:'p9',      shell:0x574e48, detail:0xb36a32, glow:0xffae56 },
  stratus: { rig:'wisp',    shell:0x768175, detail:0x333e39, glow:0xb5de93 },
  relay:   { rig:'hornet',  shell:0x484755, detail:0xb3372c, glow:0xff754f },
} as const;
type Variant = keyof typeof variants;
export const isVariant = (id: WeaponId): id is Variant => Object.hasOwn(variants,id);
export const baseRig = (id: Variant) => variants[id].rig;

export function variantModel(id: Variant, src:T.Group) {
  const root=src.clone(true);
  const body=root.getObjectByName('body') ?? root.children.find(c=>c.name.startsWith('body')) ?? root.children[0];
  const slide=root.getObjectByName('slide');
  const spec=variants[id];
  const material=(name:string,color:number,metalness=.48) =>
    new T.MeshStandardMaterial({name,color,metalness,roughness:.48});
  const shell=material('Polymer',spec.shell,.32);
  const edge=material('Metal',0x222632);
  const trim=material('Accent',spec.detail);
  const pin=material('Steel',0x939caa,.66);
  const led = new T.MeshStandardMaterial({name:'Signal',color:spec.glow,emissive:spec.glow,emissiveIntensity:.42});
  const layers=new Map<T.Material,T.BufferGeometry[]>();
  function add(mat:T.Material,g:T.BufferGeometry) {
    if (!layers.has(mat)) layers.set(mat,[]);
    layers.get(mat)!.push(g);
  }
  // Polygon coordinates are in the side view of the existing art, in millimetres.
  function plate(mat:T.Material, offset:number, thickness:number, outline:[number,number][]) {
    const path=new T.Shape(outline.map(([z,y])=>new T.Vector2(-z,y)));
    const shape=new T.ExtrudeGeometry(path,{depth:thickness,bevelSegments:1,bevelThickness:.55,bevelSize:.6});
    shape.rotateY(Math.PI/2);
    for(const sign of [-1,1]) add(mat,shape.clone().translate(sign*offset-(sign<0?thickness:0),0,0));
  }
  function streak(mat:T.Material,x:number,z:number,y:number,width:number,height:number,slant=0) {
    plate(mat,x,1,[[z,y],[z+width,y],[z+width+slant,y+height],[z+slant,y+height]]);
  }
  function studs(x:number,points:[number,number][]) {
    for(const sign of [-1,1]) for(const [z,y] of points)
      add(pin,new T.CylinderGeometry(1.7,1.7,1.3,6).rotateZ(Math.PI/2).translate(x*sign,y,z));
  }
  if (id==='helix') {
    plate(shell,21,8,[[-488,6],[-455,-8],[-254,-8],[-211,17],[-220,47],[-455,49],[-488,36]]);
    plate(edge,29,1,[[-447,12],[-298,12],[-272,37],[-426,37]]);
    for(let i=0;i<7;i++) streak(shell,30,-439+20*i,12,8,25,20);
    for(let i=0;i<2;i++) streak(trim,29,-260+18*i,4,10,42,16);
    plate(shell,22,6,[[-181,-9],[-118,-22],[33,-8],[64,17],[42,51],[-145,51],[-182,26]]);
    streak(edge,28,-139,6,142,24,17);
    streak(trim,29,-112,11,90,4,4);
    for (let i=0;i<2;i++) streak(led,29,-118+i*52,19,42,3,3);
    studs(29,[[-153,30],[-102,-10],[34,12],[-466,20],[-272,1]]);
  } else if (id==='quasar') {
    plate(shell,12,5,[[-108,-14],[-80,-21],[21,-16],[70,-12],[80,11],[61,16],[-100,16]]);
    streak(trim,17,-92,7,130,6,6);
    streak(edge,17,-101,-10,65,13,6);
    for(let i=0;i<4;i++) streak(shell,18,-99+i*15,-10,6,13,7);
    for(let i=0;i<4;i++) streak(edge,17,28+i*9,-11,4,21,10);
    streak(led,17,-18,-4,19,3,3);
    studs(18,[[-72,-14],[17,0],[69,4]]);
  } else if (id==='stratus') {
    plate(shell,16,7,[[-276,18],[-231,-11],[-113,-14],[-75,0],[64,-3],[95,16],[70,55],[-210,53],[-264,40]]);
    plate(edge,23,1,[[-233,8],[-130,8],[-96,41],[-200,41]]);
    for(let i=0;i<5;i++) streak(shell,24,-230+i*20,8,9,33,33);
    streak(trim,23,-90,10,121,25,17);
    for(let i=0;i<3;i++) streak(pin,25,-67+i*14,12,6,20,14);
    streak(led,24,15,16,9,4);
    studs(24,[[-251,22],[-127,0],[61,16],[-99,45]]);
  } else {
    plate(shell,12,4,[[-110,13],[-106,-12],[-58,-15],[48,-14],[81,-4],[81,13]]);
    streak(edge,16,-107,-11,74,22,5);
    for(let i=0;i<3;i++) streak(trim,17,-100+i*18,-10,10,20,11);
    streak(trim,16,-12,6,80,5,-4);
    for(let i=0;i<3;i++) streak(led,16,29+i*10,-6,5,4,1);
    studs(17,[[8,-5],[68,1]]);
  }
  const parent=(id==='quasar'||id==='relay') && slide ? slide : body;
  for(const [mat,parts] of layers) {
    const g=mergeGeometries(parts.map(p=>p.index?p.toNonIndexed():p));
    const mesh=new T.Mesh(g.scale(.001,.001,.001),mat);
    mesh.frustumCulled=false;
    parent.add(mesh);
  }
  if(id==='helix'||id==='quasar') {
    // A small inset status dial replaces the old floating neon effect.
    const dial=new T.Group();
    dial.name='reactor';
    dial.position.set(0,id==='helix'?.024:.002,id==='helix'?-.485:-.113);
    const r=id==='helix'?.019:.009;
    dial.add(new T.Mesh(new T.TorusGeometry(r,.0012,5,22,Math.PI*1.35),trim));
    dial.add(new T.Mesh(new T.BoxGeometry(.002,.003,.003),led).translateX(r));
    parent.add(dial);
  }
  return root;
}
