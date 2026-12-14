import { BF } from '../physics/brush';
import { ROYALE_HALF as H } from '../game/royale';
import { B, box, clip, container, crate, pad, ramp, strip, tower, wall } from './kit';
import { buildRing, gold, Palette, RingPlan } from './districts';
import { ChestDef, MapDef, SpawnDef } from './types';

// All three arenas share one size, storm and minimap scale. Chests next to each spawn come first;
// gold chests come last.
export function caches(spawns: SpawnDef[], extra: [number,number,number][], rare: [number,number,number][] = []): ChestDef[] {
  return [
    ...spawns.map(({p:[x,y,z],yaw}): ChestDef =>({x:x-4*Math.sin(yaw*Math.PI/180),y,z:z-4*Math.cos(yaw*Math.PI/180)})),
    ...extra.map(([x,y,z]): ChestDef =>({x,y,z})),
    ...gold(rare),
  ];
}

// The 196 m core of each arena is hand built. Twelve districts wrap around it.
function field(floor: string) {
  const b: B = [box(0,-1,0,2*H+4,1,2*H+4,floor)];
  for (const s of [-1,1]) b.push(clip((H+1)*s,0,0,2,70,2*H+4),clip(0,0,(H+1)*s,2*H+4,70,2));
  return b;
}

const CANYON_PALETTE: Palette = {
  wall:'brick_tan',wall2:'plaster_rust',trim:'trim',roof:'timber',windows:'window_warm',rock:'reef',deck:'timber',accent:'metal_yellow',
  containers:['container_red','container_yellow','container_green','container_blue'],
};
const CANYON_RING: RingPlan[] = [
  {template:'span',turn:0,name:'TRESTLE'},{template:'depot',turn:0,name:'RAILYARD'},{template:'ruins',turn:90,name:'OLD MISSION'},
  {template:'terrace',turn:0,name:'MESA'},{template:'fort',turn:0,name:'FORT RED'},{template:'outpost',turn:90,name:'WATCH'},
  {template:'depot',turn:90,name:'FREIGHT'},{template:'terrace',turn:180,name:'BUTTE'},{template:'span',turn:90,name:'AQUEDUCT'},
  {template:'outpost',turn:0,name:'SIGNAL'},{template:'ruins',turn:0,name:'PUEBLO'},{template:'fort',turn:90,name:'GARRISON'},
];

