import { BF } from '../physics/brush';
import { type B, box, decor, ramp, strip } from './kit';
import type { CheckpointDef, MapDef, SpawnDef } from './types';
import { AFTERGLOW } from './afterglow';
import { ORBIT } from './orbit';

/** Standalone time-trial tracks. Height always refers to the running surface. */
function deck(b: B, x: number, y: number, z: number, w: number, d: number, alongX = false) {
  b.push(box(x,y-.8,z,w,.8,d,'arena_floor',BF.HANGING),
    box(x,y-1.42,z,w-.55,.62,d-.55,'arena_dark',BF.NO_WALLRUN),
    strip(x,y-.64,z,w+.035,.08,d+.035,'neon_b'));
  for (const s of [-1,1]) {
    const dx = alongX ? 0 : (w/2-.23)*s, dz = alongX ? (d/2-.23)*s : 0;
    b.push(strip(x+dx,y+.01,z+dz,alongX?w:.2,.022,alongX ? .2 : d,'neon_b'));
    // Recessed edge lights and supporting fins.
    const length = alongX ? w : d;
    for (let t = -length/2+2; t < length/2-1; t+=4) {
      const px = x+dx+(alongX?t:0), pz = z+dz+(alongX?0:t);
      b.push(decor(px,y-1.22,pz,alongX ? .42 : .74,1.22,alongX ? .74 : .42,'arena_accent'),
        decor(px-dx*.09,y+.04,pz-dz*.09,alongX?1.46:.11,.015,alongX ? .11 : 1.46,'arena_dark'));
    }
  }
}

function hurdle(b: B, x: number, y: number, z: number, width: number) {
  b.push(box(x,y,z,width,1.04,.76,'arena_orange'), strip(x,y+1.04,z,width,.04,.76,'neon_a'),
    decor(x,y+.24,z,width-.2,.24,.8,'hazard'));
}

/** Enough clearance for a crouched runner. */
function slide(b: B, x: number, y: number, z: number, width: number, yaw = 0) {
  b.push(box(x,y+1.32,z,width,1.95,2.4,'arena_accent',BF.NO_WALLRUN,yaw),
    decor(x,y+1.32,z,width+.04,.2,2.43,'neon_a',yaw),
    decor(x,y+2.94,z,width+.04,.29,2.45,'hazard',yaw));
  for (const s of [-1,1]) {
    const offset = (width/2-.25)*s;
    b.push(box(x+(yaw?0:offset),y,z+(yaw?offset:0),.5,1.32,2.4,'arena_dark',0,yaw));
  }
}

/** A generous launch area with arrows in the actual direction of flight. */
function launcher(b: B, x: number, y: number, z: number, vy: number, vx: number, vz: number, w = 6) {
  b.push({ ...box(x,y,z,w,.18,2.4,'pad',BF.JUMPPAD | BF.NO_WALLRUN), pad: vy, padDir:[vx,vz] });
  const a = Math.atan2(-vx,-vz);
  for (const s of [-1,1]) {
    b.push(strip(x+s*(w/2-.12),y+.19,z,.2,.04,2.4,'neon_a'));
    for (const dz of [-.6,0,.6]) {
      b.push(decor(x+s*.4*Math.cos(a)+dz*Math.sin(a),y+.19,z+dz*Math.cos(a)-s*.4*Math.sin(a),
        .98,.04,.19,'neon_pad',a*180/Math.PI-s*29));
    }
  }
}

function wall(b: B, x: number, y: number, z: number, d: number, face: number) {
  b.push(box(x,y-2,z,1,7,d,'arena_white',BF.HANGING),
    strip(x+face*.51,y+.4,z,.03,.35,d,'neon_a'), strip(x+face*.51,y+4.4,z,.03,.12,d,'neon_b'));
  for (let dz = -d/2+2; dz<d/2; dz+=3) {
    b.push(strip(x+face*.512,y+.86,z+dz,.032,2.94,.075,'arena_dark'));
  }
}

/** A pair of chevrons just before each takeoff and turn. Yaw follows the player's heading. */
function arrows(b: B, x: number, y: number, z: number, yaw = 0, mat = 'neon_a') {
  const a = yaw*Math.PI/180;
  for (const s of [-1,1]) for (const dz of [-.46,.46]) {
    const px = x+s*.65*Math.cos(a)+dz*Math.sin(a), pz = z+dz*Math.cos(a)-s*.65*Math.sin(a);
    b.push(decor(px,y+.012,pz,1.52,.012,.39,'arena_dark',yaw-s*31),
      decor(px,y+.052,pz,1.4,.01,.23,mat,yaw-s*31));
  }
}

