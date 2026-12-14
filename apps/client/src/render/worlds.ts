import { PINES, ROYALE_HALF as HALF } from '@vr/shared';
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function randomStream(seed: number) {
  return () => (seed = seed * 16807 % 2147483647) / 2147483647;
}
const tau = 2 * Math.PI;
const v = (x:number,y:number,z:number) => new T.Vector3(x,y,z);

function paint(ctx: CanvasRenderingContext2D) {
  const tex = new T.CanvasTexture(ctx.canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Batch the island silhouettes, palms and rigging by vertex color.
function landscape(group: T.Group) {
  const pieces: T.BufferGeometry[] = [];
  function add(shape: T.BufferGeometry, color: string) {
    const geo = shape.index ? shape.toNonIndexed() : shape;
    geo.deleteAttribute('uv');
    const rgb = new T.Color(color), attr = new T.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3);
    for(let i=0;i<attr.count;i++) attr.setXYZ(i,rgb.r,rgb.g,rgb.b);
    geo.setAttribute('color',attr);
    pieces.push(geo);
  }
  function line(a:T.Vector3,b:T.Vector3,r:number,color:string) {
    const dir = b.clone().sub(a), m = a.clone().lerp(b,.5);
    add(new T.CylinderGeometry(r*.88,r,dir.length(),7)
      .applyQuaternion(new T.Quaternion().setFromUnitVectors(v(0,1,0),dir.normalize()))
      .translate(m.x,m.y,m.z), color);
  }
  function finish() {
    const m = new T.Mesh(mergeGeometries(pieces), new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,flatShading:true}));
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  return {add,line,finish};
}

export function lagoonScenery() {
  const group = new T.Group(), rand = randomStream(133), land = landscape(group);
  const reach = 460;
  const water = new T.Mesh(new T.PlaneGeometry(reach,reach).rotateX(-Math.PI/2),new T.ShaderMaterial({
    uniforms:{time:{value:0}},
    vertexShader:`varying vec3 p;
      void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float time; varying vec3 p;
      void main(){
        vec2 st=p.xz*1.6;
        float a=sin(st.x+sin(1.7*st.y+time*.56)+time*.3), b=sin(st.y+sin(st.x*1.2-time*.31));
        float ridges=pow(1.-abs(a+b)*.5,13.);
        float foam=pow(max(0.,a*b),14.);
        float depth=smoothstep(12.,60.,length(p.xz)+8.*a);
        vec3 col=mix(vec3(.027,.69,.63),vec3(.008,.22,.46),depth);
        col+=ridges*.09+foam*.36;
        col=mix(col,vec3(.58,.91,1.),smoothstep(42.,144.,distance(p,cameraPosition)));
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`
  }));
  water.position.y=.075;
  group.add(water);
  function palm(x:number,y:number,z:number,h:number) {
    const tip = v(x,y+h,z);
    for(let i=0;i<12;i++){
      const a=i*2.4, len=h*(.55+rand()*.31), verts:number[]=[];
      for(let j=0;j<=7;j++){
        const k=j/7, w=Math.sin(k*Math.PI)*len*.105, d=k*len;
        const height = tip.y + len*(k*(1.2-i*.05)-k*k*1.29);
        for(const s of [-1,0,1]) verts.push(x+d*Math.cos(a)-s*w*Math.sin(a), height - .7*Math.abs(s*w), z+d*Math.sin(a)+s*w*Math.cos(a));
      }
      const geo=new T.BufferGeometry(), idx:number[]=[];
      for(let j=0;j<7;j++)for(let q=0;q<2;q++){const k=j*3+q;idx.push(k,k+1,k+3,k+3,k+1,k+4);}
      geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));geo.setIndex(idx);geo.computeVertexNormals();
      land.add(geo,['#77be50','#2c9960','#137364','#479937'][i%4]);
    }
    for(let i=0;i<4;i++) land.add(new T.IcosahedronGeometry(.28).translate(x+Math.sin(i*1.6)*.3,y+h-.2,z+Math.cos(i*1.6)*.3),'#774120');
  }
  // Volcanic stacks offshore, with a clear view out over the bay.
  for(let i=0;i<33;i++){
    const a=rand()*tau, d=57+rand()*49,
      x=d*Math.cos(a), z=d*Math.sin(a), h=3+rand()**2*27;
    land.add(new T.DodecahedronGeometry(1).rotateY(a).scale(6+h*.3,h,7+h*.27).translate(x,-.3,z),'#ba7860');
    land.add(new T.DodecahedronGeometry(1).rotateY(a).scale(5+h*.2,h*.33,5+h*.2).translate(x,h*.69,z),'#348367');
  }
  for(const s of [-1,1]) {
    for(const i of [7,19]) {
      palm(s*37,1.5,-s*i,5);
      palm(s*37,1.5,s*i,7);
      land.line(v(37*s,1.5,s*i),v(37*s,8.5,s*i),.38,'#85502f');
    }
    const x=s*10,z=s*12;
    // Curved regatta sails with contrasting team crests.
    const ctx=document.createElement('canvas').getContext('2d')!;
    ctx.canvas.width=512;ctx.canvas.height=384;
    ctx.fillStyle = s>0?'#006580':'#ef4628'; ctx.fillRect(0,0,512,384);
    ctx.fillStyle='#ffefbc';
    for (const y of [16,350]) ctx.fillRect(0,y,512,13);
    ctx.translate(256,165);ctx.rotate(Math.PI/4);ctx.fillRect(-67,-67,134,134);
    ctx.fillStyle=s>0?'#14b8bd':'#ff9b27';ctx.fillRect(-39,-39,78,78);
    const sail=new T.PlaneGeometry(9.8,6,16,10);
    const pos=sail.attributes.position;
    for(let j=0;j<pos.count;j++) {
      const px=pos.getX(j),py=pos.getY(j);
      pos.setXYZ(j,px*(1-.12*(py+3)/6),py+.35*Math.cos(px*.64),.8+1.6*Math.cos(py*.51)*Math.cos(px*.31));
    }
    sail.computeVertexNormals();
    const sheet=new T.Mesh(sail,new T.MeshStandardMaterial({map:paint(ctx),side:T.DoubleSide}));
    sheet.position.set(x,8.6,z);sheet.rotation.y=-s*Math.PI/2;sheet.castShadow=true;group.add(sheet);
    for(const t of [-1,1]) {
      land.line(v(x,12.3,z+t*5),v(x+s*7,2.4,z+t*3.7),.044,'#462834');
      land.line(v(x,12.3,z+t*5),v(x-s*9,2.4,z+t*3.7),.044,'#462834');
      land.line(v(x-s*12,2.25,z+t*4),v(x+s*12,2.25,z+t*4),.13,'#422a31');
    }
    for(let i=0;i<18;i++) {
      const a=rand()*tau, d=rand()*1.9;
      land.add(new T.DodecahedronGeometry(.66+rand()*.65).scale(1,.75,1).translate(9*s+Math.cos(a)*d,5.25,Math.sin(a)*d),'#bb7652');
    }
  }
  land.finish();
  group.userData.animate=(t:number)=>{water.material.uniforms.time.value=t;};
  return group;
}

