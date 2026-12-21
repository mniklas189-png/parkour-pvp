import { BF } from '../physics/brush';
import { ROYALE_MAP, ROYALE_HALF as H } from '../game/royale';
import { B, box, clip, container, crate, pad, ramp, strip, tower, wall } from './kit';
import { buildRing, caches, Palette, RingPlan } from './districts';
import { MapDef } from './types';

// A snow valley, 392 m across. The clock tower in the middle spans the last safe zone, and twelve
// districts wrap around the original 196 m core.
const b: B = [box(0,-2,0,2*H+4,2,2*H+4,'snow')];
for (const s of [-1,1]) {
  b.push(clip((H+1)*s,0,0,2,64,2*H+4),clip(0,0,(H+1)*s,2*H+4,64,2),
    box((H-1)*s,0,0,2,1.3,2*H,'concrete_dark'),box(0,0,(H-1)*s,2*H-4,1.3,2,'concrete_dark'),
    strip((H-1)*s,1.3,0,2,.07,2*H,'metal_yellow'),strip(0,1.3,(H-1)*s,2*H-4,.07,2,'metal_yellow'));
  // Cross-country tracks and a suspended concourse, with routes both over and under it.
  b.push(strip(0,.01,53*s,9,.01,82,'asphalt'),strip(52*s,.01,0,84,.01,8,'asphalt'),
    strip(0,.025,53*s,.22,.01,82,'paint_white'),strip(52*s,.025,0,84,.01,.22,'paint_white'),
    box(20*s,0,0,9,6,13,'panel_grey'), ramp(30*s,0,0,7,6,11,-90*s,'metal_dark'),
    box(0,0,19*s,13,6,7,'panel_grey'), ...pad(0,0,26*s,17,[0,-6*s]),
    box(0,5.3,12*s,5,.7,9,'metal_dark',BF.HANGING),box(12*s,5.3,0,7,.7,5,'metal_dark',BF.HANGING),
    box(0,6,21*s,8,1,1,'plaster_rust'),box(21*s,6,0,1,1,7,'plaster_rust'));
  for (const t of [-1,1]) {
    b.push(box(7*s,0,7*t,2,10,2,'plaster_rust'),strip(7*s,0,8.02*t,.52,10,.04,'neon_b'),
      box(14*s,0,13*t,7,2.4,1.4,'panel_white',0,35*s*t),crate(8*s,0,19*t,1.2),
      box(29*s,0,19*t,14,4.5,2,'concrete_dark',0,-32*s*t),
      ...container(20*s,0,32*t,0,'container_blue'),crate(24*s,0,31*t,1.15),
      box(12*s,0,52*t,4,3,13,'reef'),box(42*s,0,8*t,10,2.1,3,'reef'),
      ...pad(29*s,0,34*t,18,[-9*s,-9*t]));
  }
}
b.push(box(0,5.3,0,17,.7,17,'panel_white',BF.HANGING),box(0,6,0,5,7,5,'metal_dark'),
  box(0,13,0,8,1,8,'plaster_rust'),box(0,14,0,1,12,1,'metal'),box(0,26,0,1.4,1,1.4,'neon_a'));

// North-west village. A cut through the lodge leads to the rooftops.
for (const [x,z,h] of [[-70,-37,7],[-55,-35,4],[-39,-54,8],[-36,-71,5],[-58,-75,6],[-75,-66,10]]) {
  b.push(...tower(x,z,11,12,h,h>6?'plaster_teal':'plaster_rust',{windows:'window_warm',roof:'snow'}),
    crate(x+6.6,0,z,1.25));
}
for (const s of [-1,1]) {
  b.push(...wall('x',-61,-45,-54+6*s,0,5,.55,'timber',[{at:-53,w:4,y1:3.8}],BF.HANGING),
    ...wall('z',-60,-48,-53+8*s,0,5,.55,'plaster',[{at:-54,w:4}],BF.HANGING));
}
b.push(box(-53,5,-54,18,.5,14,'snow',BF.HANGING), ...pad(-44,0,-41,18,[-5,-6]));

// North-east freight terminal. Zigzag between stacks or take the crane bridge.
for(let i=0;i<5;i++) {
  for(let j=0;j<4;j++) {
    const x=34+i*10,z=-34-j*12+(i%2)*4;
    b.push(...container(x,0,z,90,['container_red','container_yellow','container_blue'][(i+j)%3]));
    if((i+j)%3===1) b.push(...container(x,2.6,z,90,'container_white'));
  }
}
for(const x of [30,79]) b.push(box(x,0,-51,3,12,4,'metal_yellow'), ...pad(x,0,-43,24,[0,-4]));
b.push(box(55,12,-51,55,.8,4.5,'metal_yellow',BF.HANGING),box(64,12.8,-51,5,4,4,'glass'));

// South-west observatory on terraced rock shelves.
b.push(box(-55,0,56,48,4,44,'reef'),box(-55,4,56,48,.25,44,'snow'),
  ramp(-55,0,27,9,4.25,14,0,'concrete'),ramp(-24,0,56,14,4.25,14,-90,'concrete'),
  ...tower(-58,57,20,19,6,'panel_white',{y:4.25,windows:'window_cool',roof:'metal_dark'}),
  box(-58,10.25,57,7,3,7,'metal_dark'),box(-58,13.25,57,11,1,11,'metal_yellow'),
  ...pad(-42,4.25,57,19,[-8,0]),...pad(-56,0,82,16,[0,-9]));
