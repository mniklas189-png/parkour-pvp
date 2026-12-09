import { test, expect, Page } from '@playwright/test';

async function boot(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e) + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' | ')));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // CI runners have no GPU (software rendering): use the Low preset there so frames stay fast.
  if (process.env.CI) await page.addInitScript(() => localStorage.setItem('vr.settings.v1', JSON.stringify({ quality: 'low', shadows: false, renderScale: 0.6 })));
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).__vr, null, { timeout: 30_000 });
  await expect(page.getByRole('button', { name: /Play/ })).toBeVisible();
  return errors;
}

test('main menu navigation works', async ({ page }) => {
  const errors = await boot(page);
  await page.getByRole('button', { name: /Play/ }).click();
  await expect(page.getByRole('button', { name: /Practice Range/ })).toBeVisible();
  await page.getByText('Free for All', { exact: true }).first().click();
  await expect(page.getByText('Bot difficulty')).toBeVisible();
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Settings/ }).click();
  await expect(page.getByText('Mouse sensitivity')).toBeVisible();
  for (const tab of ['Keybinds', 'Video', 'Audio', 'Crosshair', 'Touch & Pad', 'Gameplay']) await page.getByRole('button', { name: tab, exact: true }).click();
  expect(errors).toEqual([]);
});

for (const mapId of ['urban', 'industrial', 'arena']) {
  test(`offline bot match runs on ${mapId}`, async ({ page }, info) => {
    const errors = await boot(page);
    await page.evaluate((id) => (window as any).__vr.startLocal({ mode: 'ffa', mapId: id, scoreLimit: 50, timeLimit: 600, bots: 7, botSkill: 2 }), mapId);
    await page.waitForTimeout(10_000);
    const r = await page.evaluate(() => {
      const app = (window as any).__vr; const s = app.session;
      return { players: s.latest?.players.length ?? 0, shots: [...s.t.sim.players.values()].reduce((n: number, p: any) => n + p.shots, 0), tick: s.latest?.tick ?? 0, fps: document.querySelector('.hud-perf')?.textContent, calls: app.renderer.info.calls };
    });
    console.log(`[${info.project.name}] ${mapId}:`, JSON.stringify(r));
    expect(r.players).toBe(8);
    expect(r.tick).toBeGreaterThan(60);
    expect(r.shots).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
}

test('practice range registers hits', async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(() => (window as any).__vr.startLocal({ mode: 'range', mapId: 'range', scoreLimit: 0, timeLimit: 0, bots: 0, botSkill: 1, infiniteAmmo: true }));
  await page.waitForFunction(() => (window as any).__vr.session.alive);
  await page.evaluate(() => {
    const s = (window as any).__vr.session;
    s.input.mouseButtons = 4;
  });
  await page.waitForFunction(() => (window as any).__vr.session.ws.ads >= 0.99);
  await page.evaluate(() => {
    const s = (window as any).__vr.session;
    s.viewPitch = Math.atan2(1.2 - s.r.camera.position.y, 44.5);
    s.input.mouseButtons = 5;
  });
  await page.waitForFunction(() => (window as any).__vr.session.hits > 0);
  const hits = await page.evaluate(() => (window as any).__vr.session.hits);
  expect(hits).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('touch controls appear on mobile', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'mobile only');
  await boot(page);
  await page.evaluate(() => (window as any).__vr.startLocal({ mode: 'trial', mapId: 'urban', scoreLimit: 0, timeLimit: 0, bots: 0, botSkill: 1 }));
  await page.waitForTimeout(1000);
  await expect(page.locator('.touch')).toBeVisible();
  for (const label of ['JUMP', 'SLIDE', 'AIM', 'RESET']) await expect(page.locator('.t-btn', { hasText: label })).toBeVisible();
  // jump button drives the simulation
  const y0 = await page.evaluate(() => (window as any).__vr.session.mv.pos.y);
  const box = (await page.locator('.t-btn', { hasText: 'JUMP' }).boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(150);
  const y1 = await page.evaluate(() => (window as any).__vr.session.mv.pos.y);
  expect(y1).toBeGreaterThan(y0 + 0.1);
});
