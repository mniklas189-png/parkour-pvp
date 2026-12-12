import { test, expect, Page } from '@playwright/test';

async function boot(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e) + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' | ')));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // CI runners have no GPU (software rendering): use the Low preset there so frames stay fast.
  // Smoke tests check logic, not visuals: use the Low preset so software-rendered CI stays fast.
  // Synthetic (CDP) mouse moves carry no raw sensor counts, so raw pointer lock would see zero movement.
  await page.addInitScript(() => { if (!localStorage.getItem('vr.settings.v1')) localStorage.setItem('vr.settings.v1', JSON.stringify({ quality: 'low', shadows: false, renderScale: 0.6, version: 2, rawInput: false })); });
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
    test.setTimeout(120_000);
    await page.evaluate((id) => { const a = (window as any).__vr; a.startLocal({ mode: 'ffa', mapId: id, scoreLimit: 50, timeLimit: 600, bots: 7, botSkill: 2 }); a.resumeNow(); }, mapId);
    // GPU-less CI renders a few FPS in software and the sim caps catch-up per frame: wait for progress, not a fixed time
    await page.waitForTimeout(5_000);
    await page.waitForFunction(() => { const s = (window as any).__vr.session; return (s.latest?.tick ?? 0) > 30 && [...s.t.sim.players.values()].some((p: any) => p.shots > 0); }, null, { timeout: 90_000 });
    const r = await page.evaluate(() => {
      const app = (window as any).__vr; const s = app.session;
      return { players: s.latest?.players.length ?? 0, shots: [...s.t.sim.players.values()].reduce((n: number, p: any) => n + p.shots, 0), tick: s.latest?.tick ?? 0, fps: document.querySelector('.hud-perf')?.textContent, calls: app.renderer.info.calls };
    });
    console.log(`[${info.project.name}] ${mapId}:`, JSON.stringify(r));
    expect(r.players).toBe(8);
    // GPU-less CI renders a few FPS in software; the sim caps catch-up per frame, so only require progress
    expect(r.tick).toBeGreaterThan(30);
    expect(r.shots).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
}

test('practice range registers hits', async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(() => { const a = (window as any).__vr; a.startLocal({ mode: 'range', mapId: 'range', scoreLimit: 0, timeLimit: 0, bots: 0, botSkill: 1, infiniteAmmo: true }); a.resumeNow(); });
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
  const toolbar = (await page.locator('.t-top').boundingBox())!;
  const ammo = (await page.locator('.ammo').boundingBox())!;
  expect(toolbar.y + toolbar.height).toBeLessThanOrEqual(ammo.y);
  expect(toolbar.x + toolbar.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  for (const label of ['JUMP', 'SLIDE', 'AIM', 'RESET']) await expect(page.locator('.t-btn', { hasText: label })).toBeVisible();
  // Wait for the first grounded tick, then observe the jump even on slow software renderers.
  await page.waitForFunction(() => (window as any).__vr.session.mv.grounded);
  const y0 = await page.evaluate(() => (window as any).__vr.session.mv.pos.y);
  const box = (await page.locator('.t-btn', { hasText: 'JUMP' }).boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForFunction(y => (window as any).__vr.session.mv.pos.y > y + 0.1, y0, { timeout: 5000 });
});

test('desktop mouse turns the camera during ADS and draws after resolution changes', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop pointer lock');
  await boot(page);
  await page.getByRole('button', { name: /Play/ }).click();
  await page.getByRole('button', { name: /Practice Range/ }).click();
  await page.waitForFunction(() => document.pointerLockElement && (window as any).__vr.session.alive);
  await page.mouse.down({ button: 'right' });
  await page.waitForFunction(() => (window as any).__vr.session.ws.ads > 0.99);
  const yaw = () => page.evaluate(() => (window as any).__vr.session.viewYaw);
  const initial = await yaw();
  await page.mouse.move(900, 360);
  await expect.poll(yaw).not.toBe(initial);
  const afterSweep = await yaw();
  await page.mouse.move(906, 360);
  await expect.poll(yaw).not.toBe(afterSweep);
  await page.mouse.up({ button: 'right' });

  const order = await page.evaluate(() => new Promise<string[]>((resolve) => {
    const r = (window as any).__vr.renderer;
    const calls: string[] = [];
    const resize = r.applyPixelRatio.bind(r);
    const render = r.render.bind(r);
    r.applyPixelRatio = () => { resize(); calls.push('resize'); };
    r.render = () => { render(); calls.push('draw'); };
    // force the controller to see a second consecutive slow 1-second window on the next frame
    r.lastScaleChange = -10;
    r.dynScale = 1;
    r.refreshDt = 1 / 60;
    r.dtWindow = [0.09, 0.09, 0.09];
    r.winTime = 5;
    r.badWins = 1;
    requestAnimationFrame(() => { r.render = render; r.applyPixelRatio = resize; resolve(calls); });
  }));
  expect(order).toEqual(['resize', 'draw']);
});

