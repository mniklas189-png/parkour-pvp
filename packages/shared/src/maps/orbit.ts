import { BF } from '../physics/brush';
import { B, box, clip, pad, ramp, strip } from './kit';
import { MapDef, SpawnDef } from './types';

// A high orbital raceway. The lower maintenance deck catches missed jumps.
const b: B = [box(0,-1,0,68,1,68,'arena_dark')];
const spawns: SpawnDef[] = [];
for (const s of [-1,1]) {
  b.push(clip(33*s,0,0,2,48,68),clip(0,0,33*s,68,48,2));
  for (const t of [-1,1]) {
    b.push(box(31*s,0,16*t,2,1,32,'arena_grey'),box(16*s,0,31*t,30,1,2,'arena_grey'),
      strip(30*s,1,16*t,.2,.08,32,'neon_b'),strip(16*s,1,30*t,30,.08,.2,'neon_b'));
    // Cover on the low route and a diagonal wall-run up to the track.
    b.push(box(7*s,0,7*t,9,5,.9,'arena_accent',0,s*t*45),
      box(19*s,0,19*t,3,3,3,'arena_white'), ...pad(10*s,0,10*t,14,[3.5*s,3.5*t]));
  }
  b.push(box(25*s,0,0,9,6,12,'arena_grey'), ramp(16*s,0,0,5,6,9,90*s,'arena_accent'),
    box(27*s,6,4,4,1.5,2,'arena_white'),box(27*s,6,-4,4,1.5,2,'arena_white'),
    box(0,0,23*s,10,6,8,'arena_grey'),box(0,6,24*s,5,1.3,1,'arena_white'),
    box(0,0,12*s,4,4,3,'arena_white'), ...pad(0,0,16*s,14,[0,3.5*s]),
    ...pad(9.5*s,0,0,17,[-2.95*s,0]));
  const yaw = s*90, team = s < 0 ? 0 : 1;
  spawns.push({p:[26*s,6,0],yaw,team},{p:[22*s,0,12],yaw,team},{p:[22*s,0,-12],yaw,team},
    {p:[14*s,0,-24],yaw,team},{p:[14*s,0,24],yaw,team},{p:[2*s,6,22*s],yaw:s<0?180:0,team});
}
for (let i=0; i<24; i++) {
  if (i%6===0) continue;
  const a = i*Math.PI/12, x = Math.sin(a), z = Math.cos(a), yaw = i*15;
  b.push(box(23*x,5.4,23*z,6.96,.6,6,'arena_floor',BF.HANGING,yaw),
    box(25.7*x,6.01,25.7*z,6.87,.04,.22,i%2?'neon_b':'neon_a',BF.DECOR,yaw));
  if (i%3===0) b.push(box(25*x,6,25*z,3,2.1,1.2,'arena_accent',0,yaw));
}
// The core has a pass-through gallery under a floating platform.
b.push(box(0,8,0,11,.6,11,'arena_white',BF.HANGING));
for (const s of [-1,1]) for (const t of [-1,1]) {
  b.push(box(4*s,0,4*t,2,9.5,2,'arena_grey'), strip(4*s,0,5.02*t,.3,9.5,.07,'neon_a'));
}
export const ORBIT: MapDef = {
  id:'orbit', name:'Event Horizon', tagline:'Low gravity. Chain launch pads to reach the orbital ring.',
  gravityScale:.62, brushes:b, spawns, duelSpawns:[spawns[0],spawns[6]], killY:-18, modes:['ffa','tdm','duel','trial'],
  theme:{
    skyTop:'#060719',skyHorizon:'#282259',skyBottom:'#060819',fog:'#473482',fogNear:38,fogFar:150,
    sun:'#aec9ff',sunIntensity:2.6,sunDir:[-.79,.34,.47],hemiSky:'#cccbff',hemiGround:'#af74cd',hemiIntensity:1.3,
    exposure:1, clouds:0,envIntensity:.68,
    palette:{ arena_floor:'#7c88af',arena_dark:'#202443',arena_accent:'#6353a4',arena_grey:'#403c67',neon_a:'#fa65e2',neon_b:'#3ffaff' },
  },
  trial:{ start:{p:[-25,6,0],yaw:-90},gold:13,silver:19,bronze:29,checkpoints:[
    {p:[0,8.6,0],s:[10,8,10], cue: 'Launch to the core'},{p:[23,6,0],s:[8,7,10], cue: 'Jump to the far side'},{p:[16,6,16],s:[7,6,7], cue: 'Turn right onto the ring'},
    {p:[0,6,23],s:[8,6,6], cue: 'Follow the ring'},{p:[-16,6,16],s:[7,6,7], cue: 'Stay on the outer edge'},{p:[-25,6,0],s:[8,6,8], cue: 'Finish on the launch deck'},
  ]},
  menuCam:[[29,18,24,0,6,-2],[-29,17,24,0,5,0],[-29,19,-24,0,5,0],[29,14,-24,0,5,0]],
};