export function orbitScenery() {
  const group = new T.Group(), rand=randomStream(62);
  const stars:number[]=[];
  for(let i=0;i<4300;i++){
    const a=rand()*tau,y=rand()*2-1,r=Math.sqrt(1-y*y);
    stars.push(240*r*Math.sin(a),240*y,240*r*Math.cos(a));
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(stars,3));
  group.add(new T.Points(geo,new T.PointsMaterial({size:1.55,sizeAttenuation:false,color:'#b3dfff',fog:false})));
  const ctx=document.createElement('canvas').getContext('2d')!;
  ctx.canvas.width=1024;ctx.canvas.height=512;
  const g=ctx.createLinearGradient(0,0,0,512);
  ['#53318c','#924491','#ff9685','#fa405a','#662991','#20194b'].forEach((col,i)=>g.addColorStop(i/5,col));
  ctx.fillStyle=g;ctx.fillRect(0,0,1024,512);
  for(let i=0;i<440;i++){
    ctx.fillStyle=rand()>.5?'#ffdab229':'#44184938';
    ctx.fillRect(0,rand()*512,1024,rand()*6+.5);
  }
  const planet=new T.Group();
  planet.position.set(-78,40,-106);planet.rotation.z=-.36;
  const globe=new T.Mesh(new T.SphereGeometry(43,72,48),new T.MeshStandardMaterial({map:paint(ctx),fog:false,roughness:1}));
  planet.add(globe);
  for(const [r,w] of [[52,2],[55,9],[65,1],[69,.7],[72,4]]) {
    const ring=new T.Mesh(new T.RingGeometry(r,r+w,128),new T.MeshBasicMaterial({color:'#ffad9d',side:T.DoubleSide,transparent:true,opacity:.38+rand()*.38,fog:false}));
    ring.rotation.x=Math.PI/2;planet.add(ring);
  }
  group.add(planet);
  const core=new T.Group();core.position.y=15;group.add(core);
  for(let i=0;i<3;i++){
    const hoop=new T.Mesh(new T.TorusGeometry(2.6+i*.67,.095,7,72),new T.MeshBasicMaterial({color:i===1?'#ff65aa':'#5eeaff'}));
    hoop.rotation.set(.63*i,.47*i,0);core.add(hoop);
  }
  core.add(new T.Mesh(new T.IcosahedronGeometry(1.84,1),new T.MeshBasicMaterial({color:'#68fcff',wireframe:true})));
  for(const s of [-1,1]){
    const moon=new T.Mesh(new T.IcosahedronGeometry(13,1),new T.MeshStandardMaterial({color:'#7270a1',flatShading:true,fog:false}));
    moon.position.set(105*s,21,59*s);group.add(moon);
  }
  const outer = new T.Mesh(new T.TorusGeometry(53,1.2,8,96),new T.MeshStandardMaterial({color:'#896bce'}));
  outer.rotation.x=1.77;outer.position.y=-5;group.add(outer);
  group.userData.animate=(t:number)=>{
    core.rotation.set(.3*t,.45*t,0);
    core.position.y=15+.55*Math.sin(t);
    globe.rotation.y=t*.015;
  };
  return group;
}