test('every submenu has a working back button', async ({ page }) => {
  const errors = await boot(page);
  for (const name of [/Play/, /Loadout/, /Profile/, /Settings/]) {
    await page.getByRole('button', { name }).first().click();
    const back = page.getByRole('button', { name: /Back/ });
    await expect(back).toBeVisible();
    await expect(back).toContainText('Back');
    await back.click();
    await expect(page.locator('.nav-btn').first()).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('weapon models load and ADS aligns the sight with the camera axis', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop only');
  const errors = await boot(page);
  await page.evaluate(() => { const a = (window as any).__vr; a.startLocal({ mode: 'range', mapId: 'range', scoreLimit: 0, timeLimit: 0, bots: 0, botSkill: 1, infiniteAmmo: true }); a.resumeNow(); });
  await page.waitForFunction(() => { const vm = (window as any).__vr.session?.vm; return vm && [...vm.rigs.values()].some((r: any) => r.root.visible); }, null, { timeout: 60_000 });
  const res = await page.evaluate(async () => {
    const s = (window as any).__vr.session;
    s.input.mouseButtons = 4; // aim
    for (let i = 0; i < 100 && s.ws.ads < 0.999; i++) await new Promise((r) => setTimeout(r, 50));
    const vm = s.vm;
    const rig = [...vm.rigs.values()].find((r: any) => r.root.visible);
    const sight = rig.parts.sight; const p = sight.getWorldPosition(sight.position.clone());
    s.input.mouseButtons = 0;
    return { loaded: vm.rigs.size, x: p.x, y: p.y };
  });
  expect(res.loaded).toBeGreaterThan(0);
  expect(Math.abs(res.x)).toBeLessThan(0.003);
  expect(Math.abs(res.y)).toBeLessThan(0.003);
  expect(errors).toEqual([]);
});

test('offline 1v1 duel: countdown, rounds, victory pays credits', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop only');
  test.setTimeout(150_000);
  const errors = await boot(page);
  await page.evaluate(() => { const a = (window as any).__vr; a.startLocal({ mode: 'duel', mapId: 'crucible', scoreLimit: 2, timeLimit: 600, bots: 1, botSkill: 0 }); a.resumeNow(); });
  // countdown first (frozen), then live
  await page.waitForFunction(() => { const s = (window as any).__vr.session.latest; return s && s.phase === 'warmup' && s.roundT > 0; });
  await page.waitForFunction(() => (window as any).__vr.session.latest?.phase === 'live', null, { timeout: 40000 });
  // the bot stands still (slow software rendering would otherwise let it win rounds)
  await page.evaluate(() => (window as any).__vr.session.t.sim.bots.clear());
  const credits0 = await page.evaluate(() => (window as any).__vrShop.wallet.credits);
  for (let round = 0; round < 2; round++) {
    await page.waitForFunction(() => (window as any).__vr.session.latest?.phase === 'live', null, { timeout: 40000 });
    await page.evaluate(() => {
      const s = (window as any).__vr.session; const sim = s.t.sim;
      const me = sim.players.get(s.t.localId); const bot = [...sim.players.values()].find((p: any) => p.isBot);
      // land the hit inside a simulation tick so its events reach the client like a real kill
      const step = sim.step.bind(sim);
      sim.step = () => { step(); sim.damage(bot, me, 999, 1, 'kestrel', bot.mv.pos); sim.step = step; };
    });
    await page.waitForFunction((n) => { const l = (window as any).__vr.session.latest; return l && l.teamScores[0] + l.teamScores[1] >= n; }, round + 1, { timeout: 20000 });
  }
  await expect(page.locator('.end-res')).toHaveText('VICTORY', { timeout: 30000 });
  await expect(page.locator('.cr-earned')).toBeVisible();
  const credits1 = await page.evaluate(() => (window as any).__vrShop.wallet.credits);
  expect(credits1).toBeGreaterThan(credits0);
  expect(errors).toEqual([]);
});

test('shop: buy a finish with confirmation and see it equipped', async ({ page }) => {
  const errors = await boot(page);
  await page.getByRole('button', { name: /Shop/ }).first().click();
  await page.getByRole('button', { name: 'Finishes', exact: true }).click();
  // the screen updates in place: same 3D preview canvas, list keeps its scroll position
  await page.waitForFunction(() => !!document.querySelector('.wpreview canvas'));
  await page.evaluate(() => { (window as any).__pv = document.querySelector('.wpreview canvas'); const l = document.querySelector('.shop .wlist')!; l.scrollTop = 120; (window as any).__st = l.scrollTop; });
  await page.locator('.shop-card').nth(4).click();
  await page.locator('.shop-card').nth(2).click();
  const kept = await page.evaluate(() => ({ same: document.querySelector('.wpreview canvas') === (window as any).__pv, scroll: document.querySelector('.shop .wlist')!.scrollTop === (window as any).__st }));
  expect(kept).toEqual({ same: true, scroll: true });
  await page.locator('.shop-card', { hasText: 'Arctic' }).click();
  const buyBtn = page.getByRole('button', { name: /Buy · 300 CR/ });
  await buyBtn.click();
  await page.getByRole('button', { name: /Confirm · 300 CR/ }).click();
  await expect(page.locator('.shop-card', { hasText: 'Arctic' })).toContainText(/ON /);
  expect(await page.evaluate(() => document.querySelector('.wpreview canvas') === (window as any).__pv)).toBe(true);
  await expect(page.locator('.chip .cr')).toHaveText('1,200');
  const w = await page.evaluate(() => JSON.parse(localStorage.getItem('vr.shop.v1')!));
  expect(w.owned).toContain('finish:arctic');
  expect(w.credits).toBe(1200);
  // locked shop weapon in the loadout links to the shop
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Loadout/ }).click();
  await page.locator('.wcard.locked').first().click();
  await expect(page.locator('.wd-name')).toHaveText(/VANDAL|TALON/);
  expect(errors).toEqual([]);
});

