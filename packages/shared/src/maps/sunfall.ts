import { B, box, clip, decor, pad, ramp, strip, tree } from './kit';
import { MapDef, SpawnDef } from './types';

// A walled hilltop garden. Run around the outside or cut through the two aqueduct arches.
const b: B = [box(0, -1, 0, 56, 1, 56, 'sidewalk'), box(0, 0, 0, 5, 2, 5, 'plaster_teal')];
const spawns: SpawnDef[] = [];
for (const s of [-1, 1]) {
  const yaw = s * 90, team = s < 0 ? 0 : 1;
  spawns.push({ p:[22*s,0,0], yaw, team });
  b.push(box(27*s, 0, 0, 2, 6, 56, 'brick_tan'), clip(27*s, 6, 0, 2, 30, 56),
    box(0, 0, 27*s, 52, 4, 2, 'plaster'), clip(0, 4, 27*s, 52, 30, 2),
    strip(26*s, 5.6, 0, .22, .35, 54, 'plaster_teal'), strip(0, 3.65, 26*s, 52, .35, .22, 'plaster_rust'),
    box(15*s, 0, 0, 3, 2.1, 5, 'plaster_rust'), box(0, 0, 19*s, 14, 2, 8, 'brick_tan'),
    ramp(0, 0, 12*s, 5, 2, 6, s > 0 ? 0 : 180, 'plaster'),
    box(0, 2, 20*s, 6, 1.2, 2, 'plaster_teal'), ...pad(0, 0, 5*s, 14, [0, -2*s]));
  // Sunlit roof gardens with long walls along the inner lane
  for (const z of [-1, 1]) {
    spawns.push({ p:[19*s,3,17*z], yaw, team }, { p:[10*s,0,8*z], yaw, team });
    b.push(box(18*s, 0, 17*z, 12, 3, 12, 'plaster'), ramp(18*s, 0, 8*z, 5, 3, 6, z > 0 ? 0 : 180, 'brick_tan'),
      strip(11.98*s, 2.5, 17*z, .06, .3, 12, 'plaster_teal'),
      box(14*s, 3, 14*z, 3, 1.2, 1, 'brick_tan'), ...tree(22*s,3,21*z,5),
      box(7*s, 0, 6*z, 2, 4.6, 3, 'plaster_rust'), box(7*s, 4.6, 6*z, 2.4, .4, 3.4, 'plaster_teal'),
      strip(5.98*s, 1, 6*z, .08, 2.65, .22, 'neon_d'));
    // Recessed gold panels in the piers and a pair of tall gatehouses on each side.
    b.push(strip(8.02*s, .25, 6*z, .08, 3.9, 1.65, 'plaster_teal'),
      strip(8.07*s, .55, 6*z, .08, 3.35, .29, 'neon_d'),
      box(25*s, 0, 9*z, 2, 9, 3, 'plaster_rust'),
      box(25*s, 9, 9*z, 2.7, .45, 3.7, 'plaster_teal'),
      box(25*s, 9.45, 9*z, 1.7, 1.2, 2.7, 'brick_tan'),
      strip(23.97*s, 4, 9*z, .1, 4.6, 1.5, 'plaster_teal'),
      strip(23.9*s, 4.5, 9*z, .1, 3.6, .18, 'neon_d'));
    // Stepped towers beyond the playable perimeter
    for (let i=0; i<4; i++) {
      const x = s*(6+i*7), h = 7+((i*5+z*s+1)%9);
      b.push(decor(x,-4,33*z,6,h+4,7,'plaster_rust'), decor(x,h,33*z,5,.65,6,'plaster'),
        decor(x,h+.65,33*z,3,1.3,4,'plaster_teal'));
    }
  }
  for (const z of [-1, 1]) {
    b.push(box(7*s, 3.1, 3.95*z, 2, .75, 1.1, 'brick_tan'),
      box(7*s, 2.5, 4.3*z, 2, .6, .6, 'brick_tan'),
      strip(7*s, 5, 6*z, 2.35, .05, .23, 'neon_d'));
  }
  b.push(box(7*s, 4.6, 0, 2.4, .4, 8.6, 'plaster_teal'),
    box(7*s, 3.85, 0, 2, .75, 9, 'brick_tan'));
}
export const SUNFALL: MapDef = {
  id:'sunfall', name:'Sunfall', tagline:'Vault the garden walls and race across the aqueducts.',
  brushes:b, spawns, duelSpawns:[spawns[0],spawns[5]], killY:-12, modes:['duel','ffa','tdm','trial'],
  theme:{
    skyTop:'#247fb1', skyHorizon:'#ffdfb0', skyBottom:'#d59168', fog:'#f2cfa0', fogNear:26, fogFar:112,
    sun:'#ffe2af', sunIntensity:3.1, sunDir:[-.76,.6,.26], hemiSky:'#d4edff', hemiGround:'#c37a54', hemiIntensity:1,
    exposure:1, clouds:.4, cloudTint:'#fff3df', envIntensity:.54,
    palette:{ sidewalk:'#d1a878', plaster:'#ffdda2', plaster_rust:'#c66139', plaster_teal:'#20757c', brick_tan:'#bc8355' },
  },
  trial:{ start:{ p:[-19,3,17],yaw:-90 }, gold:14, silver:20, bronze:30, checkpoints:[
    { p:[0,2,17],s:[5,5,6], cue: 'Take the aqueduct' }, { p:[18,3,17],s:[5,5,6], cue: 'Vault the garden wall' }, { p:[18,0,0],s:[5,5,5], cue: 'Drop between the towers' },
    { p:[18,3,-17],s:[5,5,6], cue: 'Climb the opposite wall' }, { p:[0,2,-17],s:[5,5,6], cue: 'Cross the aqueduct' }, { p:[-19,3,-17],s:[6,5,6], cue: 'Vault to the far corner' },
    { p:[-19,0,0],s:[5,5,5], cue: 'Drop between the towers' }, { p:[-19,3,17],s:[5,5,5], cue: 'Climb back to the start' },
  ] },
  menuCam:[[-19,11,21,2,3,0],[20,12,20,0,3,0],[20,10,-20,0,3,0],[-20,12,-20,0,3,0]],
};