export function alpineScenery() {
  const group = new T.Group(), land = landscape(group), rand = randomStream(267);
  // Jagged layers of snow and exposed basalt beyond the fences.
  for (let i=0; i<130; i++) {
    const a=i/130*tau, x=Math.cos(a), z=Math.sin(a);
    const d=(HALF+34+rand()*40)/Math.max(Math.abs(x),Math.abs(z));
    const h=40+rand()*90, width=30+rand()*34;
    const peak = new T.ConeGeometry(1,1,7).rotateY(a).scale(width,h,width).translate(x*d,h/2-3,z*d);
    land.add(peak,'#7385a1');
    const cap = new T.ConeGeometry(1,1,7).rotateY(a).scale(width*.57,h*.53,width*.57).translate(x*d,h*.74-3,z*d);
    land.add(cap,'#e4f6ff');
  }
  for(const [x,z,height] of PINES) {
    land.line(v(x,0,z),v(x,height,z),.52,'#543740');
    for(let i=0;i<4;i++) {
      const r=height*(.26-.042*i), h=height*.36, y=height*(.43+.164*i);
      land.add(new T.ConeGeometry(r,h,7).translate(x,y,z),'#124257');
      land.add(new T.ConeGeometry(r*.95,h*.93,7).translate(x,y+h*.09,z),'#e0faff');
    }
  }
  // Observatory dome, orange bands and a sky-blue lit slit.
  land.add(new T.SphereGeometry(6.7,20,10,0,tau,0,Math.PI/2).translate(-58,14.25,57),'#e8fafc');
  land.add(new T.TorusGeometry(6.75,.54,6,24,Math.PI).translate(-58,14.25,57),'#2d5366');
  land.add(new T.TorusGeometry(7.26,.12,6,24,Math.PI).translate(-58,14.25,57),'#24edff');
  for(const y of [16,20,24]) land.add(new T.TorusGeometry((28-y)*.34,.27,6,12).rotateX(Math.PI/2).translate(0,y,0),'#ff6721');
  for(const side of [-1,1]) {
    // Suspended gondolas spanning the central concourse.
    const z=side*17;
    land.line(v(-110,26,z),v(110,26,z),.085,'#192f52');
    for(const x of [-77,-34,18,65]) {
      const px=x*side;
      land.line(v(px,23,z),v(px,26,z),.11,'#293750');
      land.add(new T.BoxGeometry(4,3,3).translate(px,21.5,z),'#da481c');
      land.add(new T.BoxGeometry(4.1,1.3,3.1).translate(px,21.9,z),'#0a3846');
      land.add(new T.BoxGeometry(4.2,.3,3.2).translate(px,23,z),'#ffffff');
    }
  }
  land.finish();
  return group;
}