test('chat and emotes in an offline match', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop keyboard');
  test.setTimeout(90_000);
  const errors = await boot(page);
  await page.evaluate(() => { const a = (window as any).__vr; a.startLocal({ mode: 'ffa', mapId: 'crucible', scoreLimit: 50, timeLimit: 600, bots: 3, botSkill: 0 }); a.resumeNow(); });
  await page.waitForFunction(() => (window as any).__vr.session?.alive);
  // chat: Enter opens, typing works (game keys are paused), Enter sends; bots answer "gg"
  await page.keyboard.press('Enter');
  const box = page.locator('.chat-box input');
  await expect(box).toBeFocused();
  await page.keyboard.type('gg everyone');
  await page.keyboard.press('Enter');
  await expect(page.locator('.chat-line.me')).toContainText('gg everyone');
  await expect(page.locator('.chat-line').filter({ hasNotText: 'everyone' }).first()).toBeVisible({ timeout: 15_000 });
  // emote wheel: hold B, press 3 -> cheer; third-person camera, viewmodel hidden
  await page.keyboard.down('KeyB');
  await expect(page.locator('.emote-wheel .ew-item').first()).toBeVisible();
  await page.keyboard.press('Digit3');
  await page.keyboard.up('KeyB');
  await page.waitForFunction(() => (window as any).__vr.session.localEmote?.e === 2);
  await page.waitForFunction(() => (window as any).__vr.renderer.drawViewmodel === false);
  const third = await page.evaluate(() => { const s = (window as any).__vr.session; const c = s.r.camera.position; const p = s.renderPos; return { vm: s.r.drawViewmodel, dist: Math.hypot(c.x - p.x, c.z - p.z) }; });
  expect(third.vm).toBe(false);
  expect(third.dist).toBeGreaterThan(0.5);
  // moving cancels it
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => !(window as any).__vr.session.localEmote);
  await page.keyboard.up('KeyW');
  expect(errors).toEqual([]);
});