function canyon(): MapDef {
  const b=field('sand');
  const ring=buildRing(CANYON_PALETTE,CANYON_RING,4421);
  const extra: [number,number,number][] = [];
  const rare: [number,number,number][] = [[31,7.4,0],[-31,7.4,0],...ring.gold];
  for(const s of [-1,1]) {
    // Tall rock shelves leave two dry riverbeds alongside the tracks.
    b.push(box(40*s,0,0,24,7,70,'reef'),box(40*s,7,0,24,.4,70,'sand'),
      ramp(40*s,0,-45,10,7.4,20,180,'reef'),ramp(40*s,0,45,10,7.4,20,0,'reef'),
      ramp(61*s,0,0,11,7.4,18,-90*s,'reef'), ...pad(22*s,0,0,21,[10*s,0]),
      box(36*s,7.4,0,4,.9,11,'metal_yellow'),box(40*s,7.4,0,5,7,7,'brick_tan'),
      box(40*s,14.4,0,7,.35,9,'timber'),
      box((H-2)*s,0,0,4,4,2*H-4,'reef'),box(0,0,(H-2)*s,2*H-8,4,4,'reef'));
    extra.push([64*s,0,12],[0,0,65*s]);
    for (const t of [-1,1]) {
      // Twin trestles. The track between them passes under the bridge.
      b.push(...(t>0?[box(0,6.8,14*s,56,.6,6,'timber',BF.HANGING)]:[]),
        box(14*t,0,14*s,2.4,6.8,5.8,'metal_dark'),box(22*t,0,14*s,2.4,6.8,5.8,'metal_dark'),
        crate(t*11,7.4,14*s,1.5),strip(0,7.4,14*s+t*2.7,56,.09,.22,'metal_yellow'),
        box(16*t,0,32*s,4,5,15,'reef',0,30*t*s), ...pad(8*t,0,22*s,20,[0,-6*s]),
        box(41*t,7.4,22*s,9,3,6,'plaster_rust'), crate(46*t,7.4,18*s,1.5),
        box(68*t,0,40*s,10,6,9,'reef'),box(68*t,6,40*s,8,2,7,'reef'),
        box(73*t,0,58*s,7,4,18,'reef',0,-24*t*s),
        ...container(15*t,0,59*s,22*s*t,'container_green'),crate(16*t,0,66*s,2));
      extra.push([27*t,7.4,14*s],[5*t,0,33*s],[72*t,0,47*s]);
    }
    b.push(strip(2.4*s,.01,0,.4,.06,180,'metal'));
    // South station and north mining camp have different approaches.
    b.push(...tower(48*s,64,14,13,6,'brick_tan',{windows:'window_warm',roof:'timber'}),
      ...wall('z',48,76,58*s,0,4,.75,'timber',[{at:62,w:5}],BF.HANGING),
      ...pad(48*s,0,76,18,[0,-6]), ...container(44*s,0,-66,0,'container_red'),
      ...container(52*s,0,-71,90,'container_yellow'), ...container(44*s,2.6,-66,0,'container_blue'),
      box(50*s,0,-53,7,3,6,'metal_dark'), crate(50*s,3,-53,1.5));
    extra.push([48*s,6.1,64],[46*s,0,-60]);
  }
  b.push(box(-5,0,1,2,2,5,'metal_dark'),crate(5,0,-2,2), ...container(0,0,-46,90,'container_yellow'));
  b.push(...ring.brushes);
  return {id:'canyon',name:'Redline Canyon',tagline:'Race the trestles or disappear into the dry riverbed.',
    modes:['royale'], brushes:b, spawns:ring.spawns, killY:-18,
    royale:{half:H,chests:caches(ring.spawns,[...extra,...ring.chests],rare),
      landmarks:[['DEPOT',0,64],['MINES',0,-66],['WEST',-42,0],['EAST',42,0],...ring.landmarks]},
    theme:{skyTop:'#5525a5',skyHorizon:'#ff9455',skyBottom:'#ffcd75',fog:'#ffc59e',fogNear:48,fogFar:286,
      sun:'#ffce81',sunIntensity:3.1,sunDir:[-.76,.52,.45],hemiSky:'#ffdfea',hemiGround:'#d88785',
      hemiIntensity:1.52,exposure:1,clouds:.4,cloudTint:'#ffaf90',envIntensity:.68,
      palette:{sand:'#e9a160',reef:'#b44f34',brick_tan:'#edaf72',timber:'#703c30',metal_yellow:'#fcd043'}},
    menuCam:[[27,23,41,-5,6,-14],[-69,27,64,12,4,2]]};
}

const HAVEN_PALETTE: Palette = {
  wall:'plaster',wall2:'plaster_teal',trim:'trim',roof:'plaster_teal',windows:'window_cool',rock:'reef',deck:'timber',accent:'wood',
  containers:['container_blue','container_yellow','container_white','container_green'],
};
const HAVEN_RING: RingPlan[] = [
  {template:'outpost',turn:0,name:'LIGHTHOUSE'},{template:'terrace',turn:0,name:'VOLCANO'},{template:'depot',turn:0,name:'DOCKS'},
  {template:'ruins',turn:90,name:'TEMPLE'},{template:'span',turn:0,name:'RIGGING'},{template:'fort',turn:90,name:'FORTRESS'},
  {template:'terrace',turn:180,name:'CLIFFS'},{template:'span',turn:90,name:'GANTRY'},{template:'depot',turn:180,name:'CANNERY'},
  {template:'fort',turn:0,name:'STRONGHOLD'},{template:'outpost',turn:90,name:'BEACON'},{template:'ruins',turn:0,name:'LAGOON RUINS'},
];

