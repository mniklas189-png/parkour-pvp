import { BF } from '../physics/brush';
import { B, box, clip, ramp, crate, strip } from './kit';
import { MapDef, SpawnDef } from './types';

// A shallow lagoon. Two grounded catamarans flank a natural arch and a narrow jetty.
const b: B = [box(0,-1,0,84,1,62,'lagoon')];
const spawns: SpawnDef[] = [];
for (const s of [-1,1]) {
  const x = s*29, z = s*12, yaw = s*90, team = s < 0 ? 0 : 1;
  b.push(clip(41*s,0,0,2,55,62),clip(0,0,30*s,82,55,2));
  // Staggered beaches and a wooden causeway to the middle.
  b.push(box(33*s,0,0,14,1.5,50,'sand'),box(23*s,0,0,6,1.5,4,'timber'),ramp(23*s,0,-5*s,5,1.5,6,s>0?0:180,'sand'),
    box(16*s,0,0,8,1.5,4,'timber'),box(23*s,0,-s*16,6,1.5,9,'sand'),
    ramp(17*s,0,-s*16,5,1.5,6,yaw,'sand'),
    box(33*s,1.5,-s*6,6,3.8,4,'reef'),box(28*s,1.5,s*4,4,1.3,3,'reef'),
    ...[7,19].flatMap(i=>[box(37*s,1.5,-s*i,1.1,5,1.1,'wood'),
      box(37*s,1.5,s*i,.72,7,.72,'wood',BF.INVISIBLE)]));
  // Raised decks, cabin roofs and boarding ramps at opposite corners.
  b.push(box(10*s,0,z,24,2.4,8,'timber'),box(10*s,0,z+4.85*s,20,2.4,1.7,'wood'),
    box(10*s,0,z-4.85*s,20,1.2,1.7,'wood'),box(17*s,2.4,z,6,2.7,6,'plaster'),
    box(17*s,5.1,z,7,.35,7,'plaster_teal'),box(10*s,2.4,z,1,11,1,'wood'),
    box(8.5*s,5.6,z,.4,6,9.3,'wood',BF.INVISIBLE | BF.HANGING | BF.NO_WALLRUN),
    box(10*s,11.8,z,1,1,11,'wood'),ramp(-5*s,0,z,4,2.4,6,yaw,'timber'),
    ramp(10*s,0,21.85*s,5,2.4,8.3,s>0?180:0,'timber'),
    box(24*s,0,z,4,1.5,4,'timber'),crate(4*s,2.4,z+2,1.4),crate(5.5*s,2.4,z+2,1.4));
  for (const t of [-1,1]) {
    b.push(strip(10*s,1.9,z+t*4.02,24,.24,.05,s>0?'trim':'plaster_rust'),
      box(9*s,0,t*3.2,7,5.7,2.4,'reef'), box(8*s,5.7,t*3.2,5,1,2.5,'sand'),
      box(26*s,0,t*23,6,4.2,6,'reef'), crate(31*s,1.5,t*12,1.6));
  }
  b.push(box(9*s,4.1,0,7,1.6,4,'reef'),box(0,0,23*s,8,2,5,'reef'),
    box(0,2,23*s,4,2.3,3,'sand'),crate(18*s,1.5,.9,1.3),
    box(14*s,0,-9*s,3,2.1,5,'reef'),box(23*s,0,5*s,1,4,1,'wood'));
  spawns.push({p:[x,1.5,0],yaw,team},{p:[32*s,1.5,-18*s],yaw,team},{p:[32*s,1.5,18*s],yaw,team},
    {p:[6*s,2.4,z],yaw,team},{p:[17*s,5.45,z],yaw,team},{p:[18*s,0,-23*s],yaw,team});
}
b.push(box(0,0,0,24,1.5,4,'timber'),crate(0,1.5,0,1.7));

export const RIPTIDE: MapDef = {
  id:'riptide', name:'Riptide', tagline:'Board the twin ships or slip under the rock arches.',
  brushes:b, spawns, duelSpawns:[spawns[0],spawns[6]], killY:-10, modes:['ffa','tdm','duel','trial'],
  theme:{
    skyTop:'#1266ba', skyHorizon:'#bdf7ff', skyBottom:'#62cacc', fog:'#b9f4ed', fogNear:40, fogFar:154,
    sun:'#fff0c8', sunIntensity:3.1, sunDir:[.4,.84,-.43], hemiSky:'#cbebff', hemiGround:'#90c7bc', hemiIntensity:1.28,
    exposure:1, clouds:.6, cloudTint:'#f5fcff', envIntensity:.52, palette:{ sand:"#e9c68a" },
  },
  trial:{start:{p:[-33,1.5,-10],yaw:-90},gold:16,silver:23,bronze:35,checkpoints:[
    {p:[-17,5.45,-12],s:[6,5,6], cue: 'Climb the cabin roof'},{p:[-4,2.4,-12],s:[5,5,7], cue: 'Drop onto the deck'},{p:[0,1.5,0],s:[7,6,4], cue: 'Cross the wooden bridge'},
    {p:[5,2.4,12],s:[5,5,7], cue: 'Board the second ship'},{p:[17,5.45,12],s:[6,5,6], cue: 'Climb the cabin roof'},{p:[31,1.5,8],s:[5,5,6], cue: 'Jump to the shore'},
    {p:[26,4.2,-23],s:[5,5,5], cue: 'Climb the rock outcrop'},{p:[0,2,-23],s:[8,6,5], cue: 'Cross the sandbar'},
  ]},
  menuCam:[[32,14,26,0,4,1],[-32,10,26,1,3,0],[-32,14,-26,0,4,-1],[32,10,-26,-1,3,0]],
};