test('trial starts facing the course, pauses and clears markers on mode change', async ({page}, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop pause controls');
  const errors = await boot(page);
  await page.evaluate(() => {
    const game = (window as any).__vr;
    game.startLocal({ mode: 'trial', mapId: 'urban', bots: 0, botSkill: 0, scoreLimit: 0, timeLimit: 0 });
    game.resumeNow();
  });
  await expect(page.locator('.waypoint')).toBeVisible();
  const state = await page.evaluate(() => {
    const game = (window as any).__vr, s = game.session;
    game.togglePause(true);
    return { tick: s.latest.tick, yaw: s.viewYaw, bounds: s.checkpoint.box.scale.toArray(), expected: s.t.map.trial.checkpoints[0].s };
  });
  expect(state.yaw).toBeCloseTo(Math.PI / 2);
  expect(state.bounds).toEqual(state.expected);
  await page.keyboard.press('KeyW');
  expect(await page.evaluate(() => (window as any).__vr.session.latest.tick)).toBe(state.tick);
  await page.getByRole('button', { name: /Leave match/ }).click();
  await page.getByRole('button', { name: /Play/ }).click();
  await page.getByRole('button', { name: /Practice Range/ }).click();
  await expect(page.locator('.hud-range')).toBeVisible();
  await expect(page.locator('.waypoint')).toBeHidden();
  expect(errors).toEqual([]);
});

test('hotbar and emote wheel keep their controls separate', async ({ page }, info) => {
  const errors = await boot(page);
  await page.getByRole('button', { name: /Play/ }).click();
  await page.getByRole('button', { name: /Practice Range/ }).click();
  const active = page.locator('.hot-slot[aria-pressed=true]');
  await expect(page.locator('.hot-slot')).toHaveCount(3);
  const mobile = info.project.name === 'mobile';
  if (mobile) {
    await page.locator('.hot-slot').last().tap();
  } else {
    await page.waitForFunction(() => !!document.pointerLockElement);
    await page.mouse.wheel(0, -100);
  }
  await expect(active).toHaveText(/FLUX KNIFE/);
  await page.waitForFunction(() => {
    const s = (window as any).__vr.session;
    return s.vm.rigs.get('knife')?.root.visible && s.ws.switchT === 0;
  });
  if (mobile) {
    await page.getByRole('button', { name: 'Emotes' }).tap();
    await page.getByRole('menuitem', { name: 'Dance' }).tap();
  } else {
    await page.mouse.wheel(0, 100);
    await expect(active).toHaveText(/KESTREL/);
    await page.keyboard.press('Digit3');
    await expect(active).toHaveText(/FLUX KNIFE/);
    await page.keyboard.press('KeyB');
    await page.mouse.wheel(0, 100);
    await expect(page.locator('.ew-item.on')).toHaveAttribute('aria-label', 'Wave');
    // Simulate a downward raw mouse delta under pointer lock, then click to confirm.
    await page.evaluate(() => document.dispatchEvent(new MouseEvent('mousemove', { movementY: 62 })));
    await expect(page.locator('.ew-item.on')).toHaveAttribute('aria-label', 'Dance');
    await page.mouse.down();
    await page.mouse.up();
  }
  await page.waitForFunction(() => {
    const s = (window as any).__vr.session;
    return s.localEmote?.e === 3 && s.players.isEmoting(s.t.localId);
  });
  await expect(page.locator('.emote-wheel')).toBeHidden();
  expect(await page.evaluate(() => {
    const s = (window as any).__vr.session;
    return [s.ws.active, s.ws.shotCounter];
  })).toEqual([2, 0]);
  expect(errors).toEqual([]);
});
