/**
 * Animation test stage: drives one remote-player avatar with synthetic net state and captures
 * side-on frames. Dev server on :5173 required.
 *   node tools/animstage.mjs <outDir> <case> [frames]
 * cases: run walk crouch slide air wallrun strafe back idle
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
const [out = 'shots', which = 'run', nFrames = '8'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--use-angle=gl'] });
const p = await b.newPage({ viewport: { width: 1200, height: 700 } });
p.on('pageerror', (e) => console.log('pageerror', String(e)));
await p.goto('http://localhost:5173/');
await p.waitForFunction(() => !!window.__vr);
await p.evaluate(async () => {
  const R = window.__vr.renderer;
  const { PlayerViews } = await import('/src/render/players.ts');
  const { loadRunner } = await import('/src/render/models.ts');
  await loadRunner();
  const canvas = document.createElement('canvas');
  canvas.width = 1200; canvas.height = 700;
  canvas.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#9aa3ad';
  document.body.appendChild(canvas);
  const gl = new R.gl.constructor({ canvas, antialias: true });
  gl.outputColorSpace = R.gl.outputColorSpace; gl.toneMapping = R.gl.toneMapping;
  const scene = new R.scene.constructor();
  scene.background = null;
  const cam = new R.camera.constructor(32, 1200 / 700, 0.1, 100);
  const sun = new R.sun.constructor(0xffffff, 2.6); sun.position.set(3, 6, 4); scene.add(sun);
  scene.add(new R.hemi.constructor(0xdfe8f2, 0x5a5550, 1.4));
  const pv = new PlayerViews();
  scene.add(pv.group);
  window.__stage = { gl, scene, cam, pv };
});
const cases = {
  run: { speed: 7.8, state: 0, flags: 1 | 16 },
  walk: { speed: 4.0, state: 0, flags: 1 },
  crouch: { speed: 2.9, state: 0, flags: 1 | 2 },
  slide: { speed: 10, state: 2, flags: 1 | 2 },
  air: { speed: 7, state: 1, flags: 1, vy: 3 },
  wallrun: { speed: 9, state: 3, flags: 1 },
  strafe: { speed: 5.4, state: 0, flags: 1, side: true },
  back: { speed: 4.5, state: 0, flags: 1, back: true },
  idle: { speed: 0, state: 0, flags: 1 },
};
const emoteIx = which.startsWith('emote-') ? +which.slice(6) : -1;
const c = emoteIx >= 0 ? { speed: 0, state: 0, flags: 1, emote: emoteIx } : cases[which];
await p.evaluate(async ([c, n]) => {
  const { gl, scene, cam, pv } = window.__stage;
  // the avatar faces +X (yaw -90deg); moves along its facing (or sideways / backwards)
  const yaw = -Math.PI / 2;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  let vx = fx * c.speed, vz = fz * c.speed;
  if (c.side) { vx = 0; vz = c.speed; }
  if (c.back) { vx = -vx; vz = -vz; }
  const dt = 1 / 60;
  let x = 0, z = 0;
  window.__frames = [];
  const frame = () => {
    x += vx * dt; z += vz * dt;
    const np = { id: 7, x, y: 0, z, vx, vy: c.vy ?? 0, vz, yaw, pitch: 0, state: c.state, flags: c.flags, weapon: 0, ads: 0, hp: 150, team: 1 };
    pv.sync([{ p: np, name: 'Test', friendly: false, isLocal: false, skin: 'vanguard' }], dt, cam);
    if (c.emote !== undefined) { cam.position.set(x + 3.2, 1.3, z + 3.4); cam.lookAt(x, 1.0, z); } else { cam.position.set(x, 1.0, z + 5.2); cam.lookAt(x, 0.9, z); }
    gl.render(scene, cam);
  };
  for (let i = 0; i < 90; i++) frame(); // settle + load the gun
  await new Promise((r) => setTimeout(r, 800));
  for (let i = 0; i < 30; i++) frame();
  if (c.emote !== undefined) pv.playEmote(7, c.emote);
  window.__step = (k) => { for (let i = 0; i < k; i++) frame(); };
}, [c, +nFrames]);
for (let i = 0; i < +nFrames; i++) {
  await p.evaluate(() => window.__step(4));
  await p.locator('canvas').last().screenshot({ path: `${out}/anim_${which}_${i}.png` });
}
await b.close();
console.log('ok', which);
