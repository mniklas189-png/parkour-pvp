/**
 * Bake the hinged 3D models and cache the game's existing inventory previews for the store.
 * From the repository root run PW_CHANNEL=chrome node tools/render-crates.mjs
 * Pass --items to rebuild only the still images.
 */
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';

const out = 'apps/client/public/crates';
const stills = 'apps/client/src/render/rewards';
async function writeWebp(file, data) {
  if (!data.startsWith('data:image/webp;')) throw new Error('WebP encoder unavailable');
  const buffer = Buffer.from(data.split(',')[1], 'base64');
  await writeFile(file, buffer);
  return buffer.length;
}
const dev = await createServer({ root: 'apps/client', server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' });
let browser;
try {
  await mkdir(out, { recursive: true });
  await mkdir(stills, { recursive: true });
  await dev.listen();
  const { CRATES, CATALOG } = await dev.ssrLoadModule('@vr/shared');
  browser = await chromium.launch({ channel: process.env.PW_CHANNEL, args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const page = await browser.newPage();
  // A blank local document imports the renderer without starting the game loop.
  await page.route('**/bake-crates', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Crate studio</title>' }));
  await page.goto(dev.resolvedUrls.local[0] + 'bake-crates');
  await page.evaluate(() => localStorage.setItem('vr.settings.v1', JSON.stringify({ quality: 'high', version: 2 })));
  for (const { id } of CRATES) {
    if (process.argv.includes('--items')) break;
    const data = await page.evaluate(async id => {
      const { OPENING, renderCrate } = await import('/src/render/thumbs.ts');
      const { columns, rows, size, duration } = OPENING;
      const canvas = document.createElement('canvas');
      canvas.width = columns*size;
      canvas.height = rows*size;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      const rig = renderCrate(id);
      try {
        for (let i=0; i<columns*rows; i++) {
          rig.draw(i*duration/(columns*rows));
          ctx.drawImage(rig.canvas, (i%columns)*size, Math.floor(i/columns)*size, size, size);
        }
        const atlas = canvas.toDataURL('image/webp', .89);
        if (id === 'prime') return { atlas };
        // A 16-frame strip for the live loot panel avoids using a full atlas in a match.
        const strip = document.createElement('canvas');
        strip.width = 16*128;
        strip.height = 128;
        const mini = strip.getContext('2d');
        mini.imageSmoothingQuality = 'high';
        for (let i=0; i<16; i++) {
          const frame = Math.round((columns*rows-1)*(.15+.85*i/15));
          mini.drawImage(canvas, (frame%columns)*size, Math.floor(frame/columns)*size, size, size, i*128, 0, 128, 128);
        }
        return { atlas, loot: strip.toDataURL('image/webp', .9) };
      } finally { rig.dispose(); }
    }, id);
    const bytes = await writeWebp(out + '/' + id + '.webp', data.atlas);
    if (data.loot) await writeWebp(out + '/loot-' + id + '.webp', data.loot);
    console.log(id, Math.round(bytes / 1024) + ' KiB');
  }
  const items = [
    ...CRATES.map(({id}) => ({kind:'crate', id})),
    ...CATALOG.filter(item => ['weapon','finish','knife','blade','skin'].includes(item.kind)),
  ];
  let total = 0;
  for (const {kind,id} of items) {
    const data = await page.evaluate(async ({kind,id}) => {
      const { renderItem, renderClosedCrate } = await import('/src/render/thumbs.ts');
      const src = await (kind === 'crate' ? renderClosedCrate(id) : renderItem(kind, id, 'prize'));
      const img = new Image();
      img.src = src;
      try {
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        canvas.getContext('2d').drawImage(img, 0, 0);
        return canvas.toDataURL('image/webp', .92);
      } finally { URL.revokeObjectURL(src); }
    }, {kind,id});
    total += await writeWebp(stills + '/' + kind + '-' + id + '.webp', data);
  }
  console.log(items.length, 'previews', Math.round(total / 1024) + ' KiB');
} finally {
  await browser?.close();
  await dev.close();
}