/** A translucent double-sided curtain visible from either side of the safe circle. */
export function stormWall() {
  const mat = new T.ShaderMaterial({
    uniforms: { time: { value: 0 } }, side:T.DoubleSide, transparent:true, depthWrite:false,
    vertexShader:`varying vec2 tex; void main(){
      tex=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader:`uniform float time; varying vec2 tex;
    void main(){
      float y=tex.y;
      float stripes=pow(.5+.5*cos(tex.x*502.655 + y*6. - time*1.6),9.);
      float wave=pow(.5+.5*cos(y*103. -time*2.8),18.);
      float glow=exp(-max(0.,y-.023)*43.);
      vec3 color=mix(vec3(.33,.16,1.),vec3(.39,.91,1.),glow+stripes*.46+wave*.3);
      gl_FragColor=vec4(color,(.31+glow*.52+stripes*.16+wave*.24)*(1.-smoothstep(.38,1.,y)));
    }`,
  });
  const wall = new T.Mesh(new T.CylinderGeometry(1,1,80,160,1,true),mat);
  wall.position.y = 38;
  wall.visible = false;
  return wall;
}

type Prop = [number, number, number];

/** Flat-topped mesas ringing the square arena, hot-air balloons over the corners, cacti on the sand. */
export function desertScenery(half: number, cacti: Prop[]) {
  const group = new T.Group(), land=landscape(group), rand=randomStream(771);
  for (let i=0;i<150;i++) {
    const a=i/150*tau, x=Math.cos(a), z=Math.sin(a);
    const radius=(half+30+rand()*60)/Math.max(Math.abs(x),Math.abs(z));
    let y=-4;
    const r=15+rand()*16, h=24+rand()*58;
    for(const [j,color] of ['#8d4a2c','#c56a34','#a3553a','#dc8a4c','#f4b575'].entries()) {
      const height=h*[.44,.2,.08,.23,.05][j];
      const width=r*(1-j*.11);
      land.add(new T.CylinderGeometry(width*.89,width,height,7).rotateY(a)
        .translate(x*radius,y+height/2,z*radius),color);
      y+=height;
    }
  }
  for (const s of [-1,1]) for (const t of [-1,1]) {
    const x=(half-60)*s, z=(half-30)*t, y=75+rand()*30;
    for(let j=0;j<12;j++) land.add(new T.SphereGeometry(10,4,12,j*tau/12,tau/12)
      .scale(1,1.32,1).translate(x,y,z),j%2 ? '#fff1d8' : s*t>0?'#e0472f':'#1a7f9c');
    land.add(new T.BoxGeometry(3.4,2.6,3.4).translate(x,y-18,z),'#593032');
    for (const k of [-1,1]) land.line(v(x+k,y-18,z),v(x+k*4,y-11,z),.17,'#462124');
  }
  for (const [x,z,h] of cacti) {
    land.line(v(x,0,z),v(x,h,z),.36,'#3f7f4a');
    for (const k of [-1,1]) {
      if (rand() < .3) continue;
      const y=h*(.3+rand()*.3), d=rand()<.5;
      const ax=d?k:0, az=d?0:k;
      land.line(v(x,y,z),v(x+ax*.9,y+.2,z+az*.9),.22,'#4a9154');
      land.line(v(x+ax*.9,y+.1,z+az*.9),v(x+ax*.9,y+1.3,z+az*.9),.23,'#4a9154');
    }
  }
  land.finish();
  return group;
}

/** Green mountains beyond the fence and a pine and birch forest inside it. */
export function forestScenery(half: number, trees: Prop[]) {
  const group = new T.Group(), land = landscape(group), rand = randomStream(4410);
  for (let i=0; i<160; i++) {
    const a=i/160*tau, x=Math.cos(a), z=Math.sin(a);
    const d=(half+40+rand()*60)/Math.max(Math.abs(x),Math.abs(z));
    const h=50+rand()*110, width=34+rand()*40;
    land.add(new T.ConeGeometry(1,1,7).rotateY(a).scale(width,h,width).translate(x*d,h/2-3,z*d),'#55705a');
    land.add(new T.ConeGeometry(1,1,7).rotateY(a).scale(width*.9,h*.5,width*.9).translate(x*d,h*.25-3,z*d),'#3e6a3b');
    if (h > 120) land.add(new T.ConeGeometry(1,1,7).rotateY(a).scale(width*.4,h*.32,width*.4).translate(x*d,h*.84-3,z*d),'#eef6f6');
  }
  for (const [n,[x,z,height]] of trees.entries()) {
    if (n % 5 === 4) {
      // Birch: pale trunk, round canopy.
      land.line(v(x,0,z),v(x,height*.75,z),.32,'#e8e2d6');
      land.add(new T.IcosahedronGeometry(height*.24,0).scale(1,1.25,1).translate(x,height*.78,z),'#7fae45');
      land.add(new T.IcosahedronGeometry(height*.16,0).translate(x+height*.1,height*.62,z-height*.06),'#93bf52');
      continue;
    }
    land.line(v(x,0,z),v(x,height,z),.45,'#5a3b2a');
    for(let i=0;i<4;i++) {
      const r=height*(.27-.045*i), h=height*.36, y=height*(.36+.17*i);
      land.add(new T.ConeGeometry(r,h,7).translate(x,y,z),i%2 ? '#2f6b3a' : '#24583a');
    }
  }
  land.finish();
  return group;
}