function gate(x: number, y: number, z: number, cue: string, width = 8, alongX = false, height = 5): CheckpointDef {
  return { p: [x,y,z], s: alongX ? [1.6,height,width] : [width,height,1.6], cue };
}

function slipstream(): MapDef {
  const b: B = [], start: SpawnDef = { p: [0,18,64], yaw: 0 };
  deck(b,0,18,41,9,54);
  hurdle(b,0,18,45,9);
  slide(b,0,18,30,9);
  deck(b,0,18,-1.5,9,23);
  launcher(b,0,18,-10.8,11.6,0,-15,8.5);
  deck(b,0,20,-38,9,34);
  hurdle(b,0,20,-39,9);
  deck(b,0,20,-72,10,26);
  for (const z of [59,49,34,16,-7]) arrows(b,0,18,z,0,z === 59 ? 'neon_b' : 'neon_a');
  for (const z of [-35,-53,-64]) arrows(b,0,20,z);
  return {
    id:'slipstream', name:'Slipstream', tagline:'Vault, slide and launch in one straight sprint.',
    brushes:b, spawns:[start], killY:13, modes:['trial'],
    theme:{ ...AFTERGLOW.theme, skyTop:'#2557b5', skyHorizon:'#ffb383', skyBottom:'#505da1',
      sun:'#ffdda5', sunDir:[-.7,.38,-1], sunIntensity:2.15, fog:'#df8597', fogNear:44, fogFar:148,
      hemiSky:'#e8f4ff', hemiGround:'#af8496', palette:{arena_floor:'#7796bd',arena_accent:'#283875',neon_b:'#58faff'} },
    trial:{ start, difficulty:'Easy', gold:14, silver:18, bronze:26, checkpoints:[
      gate(0,18,55,'Sprint through the gate'),
      gate(0,18,38,'Jump over the rail'),
      gate(0,18,23,'Slide under the barrier'),
      gate(0,18,3,'Jump the gap'),
      gate(0,20,-29,'Run over the launch pad',9,false,7),
      gate(0,20,-48,'Vault the rail'),
      gate(0,20,-69,'Jump to the finish'),
    ] },
    menuCam:[[8,24,61,0,18,35],[0,20,61,0,19,37]],
  };
}

function switchback(): MapDef {
  const b: B = [], start: SpawnDef = { p:[-26,22,32], yaw:0 };
  deck(b,-26,22,23,10,28);
  // A fast wall line on the left and a pair of shorter jumps on the right.
  wall(b,-29,22,2.5,21,1);
  deck(b,-23,22,2.5,4.2,5);
  deck(b,-26,22,-9.5,10,11);
  b.push(ramp(-26,22,-20,10,3.5,10,180,'arena_grey',BF.HANGING));
  deck(b,-16,25.5,-32,30,14,true);
  slide(b,-15,25.5,-32,12,90);
  deck(b,18,25.5,-32,26,14,true);
  deck(b,22,25.5,-21.5,10,7);
  wall(b,26,25.5,-11,22,-1);
  deck(b,19,25.5,-11,4.2,5);
  deck(b,22,25.5,12,10,32);
  hurdle(b,22,25.5,9,10);
  deck(b,13,25.5,34,28,12,true);
  arrows(b,-27.8,22,12);
  arrows(b,-23,22,11,0,'neon_b');
  arrows(b,-26,25.5,-29,-55);
  arrows(b,-23,25.5,-31,-90);
  arrows(b,-3,25.5,-32,-90);
  arrows(b,19,25.5,-32,-132);
  arrows(b,22,25.5,-29,180);
  arrows(b,24.8,25.5,-21,180);
  arrows(b,19,25.5,-20,180,'neon_b');
  arrows(b,22,25.5,24,135);
  arrows(b,15,25.5,34,90);
  return {
    id:'switchback', name:'Switchback', tagline:'Ride the walls or take the stepping stones.',
    brushes:b, spawns:[start], killY:17, modes:['trial'],
    theme:{ ...AFTERGLOW.theme, skyTop:'#1b1353', skyHorizon:'#fb6093', sunDir:[.39,.18,-1],
      fogNear:42, fogFar:138, palette:{...AFTERGLOW.theme.palette,neon_a:'#ff6881',neon_b:'#56d5ff'} },
    trial:{ start, difficulty:'Medium', gold:19, silver:24, bronze:36, checkpoints:[
      gate(-26,22,20,'Left wall or right steps'),
      gate(-26,22,-10,'Wall run left or hop right',10,false,7),
      gate(-26,25.5,-26.6,'Up the ramp, then right',10),
      gate(-7,25.5,-32,'Slide under the barrier',12,true),
      { ...gate(17,25.5,-32,'Jump the gap, then turn right',14,true), exitYaw:-147 },
      gate(22,25.5,2,'Wall run left or hop right',10,false,7),
      gate(22,25.5,21,'Vault, then cut right',10),
      gate(5,25.5,34,'Right to the finish',11,true),
    ] },
    menuCam:[[-17,30,16,-26,22,-4],[-14,32,-21,0,25,-36]],
  };
}

