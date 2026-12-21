/**
 * Rebuild the map selector and lobby artwork from a clean game camera.
 * Run from the project root with node tools/render-maps.mjs [output-dir].
 * The preview server is temporary and only listens on this computer.
 */
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2] || 'apps/client/public';
// Camera position, target, horizontal field of view, optional roll in radians.
// Optional second view leaves space for the lobby runner and animated weather.
const cameras = {
  urban: [
    [-24, 10, 12, 8, 6, -6, 82],
    [21, 10, 7, 0, 9, -14, 83, 0.045],
  ],
  industrial: [[6, 14, -39, -7, 7, 5, 83]],
  arena: [[-31, 17, 27, 0, 4, 0, 80]],
  crucible: [[-23, 10, 14, 0, 3.6, 0, 87]],
  pulse: [[-12, 9, 9, 1, 2.2, 0, 87]],
  hoist: [[-19, 10, 14, 2, 2.4, 0, 88]],
  solstice: [
    [-22, 9, 18, 5, 6.2, 0, 83, -0.032],
    [-21, 8.5, 17, 5, 6.65, 0, 81, -0.042],
  ],
  overpass: [[-33, 12, 19, 3, 3, 0, 84]],
  afterglow: [
    [-20, 9.5, 17, 1, 4, 0, 82],
    [-11, 10, 18, -6, 15, -9, 86, -0.059],
  ],
  sunfall: [[-18, 8, 15, 1, 3.3, 0, 81]],
  riptide: [
    [-16, 9, 31, 2, 5.5, 4, 80],
    [30, 8.5, 23, 1, 7.85, -8, 83, -0.045],
  ],
  orbit: [
    [34, 15, 17, 0, 13, -4, 88],
    [24, 18, 16, 2, 19.6, -16, 82, 0.025],
  ],
  caldera: [[37, 17, -43, 0, 8, 2, 74]],
  sunscar: [[-37, 15, 46, 0, 7.7, 3, 75]],
  timberfall: [[-35, 19, 38, 1, 6, 0, 73]],
  sundial: [
    [-33, 15, 23, -2, 7, 0, 76],
    [-36, 14, 30, 8, 14, -1, 76, -0.04],
  ],
  junction: [[-27, 14, 19, -1, 6.5, 0, 78]],
  slipstream: [[7, 22, 63, 0, 19, 40, 87]],
  switchback: [[-16, 29, 15, -26, 22, -4, 83]],
  apogee: [[-16, 29, 54, -31, 28, 21, 89]],
};

const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL || 'chrome',
  args: ['--enable-gpu', '--use-angle=gl'],
});
let server;
try {
  server = await createServer({
    root: 'apps/client',
    configFile: 'apps/client/vite.config.ts',
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 14390, hmr: false, watch: null },
  });
  await server.listen();
  const page = await browser.newPage({ viewport: { width: 2304, height: 1296 }, serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.addInitScript(() =>
    localStorage.setItem(
      'vr.settings.v1',
      JSON.stringify({
        quality: 'high',
        shadows: true,
        dynamicResolution: false,
        renderScale: 1,
        masterVolume: 0,
        tutorialSeen: true,
        version: 2,
      })
    )
  );
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.__vr?.renderer);
  await page.evaluate(async () => {
    await document.fonts.load('italic 800 72px "Barlow Condensed"');
    await document.fonts.load('500 20px "JetBrains Mono"');
    const renderer = window.__vr.renderer;
    window.renderScene = renderer.render.bind(renderer);
    renderer.render = () => {};
  });

  // Stage all captures in memory. An invalid scene should leave the last
  // complete set on disk intact.
  const captures = [];
  for (const [id, views] of Object.entries(cameras)) {
    await page.evaluate(id => {
      const app = window.__vr;
      if (app.session) app.leave();
      const mode = ['caldera', 'timberfall', 'junction', 'sunscar', 'sundial'].includes(id)
        ? 'royale'
        : ['pulse', 'hoist', 'solstice', 'overpass'].includes(id)
          ? 'duel'
          : ['slipstream', 'switchback', 'apogee'].includes(id)
            ? 'trial'
            : 'ffa';
      app.startLocal({ mode, mapId: id, bots: 0, botSkill: 0, scoreLimit: 99, timeLimit: 999 });
      if (app.session?.t.map.id !== id) throw Error('Missing map ' + id);
      app.session.paused = true;
    }, id);
    // Vehicle props are loaded asynchronously from the local GLBs.
    await page.waitForFunction(() => {
      const s = window.__vr.session;
      return s.mapGroup.getObjectByName('props').children.length === s.t.map.brushes.filter(b => b.model).length;
    });
    for (const [i, view] of views.entries()) {
      const data = await page.evaluate(
        ({ view, i }) => {
          const { session, renderer: r } = window.__vr;
          const [x, y, z, tx, ty, tz, fov, roll = 0] = view;
          r.setFov(fov);
          r.camera.position.set(x, y, z);
          r.camera.lookAt(tx, ty, tz);
          r.camera.rotateZ(roll);
          r.camera.updateMatrixWorld(true);
          r.drawViewmodel = false;
          r.updateShadowCenter(x, y, z);
          session.sky.position.copy(r.camera.position);
          session.decor.userData.animate?.(1.46);
          window.renderScene();
          window.renderScene();
          const c = document.createElement('canvas');
          c.width = i ? 1920 : 896;
          c.height = (c.width * 9) / 16;
          const ctx = c.getContext('2d', { alpha: false });
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(r.canvas, 0, 0, c.width, c.height);
          return c.toDataURL('image/webp', i ? 0.87 : 0.9);
        },
        { view, i }
      );
      if (errors.length) throw Error(errors.join('\n'));
      if (!data.startsWith('data:image/webp') || data.length < 5000) throw Error('Invalid capture for ' + id);
      const dir = i ? 'backdrops' : 'maps';
      captures.push([dir, id, Buffer.from(data.split(',')[1], 'base64')]);
      console.log(dir, id);
    }
  }
  for (const [dir, id, bytes] of captures) {
    mkdirSync(join(out, dir), { recursive: true });
    writeFileSync(join(out, dir, id + '.webp'), bytes);
  }
} finally {
  await browser.close();
  await server?.close();
}
