import { Group } from 'three';
import { Batch, type Point } from './batch';
import { INK, MILK, randomStream, TAU } from './direction';
import type { SceneKit } from './kit';

function windFarm({ map, detail:g, lit, distant, group, motion, low }: SceneKit) {
  const rand = randomStream(79);
  distant.box(0,-17,0,1700,1,1700,'#468cb6');
  for (let i=0; i<270; i++) {
    // Sunlit streaks on the sea.
    const a = i*22.2;
    distant.box(108*Math.cos(a),-16.49,Math.sin(a*1.4)*160,1+i%6,.02,.4,'#7fcadd');
  }
  // Small offshore islands with pale surf at their edges.
  for (let i=0; i<55; i++) {
    const x = (rand()>.5?1:-1)*(20+rand()*120), z = rand()*320-160, r = 5+rand()*14;
    distant.drum(x,-17,z,r+2,.7,'#86dfe2',r+1);
    distant.drum(x,-16.3,z,r,2,'#ffecbb',r*.92);
    const rise = 3+rand()*10;
    distant.drum(x,-14.3,z,r*.82,rise,'#44917d',r*.54);
    for (let j=0; j<4; j++) {
      const px = x+r*.23*Math.sin(j*2.7), pz = z+r*.25*Math.cos(j*2.7);
      distant.drum(px,rise-14.4,pz,r*.33,2+Math.sin(j)*1.5,j%2 ? '#6eb48b':'#55a782',1,7);
    }
  }
  for (const side of [-1,1]) for (let i=0; i<7; i++) {
    const x = side*(32+rand()*22), z = 94-i*34+rand()*6, y = 16+rand()*23;
    const white = '#adcbdc';
    g.drum(x,-17,z,2.4,y+17,white,.76);
    g.drum(x,y-5,z,1.04,1.3,'#f66025',.95);
    g.rod([x,y,z-3],[x,y,z+1.6],1.22,white,.91,12,true);
    g.rod([x,y,z+1.6],[x,y,z+3.1],.91,'#ff6c30',.14,10,true);
    const rotor = new Group(), blades = new Batch();
    rotor.position.set(x,y,z+1.3);
    for (let k=0; k<3; k++) {
      const a = TAU*k/3;
      const at = (u:number,v:number):Point => [u*Math.cos(a)-v*Math.sin(a),u*Math.sin(a)+v*Math.cos(a),0];
      blades.face([at(-.36,0),at(.36,0),at(1.3,4),at(.13,14),at(-.59,14),at(-.91,4)],white);
      blades.face([at(-.59,14),at(.13,14),at(-.18,16),at(-.54,16)],'#ff622e');
    }
    blades.add(rotor,'Turbine blades','detail');
    group.add(rotor);
    motion.push(t => { rotor.rotation.z = i*1.1 + t*.47; });
  }
  for (const {x,y,z,radius} of map.trial!.hoops!) {
    const n = low ? 32 : 48;
    const point = (angle:number, r:number, depth=0):Point => [x+r*Math.cos(angle),y+r*Math.sin(angle),z+depth];
    for (let i=0; i<n; i++) {
      const a = TAU*i/n, b = TAU*(i+1)/n;
      g.rod(point(a,radius+.33),point(b,radius+.33),.35,i%4===0 ? '#f07323' : INK);
      lit.rod(point(a,radius,.16),point(b,radius,.16),.1,'#76ffff');
      if (i%4!==0) lit.rod(point(a,radius+.41,.34),point(b,radius+.41,.34),.074,'#ffdd50');
    }
    for (const s of [-1,1]) {
      g.box(x+s*(radius+.5),y,z,1,1.6,1,INK);
      lit.box(x+s*(radius+.5),y,z+.51,.55,.72,.07,MILK);
    }
  }
}

function mill({ detail:g, lit, gfx, low }: SceneKit) {
  const rand = randomStream(516), coal = '#39253a', steel = '#674555', brass = '#c95f27';
  lit.box(0,-1,0,220,1,360,'#ff5323');
  for (let i=0; i<150; i++) lit.box(rand()*100-50,-.45,rand()*270-135,rand()*3,.06,2+rand()*12,'#ff9b31');
  for (const side of [-1,1]) {
    const near = 11*side;
    for (const y of [10,13,16]) g.rod([near,y,118],[near,y,-143],1.18,y===13?brass:steel);
    for (let i=0; i<14; i++) {
      const z = 108-i*19, x = side*(21+rand()*6), h = 24+rand()*21;
      g.drum(x,0,z,7,h,steel,6,12);
      g.drum(x,h,z,6,4,coal,3,12);
      g.drum(x,h+4,z,3,9,brass,2.5);
      lit.drum(x,h+12,z,2.61,.56,'#ffb950');
      for (let y=5; y<h; y+=7) {
        g.drum(x,y,z,7.16,1.4,coal);
        lit.drum(x,y+1,z,7.19,.25,'#ff8634');
      }
      if (!low) for (const dx of [-3,0,3]) g.rod([x+dx,4,z+6.6],[x+dx,h,z+6.6],.36,brass);
      g.box(near,14,z,3.8,29,3.6,coal);
      g.box(near,25,z,2.6,7,3.68,brass);
      gfx.wall('number',String(i+1).padStart(2,'0'),near,25,z+1.88,0,2.35,2.2,MILK);
      lit.box(near-side*1.94,15,z,.14,26,.36,'#ffb233');
      if (i%2===0) {
        for (const y of [30,33]) g.box(0,y,z,29,.52,1.24,coal);
        for (let j=-12; j<12; j+=4) g.rod([j,30,z],[j+2,33,z],.22,brass);
        lit.box(0,29.64,z,11,.16,.28,'#ffbe56');
      }
    }
  }
}