function apogee(): MapDef {
  const b: B = [], start: SpawnDef = { p:[-28,26,54], yaw:0 };
  deck(b,-28,26,46,9,24);
  deck(b,-28,26,17.5,8,19);
  deck(b,-28,27.5,-10,8,16);
  launcher(b,-28,27.5,-15.8,10.8,8,-13.6);
  deck(b,-14,29.5,-33,18,12,true);
  deck(b,17,31,-33,24,12,true);
  deck(b,20.5,31,-15.5,14,23);
  deck(b,17,28,13,10,18);
  launcher(b,17,28,19,10.8,-11,13,7);
  deck(b,0,29.5,39,14,18);
  arrows(b,-28,26,36);
  arrows(b,-28,26,10);
  arrows(b,-18,29.5,-33,-90);
  arrows(b,-7,29.5,-33,-90);
  arrows(b,20,31,-33,180);
  arrows(b,22,31,-6,165);
  return {
    id:'apogee', name:'Apogee', tagline:'Time your double jumps in low gravity.',
    brushes:b, spawns:[start], killY:21, gravityScale:.68, modes:['trial'],
    theme:{ ...ORBIT.theme, fogNear:54, fogFar:180, palette:{...ORBIT.theme.palette,arena_floor:'#565284'} },
    trial:{ start, difficulty:'Hard', gold:19, silver:26, bronze:40, checkpoints:[
      gate(-28,26,43,'Low gravity · Jump late'),
      gate(-28,26,19,'Leap to the blue deck'),
      { ...gate(-28,27.5,-8,'Double jump at the apex'), exitYaw:0 },
      gate(-17,29.5,-30,'Launch diagonally right',12,false,8),
      gate(12,31,-33,'Right, then double jump',12,true,7),
      gate(20.5,31,-12,'Turn right and stay wide',14),
      { ...gate(17,28,11,'Jump to the right',10,false,8), exitYaw:180 },
      gate(0,29.5,38,'Launch to the finish',14,false,9),
    ] },
    menuCam:[[-18,32,55,-28,26,23],[-14,36,-10,-19,30,-32]],
  };
}


