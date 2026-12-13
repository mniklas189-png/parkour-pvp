import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Vec3, LootDrop, dropTier, LOOT_TIERS, ROYALE_MAX } from '@vr/shared';

// Three instanced draws for all the cases, including independently hinged lids.
export function chestField(parent:T.Group, spots:Vec3[]) {
  const box = (w:number,h:number,d:number,x:number,y:number,z:number,hex:string) => {
    const g = new RoundedBoxGeometry(w,h,d,1,.038).translate(x,y,z);
    const color=new T.Color(hex), attr=new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
    for(let i=0;i<attr.count;i++) attr.setXYZ(i,color.r,color.g,color.b);
    g.setAttribute('color',attr);
    return g;
  };
  const navy='#18263a', silver='#deefff', amber='#ff921b', yellow='#ffc642';
  const base=[box(1.46,.63,.94,0,.4,0,navy),box(1.5,.15,.98,0,.16,0,amber)];
  const lid=[box(1.52,.23,1,0,.13,.5,amber),box(1.37,.09,.83,0,.25,.5,yellow)];
  const lights=[box(1.54,.05,1.01,0,.728,0,silver)];
  for(const s of [-1,1]){
    base.push(box(.14,.59,1,s*.61,.41,0,yellow),
      box(.36,.34,.075,0,.47,s*.49,amber),box(.23,.24,.085,0,.47,s*.5,navy));
    lid.push(box(.15,.31,1.01,.61*s,.15,.5,navy));
    lights.push(box(.16,.05,.025,0,.47,s*.55,silver),box(.05,.16,.025,0,.47,s*.55,silver));
  }
  lights.push(box(.14,.14,.14,0,0,0,silver).rotateZ(.78).translate(0,1.36,0));
  function batch(parts:T.BufferGeometry[], glow=false) {
    const geo=mergeGeometries(parts);
    const mat=glow?new T.MeshBasicMaterial({color:'#69fff4',toneMapped:false}):new T.MeshStandardMaterial({vertexColors:true,metalness:.31,roughness:.43});
    const mesh=new T.InstancedMesh(geo,mat,spots.length);
    mesh.frustumCulled=false; mesh.castShadow=!glow; parent.add(mesh);
    return mesh;
  }
  const cases=batch(base), lids=batch(lid), signals=batch(lights,true);
  const pivot=new T.Matrix4(), matrix=new T.Matrix4(), angle=new Float32Array(spots.length);
  const transforms=spots.map(({x,y,z},i)=>{
    const transform=new T.Matrix4().makeRotationY(Math.atan2(x,z)).setPosition(x,y+.02,z);
    cases.setMatrixAt(i,transform);
    return transform;
  });
  return (opened:number[],dt:number,time:number,still:boolean)=>{
    for(let i=0;i<spots.length;i++){
      const target=opened[i]?1:0;
      angle[i]=still?target:Math.min(target,angle[i]+dt*3);
      const k=1-(1-angle[i])**3;
      pivot.makeRotationX(-1.88*k).setPosition(0,.73,-.5);
      lids.setMatrixAt(i,matrix.multiplyMatrices(transforms[i],pivot));
      const scale=target?0:1;
      pivot.makeScale(scale,scale,scale);
      signals.setMatrixAt(i,matrix.multiplyMatrices(transforms[i],pivot));
    }
    lids.instanceMatrix.needsUpdate=signals.instanceMatrix.needsUpdate=true;
    const pulse=still?1:.86+.14*Math.sin(time*4);
    (signals.material as T.MeshBasicMaterial).color.setRGB(.22,pulse,pulse);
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
