import { B, box, clip, decor, pad, ramp, strip } from './kit';
import { MapDef, SpawnDef } from './types';

// A suspended metro terminal. The upper tracks cross above an open plaza.
const b: B = [box(0, -1, 0, 68, 1, 48, 'arena_floor')];
const spawns: SpawnDef[] = [];
for (const s of [-1, 1]) {
  const team = s < 0 ? 0 : 1, yaw = s * 90;
  const light = s < 0 ? 'neon_a' : 'neon_b';
  b.push(box(33*s, 0, 0, 2, 8, 48, 'arena_dark'), clip(33*s, 8, 0, 2, 30, 48),
    box(0, 0, 23*s, 64, 1.3, 2, 'arena_dark'), clip(0, 1.3, 23*s, 64, 40, 2),
    strip(0, 1.3, 22.2*s, 64, .1, .32, 'neon_e'));
  // High concourse and long split ramps down to the underpass
  b.push(box(27*s, 0, 0, 10, 3, 22, 'arena_grey'), strip(21.98*s, 2.67, 0, .08, .14, 22, light),
    ramp(18*s, 0, 0, 6, 3, 8, yaw, 'arena_white'), box(10*s, 0, 0, 2, 4, 5, 'arena_accent'),
    strip(8.97*s, .4, 0, .08, 3.2, .38, light), strip(31.95*s, 6, 0, .12, .32, 36, light),
    ...pad(5*s, 0, 0, 16, [-2*s, 0]));
  spawns.push({ p: [27*s, 3, 0], yaw, team });
  for (const z of [-1, 1]) {
    spawns.push({ p: [26*s, 0, 17*z], yaw, team }, { p: [13*s, 4, 12*z], yaw, team });
    b.push(box(23*s, 3, 7*z, 2, 1.3, 3, 'arena_dark'),
      box(14*s, 0, 12*z, 12, 4, 6, 'arena_accent'), ramp(14*s, 0, 18*z, 5, 4, 6, z > 0 ? 180 : 0, 'arena_grey'),
      strip(14*s, 3.6, 8.98*z, 12, .14, .08, light),
      box(6*s, 0, 9*z, 1.4, 5, 4, 'arena_grey'), strip(5.28*s, .1, 9*z, .06, 4.7, .19, light),
      box(5.5*s, 0, 17*z, 6, 1.45, 2, 'arena_grey'));
  }
  // Mark the lift-off lane and frame the terminal with illuminated pylons.
  for (const z of [-1, 1]) {
    b.push(strip(5*s, .015, 2*z, 6, .025, .14, light),
      strip(14*s, 4.01, 9.24*z, 12, .03, .18, light),
      strip(27*s, 3.01, 10.7*z, 10, .03, .18, light));
    for (const x of [3, 10, 17]) {
      b.push(box(31*s, 0, x*z, 1.4, 8, 1.1, 'arena_dark', 0),
        strip(30.27*s, 3, x*z, .1, 4.9, .34, light));
    }
  }
  // Twin skybridges and a rail of light down each edge
  b.push(box(0, 3.55, s*12, 16, .45, 4, 'arena_dark'),
    strip(0, 3.78, s*9.98, 16, .16, .06, 'neon_e'), strip(0, 3.78, s*14.02, 16, .16, .06, 'neon_e'),
    strip(0, 4.01, 10.21*s, 16, .025, .2, 'neon_b'),
    strip(0, 4.01, 13.79*s, 16, .025, .2, 'neon_b'),
    box(0, 0, 5*s, 4, 5.2, 1.5, 'arena_dark'), strip(0, 4.7, 4.22*s, 4, .16, .1, light));
  // Distant skyline with illuminated corners and staggered ribbon windows
  for (let i = -6; i <= 6; i++) {
    const x = i * 7, z = (34 + (i*i % 5)*4)*s, height = 14 + (i*i + 3*i + 4) % 17;
    b.push(decor(x, -25, z, 6, height+25, 7, i % 2 ? 'arena_dark' : 'arena_grey'),
      strip(x + 2.7, -4, z-3.52*s, .18, height+4, .08, i % 3 ? light : 'neon_e'));
    for (let y = height-1; y > -6; y -= 3) b.push(strip(x-.35, y, z-3.52*s, 4.7, .19, .06, 'neon_e'));
  }
}
b.push(box(0, 4.8, 0, 5, .4, 8.5, 'arena_white'), strip(0, 5.2, 0, 5, .04, .28, 'neon_a'));

export const AFTERGLOW: MapDef = {
  id: 'afterglow', name: 'Afterglow', tagline: 'Rush the skybridges or launch through the station.',
  theme: {
    skyTop:'#151048', skyHorizon:'#df609a', skyBottom:'#1a2243', fog:'#8b61bb', fogNear:24, fogFar:90,
    sun:'#ffbfdb', sunIntensity:2, sunDir:[.3,.67,-.7], hemiSky:'#c2d5ff', hemiGround:'#bd9ac8', hemiIntensity:1.28,
    exposure:1, clouds:.32, cloudTint:'#ba9bf8', envIntensity:.75,
    palette: { arena_floor:'#66739a', arena_accent:'#484a89', arena_grey:'#515b87', arena_dark:'#252341', neon_a:'#ff4090', neon_e:'#a68dff' },
  },
  brushes:b, spawns, duelSpawns:[spawns[0],spawns[5]], killY:-16, modes:['ffa','tdm','duel','trial'],
  trial: { start:spawns[0], gold:13, silver:18, bronze:26, checkpoints:[
    { p:[-14,4,-12],s:[6,5,5], cue: 'Reach the left skybridge' }, { p:[12,4,-12],s:[6,5,5], cue: 'Sprint across the bridge' }, { p:[26,3,0],s:[7,5,6], cue: 'Turn right to the platform' },
    { p:[12,4,12],s:[6,5,5], cue: 'Cut right onto the bridge' }, { p:[-14,4,12],s:[6,5,5], cue: 'Cross the station' }, { p:[-27,3,0],s:[7,5,6], cue: 'Return to the start' },
  ] },
  menuCam:[[-23,10,15,2,4,0],[22,9,15,0,4,0],[22,9,-15,0,4,0],[-22,10,-15,0,4,0]],
};