/** A pair of diagonal catapults followed by a staircase down through the clouds. */
function cloudbreak(): MapDef {
  const b: B = [], start: SpawnDef = { p:[-10,26,91], yaw:0 };
  deck(b,-10,26,82,10,26);
  launcher(b,-10,26,72,14,8,-14,9);
  deck(b,0,29,48.5,11,25);
  launcher(b,0,29,39,14,8,-14,10);
  deck(b,10,32,18,11,16);
  deck(b,8,30,3,6,7);
  deck(b,6,28,-8,6,7);
  deck(b,4,26,-18,6,6);
  deck(b,4,24,-34,10,22);
  slide(b,4,24,-33,10);
  launcher(b,4,24,-42,12,0,-16,9);
  deck(b,4,24,-61,9,16);
  launcher(b,4,24,-66,15,0,-16,8);
  deck(b,4,28,-92,12,22);
  for (const [x,y,z,angle] of [[-10,26,76,-26],[0,29,43,-26],[10,32,12,15],[8,30,2,12],
    [6,28,-9,12],[4,26,-19,0],[4,24,-38,0],[4,24,-62,0]]) arrows(b,x,y,z,angle);
  return {
    id:'cloudbreak', name:'Cloudbreak', tagline:'Fly through sky rings and hop down the steps.',
    brushes:b, spawns:[start], killY:19, modes:['trial'],
    theme:{ ...AFTERGLOW.theme, skyTop:'#1764a5', skyHorizon:'#ffdfa7', skyBottom:'#7dbee2',
      sun:'#fff3ae', sunDir:[-.45,.26,-1], sunIntensity:2, fog:'#a3ddf9', fogNear:45, fogFar:147,
      clouds:.54, cloudTint:'#fff5da', hemiSky:'#ecfaff', hemiGround:'#93a9c5', palette:{arena_floor:'#7196af',arena_dark:'#16365a',
        arena_accent:'#245e87',neon_a:'#ffd055',neon_b:'#54faff'} },
    trial:{start, difficulty:'Medium', gold:17, silver:24, bronze:36, hoops:[
      {x:-5,y:32,z:64,radius:5.2}, {x:5,y:35,z:31,radius:5.2},
      {x:4,y:28.6,z:-50,radius:4.7}, {x:4,y:30.6,z:-76,radius:4.7},
    ], checkpoints:[
      { ...gate(-10,26,83,'Aim for the launch pad',10), exitYaw:0 },
      { ...gate(0,29,51,'Ride the pad through the ring',11,false,7), exitYaw:0 },
      { ...gate(10,32,18,'Launch right again',11,false,7), exitYaw:12 },
      { ...gate(6,28,-8,'Hop down the steps',6,false,6), exitYaw:10 },
      gate(4,24,-27,'Two more drops',10),
      gate(4,24,-38,'Slide through the hangar',10),
      gate(4,24,-60,'Launch to the runway',9,false,7),
      gate(4,28,-95,'Fly through the final ring',12),
    ]},
    menuCam:[[-17,32,86,-4,30,62],[12,38,22,6,28,-8]],
  };
}

/** Offset curtains force three changes of line. The suspended fork offers two different risks. */
function foundry(): MapDef {
  const b: B = [], start: SpawnDef = {p:[0,20,90], yaw:0};
  deck(b,0,20,50,12,88);
  deck(b,0,20,-11,12,18);
  deck(b,-3,20,-29,2.4,18);
  deck(b,3,20,-29,4.6,18);
  slide(b,3,20,-29,4.6);
  deck(b,0,20,-58,12,40);
  deck(b,0,20,-104,9,36);
  for (const [x,z,angle] of [[0,77,0],[0,65,0],[0,54,-20],[3,45,30],[-3,33,-30],
    [3,20,15],[0,8,0],[-1.8,-16,16],[1.8,-16,-16],[-3,-24,0],[3,-24,0],
    [0,-51,0],[0,-64,0],[0,-76,0],[0,-100,0]]) arrows(b,x,20,z,angle);
  return {
    id:'foundry', name:'Foundry', tagline:'Dodge laser grids and choose a bridge.',
    brushes:b, spawns:[start], killY:15, modes:['trial'],
    theme:{ ...AFTERGLOW.theme, skyTop:'#281637', skyHorizon:'#ff6b36', skyBottom:'#5d2237', sun:'#ffaf43',
      sunDir:[.6,.18,-1], fog:'#b54734', fogNear:38, fogFar:106, clouds:.5, cloudTint:'#f97c39', hemiSky:'#ffebdc', hemiGround:'#b54b3a',
      palette:{arena_floor:'#6d6575',arena_dark:'#231f31',arena_accent:'#943c2d',neon_a:'#ffc12c',neon_b:'#ff9d38'} },
    trial:{start, difficulty:'Hard', gold:22, silver:31, bronze:46, lasers:[
      {x:0,y:20,z:73,width:12,bottom:.25,top:.66},
      {x:0,y:20,z:61,width:12,bottom:1.41,top:4.5},
      {x:-2.35,y:20,z:48,width:7.3,bottom:.22,top:4.5},
      {x:2.35,y:20,z:36,width:7.3,bottom:.22,top:4.5},
      {x:-2.35,y:20,z:24,width:7.3,bottom:.22,top:4.5},
      {x:-3,y:20,z:-29,width:2.4,bottom:.22,top:.66},
      {x:0,y:20,z:-55,width:12,bottom:.22,top:.66},
      {x:0,y:20,z:-55,width:12,bottom:3.2,top:5},
      {x:0,y:20,z:-68,width:12,bottom:1.41,top:4.5},
      {x:0,y:20,z:-104,width:9,bottom:.22,top:.66},
    ], checkpoints:[
      gate(0,20,82,'Red beams send you back',12),
      { ...gate(0,20,55,'Jump low • slide under high',12), exitYaw:-24 },
      gate(0,20,15,'Weave right, left, right',12),
      gate(0,20,-9,'Double jump the gap',12),
      gate(0,20,-44,'Jump left or slide right',12),
      gate(0,20,-61,'Single jump through the slot',12),
      gate(0,20,-73,'Slide under the beams',12),
      gate(0,20,-93,'Double jump to the runway',9),
      gate(0,20,-115,'Clear the last laser',9),
    ]},
    menuCam:[[5,24,85,0,21,64],[-10,27,-10,0,20,-35]],
  };
}