function vault({ detail:g, lit, distant, gfx }: SceneKit) {
  const rand = randomStream(1405), mint = '#4dffb0', lilac = '#9972ff';
  distant.box(-3,-8,0,300,1,390,'#19163f');
  for (const side of [-1,1]) for (let i=0; i<33; i++) {
    const z = 126-i*9, x = -3+side*(17+rand()*14), h = 27+rand()*37;
    const colour = i%3 ? lilac : mint;
    g.box(x,h/2-4,z,7,h+8,7,'#211d49');
    g.box(x,h/2,z,7.2,h-4,5.7,'#343066');
    lit.box(x,h-2,z,7.3,.27,7.2,colour);
    lit.box(x-3.63*side,h/2,z,.17,h*.89,.48,colour);
    for (let y=5; y<h-3; y+=5) g.box(x,y,z,7.5,.51,7.6,'#171330');
    if (i%3) continue;
    // Successive tilted portal frames over the track.
    for (const r of [12,12.9]) for (let j=0; j<6; j++) {
      const at = (u:number):Point => [-3+r*Math.cos(TAU*u/6+i*.13),34+r*Math.sin(TAU*u/6+i*.13),z];
      g.rod(at(j),at(j+1),.47,'#181332');
      const a = at(j), b = at(j+1);
      lit.rod([a[0],a[1],z+.46],[b[0],b[1],z+.46],.087,colour);
    }
  }
  for (const [x,z,side] of [[-5.54,75,1],[-.46,41,-1]]) {
    const a=side*Math.PI/2;
    g.box(x,34.45,z+5,.06,1.85,7.2,INK);
    gfx.wall('wall','WALL RUN',x+side*.05,34.45,z+5,a,7,1.7,MILK);
    g.box(x,34.45,z-1,.06,1.85,4.2,INK);
    gfx.wall('wall','KICK',x+side*.05,34.45,z-1,a,4,1.7,mint);
    for (const dz of [-3.35,1.27]) lit.box(x,34.5,z+dz,.08,4.9,.18,mint);
  }
}

/** Draw the beams directly from the server collision bounds. */
function beams({ map, detail:g, lit, gfx }: SceneKit) {
  const grids = map.trial!.lasers!;
  for (const grid of grids) {
    const {x,y,z,bottom,top,width} = grid;
    const count = Math.ceil((top-bottom)/.39);
    for (let i=0; i<=count; i++) {
      const dy = bottom+(top-bottom)*i/count;
      lit.box(x,y+dy,z,width,.12,.12,'#ff1238');
      lit.box(x,y+dy,z+.064,width,.038,.016,'#ffb793');
    }
    for (const s of [-1,1]) {
      const edge = x+s*(width/2+.1);
      g.box(edge,y+(top+bottom)*.5,z,.24,top-bottom+.48,.53,INK);
      lit.box(edge,y+(top+bottom)*.5,z+.28,.08,top-bottom+.13,.04,'#ff3b48');
    }
    if (bottom > 3 || width<3) continue;
    const label = bottom>1 ? 'SLIDE' : top>4 ? (x>0?'LEFT':'RIGHT') : 'JUMP';
    const w = Math.min(width-.3,4);
    if (label==='JUMP') gfx.floor('wall',label,x,y+.074,z+1.84,0,w,1.32,MILK);
    else {
      const h = label==='SLIDE' ? 2.43 : 3.03;
      g.box(x,y+h,z+.1,w+.3,1,.1,INK);
      gfx.wall('wall',label,x,y+h,z+.17,0,w,.96,MILK);
    }
  }
}

export function challengeCourses(kit: SceneKit) {
  const { map, detail:g, gfx } = kit;
  if (map.id==='cloudbreak') windFarm(kit);
  if (map.id==='foundry') mill(kit);
  if (map.id==='deadlock') vault(kit);
  if (map.trial?.lasers) beams(kit);
  const slide = map.id==='cloudbreak' ? [4,26.24,-31.74] : map.id==='foundry' ? [3,22.24,-27.74] : undefined;
  if (slide) {
    const [x,y,z] = slide;
    g.box(x,y,z,3.5,1.06,.08,INK);
    gfx.wall('wall','SLIDE',x,y,z+.05,0,3.45,1,MILK);
  }
}