function haven(): MapDef {
  const b=field('lagoon');
  const ring=buildRing(HAVEN_PALETTE,HAVEN_RING,9137);
  const extra: [number,number,number][] = [];
  const rare: [number,number,number][] = [[57,6.6,24],[-57,6.6,-24],...ring.gold];
  for (const s of [-1,1]) {
    b.push(box(0,0,58*s,110,1.8,18,'sand'),ramp(0,0,44*s,12,1.8,10,90-90*s,'sand'),
      ramp(0,0,72*s,12,1.8,10,90+90*s,'sand'),
      box(58*s,0,0,19,1.8,80,'sand'),ramp(43*s,0,0,10,1.8,11,90*s,'sand'),
      ramp(73*s,0,0,10,1.8,11,-90*s,'sand'),
      box(0,2.9,27*s,5,.5,39,'timber',BF.HANGING),box(28*s,2.9,0,41,.5,5,'timber',BF.HANGING),
      ...pad(0,1.8,51*s,14,[0,-12*s]),...pad(51*s,1.8,0,14,[-12*s,0]),
      box(0,0,31*s,5,2.9,2,'wood'), box(31*s,0,0,2,2.9,5,'wood'),
      box(10*s,0,0,6,6.5,12,'plaster_teal'),box(10*s,6.5,0,7,.5,13,'trim'),
      box(0,0,10*s,12,3.4,5,'plaster'), ...pad(0,0,17*s,15,[0,-7*s]),
      box(6*s,0,4*s,2,4,2,'wood'),box((H-4)*s,0,0,1,1,2*H-8,'wood'),box(0,0,(H-4)*s,2*H-9,1,1,'wood'));
    extra.push([0,3.4,24*s],[24*s,3.4,0],[0,1.8,60*s],[57*s,1.8,0]);
    for (const t of [-1,1]) {
      b.push(box(72*s,0,68*t,16,2,13,'sand'),box(70*s,2,68*t,5,3,7,'reef'),
        box(31*s,0,28*t,19,2.6,18,'sand'),ramp(31*s,0,14*t,7,2.6,10,90-90*t,'timber'),
        box(32*s,2.6,29*t,8,3.3,8,'plaster'),box(32*s,5.9,29*t,10,.5,10,'plaster_teal'),
        ...pad(24*s,2.6,32*t,14,[9*s,0]), box(13*s,0,37*t,5,5,10,'reef',0,s*t*30),
        box(14*s,1.8,60*t,8,3,4,'reef'), crate(19*s,1.8,54*t,1.8),
        box(57*s,1.8,24*t,9,4.4,14,'plaster_rust'),box(57*s,6.2,24*t,11,.4,16,'trim'),
        ...pad(63*s,1.8,16*t,16,[-4*s,7*t]),box(78*s,0,10*t,6,3,7,'reef'));
      extra.push([27*s,2.6,22*t],[74*s,2,67*t]);
      if (s*t<0) extra.push([57*s,6.6,24*t]);
    }
    // A row of raised villas opposite the container pier.
    b.push(...tower(38*s,58,14,12,6,'plaster',{y:1.8,windows:'window_cool',roof:'plaster_teal'}),
      ...container(38*s,1.8,-60,0,'container_blue'),...container(42*s,1.8,-53,0,'container_yellow'),
      ...container(36*s,4.4,-60,0,'container_white'));
    extra.push([28*s,1.8,59],[29*s,1.8,-59]);
  }
  b.push(box(0,6.5,0,16,.5,6,'plaster',BF.HANGING),box(0,7,0,4,10,4,'plaster_rust'),
    box(0,17,0,6,1,6,'trim'),box(0,18,0,3,3,3,'glass'),box(0,21,0,5,1,5,'plaster_teal'),...ring.brushes);
  return {id:'haven',name:'Azure Keys',tagline:'Chain island jumps beneath the lighthouse and cut through the shallows.',
    modes:['royale'],brushes:b,spawns:ring.spawns,killY:-12,royale:{half:H,chests:caches(ring.spawns,[...extra,...ring.chests],rare),
      landmarks:[['PIER',0,-59],['VILLAS',0,59],['REEF',-57,0],['COVE',57,0],...ring.landmarks]},
    theme:{skyTop:'#1179ce',skyHorizon:'#c1ffff',skyBottom:'#1dc9dd',fog:'#bbf5ff',fogNear:56,fogFar:250,
      sun:'#fff8ca',sunIntensity:2.68,sunDir:[-.44,.72,-.51],hemiSky:'#d2f3ff',hemiGround:'#75e1e6',hemiIntensity:1.4,
      exposure:1,clouds:.55,cloudTint:'#ffffff',envIntensity:.55,palette:{sand:'#f7d189',reef:'#aa725c',plaster_rust:'#ff7052'}},
    menuCam:[[42,24,42,0,6,-4],[8,32,-62,0,4,3]]};
}
export const CANYON = canyon();
export const HAVEN = haven();