function deadlock(): MapDef {
  const b: B = [], start: SpawnDef = {p:[-5,32,104], yaw:0};
  deck(b,-5,32,96,7,24);
  wall(b,-6.1,32,76,19,1);
  deck(b,-1,32,58,5,16);
  wall(b,.1,32,42,19,-1);
  deck(b,-5,32,24,5,16);
  // Climb two staggered plinths, then drop onto the long takeoff deck.
  deck(b,-3,32.8,9,3.8,5);
  deck(b,-6,33.6,-1,3.8,5);
  deck(b,-4,34,-16,5,18);
  launcher(b,-4,34,-23,10,0,-17,4.8);
  deck(b,-4,34,-45.5,3.6,23);
  deck(b,-4,34,-86,5,44);
  deck(b,-4,34,-128,4,22);
  for (const [x,y,z,angle] of [[-5,32,87,0],[-1,32,53,0],[-5,32,18,-15],[-3,32.8,9,17],
    [-6,33.6,-1,-11],[-4,34,-19,0],[-4,34,-44,0],[-4,34,-55,0],[-4,34,-75,0],
    [-4,34,-86,0],[-4,34,-97,0],[-4,34,-106,0]]) arrows(b,x,y,z,angle);
  return {
    id:'deadlock', name:'Deadlock', tagline:'Kick off two walls and land on narrow rails.',
    brushes:b, spawns:[start], killY:26, modes:['trial'],
    theme:{ ...AFTERGLOW.theme, skyTop:'#050722',skyHorizon:'#59429a',skyBottom:'#061d28',sun:'#97ffee',
      sunDir:[.12,.4,-1], fog:'#40347d',fogNear:44,fogFar:121,clouds:.12, cloudTint:'#3e6ba2', hemiSky:'#b7d7ff',hemiGround:'#55558c',
      palette:{arena_floor:'#485483',arena_accent:'#472d82',arena_dark:'#15173a',arena_white:'#8398aa',
        neon_a:'#a1ff50',neon_b:'#34ffc5'} },
    trial:{start,difficulty:'Expert',gold:22,silver:35,bronze:55, lasers:[
      {x:-4,y:34,z:-48,width:3.6,bottom:1.38,top:4},
      {x:-4,y:34,z:-79,width:5,bottom:.26,top:.75},
      {x:-4,y:34,z:-79,width:5,bottom:3.12,top:5},
      {x:-4,y:34,z:-90,width:5,bottom:1.38,top:4},
      {x:-4,y:34,z:-101,width:5,bottom:.25,top:.72},
    ],checkpoints:[
      { ...gate(-5,32,94,'Stay near the left wall',7), exitYaw:0 },
      { ...gate(-1,32,60,'Run left wall • kick right',5,false,7), exitYaw:0 },
      { ...gate(-5,32,26,'Run right wall • kick left',5,false,7), exitYaw:-7 },
      gate(-4,34,-14,'Climb the staggered steps',5,false,7),
      gate(-4,34,-41,'Launch onto the rail',3.6,false,7),
      gate(-4,34,-70,'Slide, then double jump',5),
      gate(-4,34,-104,'Jump • slide • jump',5),
      gate(-4,34,-132,'Late jump, then jump again',4),
    ]},
    menuCam:[[-11,37,93,-4,32,72],[5,39,23,-4,32,1]],
  };
}

export const TRACKS = [slipstream(), switchback(), cloudbreak(), apogee(), foundry(), deadlock()];