for(const z of [40,72]) b.push(...container(-64,4.25,z,0,'container_yellow'),
  crate(-44,4.25,z,1.3));

// South-east ice field with a ravine and sloped banks.
for (const s of [-1,1]) {
  b.push(box(55+s*15,0,56,17,5,40,'ice'),ramp(55+s*15,0,30,17,5,12,0,'ice'),
    ramp(55+s*15,0,82,17,5,12,180,'ice'),box(55+s*15,5,54,10,3.8,5,'ice'),
    box(55+s*15,5,67,4,2,5,'ice'), ...pad(55,0,56+s*11,17,[6*s,-4*s]));
}
b.push(box(55,4.4,45,13,.6,6,'grate',BF.HANGING),box(55,4.4,62,13,.6,6,'grate',BF.HANGING));

// Outer districts. Rotations differ so neighbours never look alike.
const PALETTE: Palette = {
  wall:'plaster_rust',wall2:'plaster_teal',trim:'trim',roof:'snow',windows:'window_warm',rock:'reef',deck:'metal_dark',accent:'metal_yellow',
  containers:['container_red','container_blue','container_yellow','container_white'],
};
const PLAN: RingPlan[] = [
  {template:'terrace',turn:0,name:'QUARRY'},{template:'ruins',turn:0,name:'CHAPEL'},{template:'depot',turn:0,name:'DEPOT'},
  {template:'outpost',turn:90,name:'RANGER POST'},{template:'span',turn:0,name:'SKY SPAN'},{template:'fort',turn:0,name:'BASTION'},
  {template:'terrace',turn:180,name:'SUMMIT'},{template:'outpost',turn:180,name:'WATCH'},{template:'depot',turn:90,name:'YARD'},
  {template:'ruins',turn:90,name:'MONASTERY'},{template:'fort',turn:90,name:'CITADEL'},{template:'span',turn:90,name:'ICE BRIDGE'},
];
const ring = buildRing(PALETTE,PLAN,2087);
b.push(...ring.brushes);

// The same trunk positions drive collision and scenery.
export const PINES: [number,number,number][] = [];
for (const s of [-1,1]) for (const t of [-1,1]) {
  for (const [x,z] of [[26,12],[18,26],[8,43],[45,16],[15,63],[76,12],[8,88],[86,42],[87,61],[82,87],[51,86],[23,72],[62,21]]) {
    const height=7+(x+z)%6;
    PINES.push([x*s,z*t,height]);
    b.push(box(x*s,0,z*t,.85,height,.85,'wood',BF.INVISIBLE));
  }
}
// Forest between the districts.
for (let n=0,tries=0;n<170 && tries<4000;tries++) {
  const x=(ring.rand()*2-1)*(H-6), z=(ring.rand()*2-1)*(H-6);
  if (Math.abs(x)<100 && Math.abs(z)<100 || !ring.free(x,z,2)) continue;
  n++;
  const height=7+Math.floor(ring.rand()*7);
  PINES.push([x,z,height]);
  ring.keepOut.push([x,z,2]);
  b.push(box(x,0,z,.85,height,.85,'wood',BF.INVISIBLE));
}
export const CALDERA: MapDef = {
  id: ROYALE_MAP, name:'Caldera', tagline:'A frozen valley. Four districts. One survivor.',
  spawns:ring.spawns, brushes:b, modes:['royale'], killY:-20,
  royale:{half:H,chests:caches(ring.spawns, [
      // Lodge, rail yard, dome terrace, ice crossing, station and outskirts.
      [-53,0,-54],[-47,0,-35],[-39,0,-46],[27,0,-51],[51,0,-51],[-44,4.25,42],[-44,4.25,70],
      [51,0,48],[41,5,72],[-20,0,-8],[20,0,8],[17,0,-34],[46,0,11.3],[-23,0,29],[-15.6,0,52],
      [44,0,-11],[-48,0,32],[-28,0,-71],[-72,0,-29],[0,6,13],...ring.chests],
    [[0,0,0],[-65,10.35,57],[69,5,47],[60,0,-42],...ring.gold]),
    landmarks:[["LODGE",-52,-53],["YARD",53,-53],["DOME",-54,56],["ICE",53,56],...ring.landmarks]},
  theme:{
    skyTop:'#2557aa',skyHorizon:'#ffdfbc',skyBottom:'#c0d3e2',fog:'#c0d4f4',fogNear:58,fogFar:315,
    sun:'#ffddb2',sunIntensity:2.55,sunDir:[.52,.68,-.46],hemiSky:'#c9deff',hemiGround:'#b2c7ee',hemiIntensity:1.2,
    clouds:.46,cloudTint:'#ffefe9',envIntensity:.68,exposure:.95,
    palette:{reef:'#586681',plaster_rust:'#ec4d19',plaster_teal:'#12869f',metal_yellow:'#f79416'},
  },
  menuCam:[[76,42,87,-8,6,-5],[-72,46,19,0,4,0],[64,30,-82,0,3,-4]],
};
