import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Vec3 } from '@vr/shared';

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
