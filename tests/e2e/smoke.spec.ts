import { test, expect, Page } from '@playwright/test';

async function boot(page: Page, url = '/') {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e) + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' | ')));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // Smoke tests check logic, not visuals: use the Low preset so software-rendered CI stays fast.
  // Synthetic (CDP) mouse moves carry no raw sensor counts, so raw pointer lock would see zero movement.
  await page.addInitScript(() => { if (!localStorage.getItem('vr.settings.v1')) localStorage.setItem('vr.settings.v1', JSON.stringify({ quality: 'low', shadows: false, renderScale: 0.6, version: 2, rawInput: false })); });
  await page.goto(url);
  await page.waitForFunction(() => !!(window as any).__vr, null, { timeout: 30_000 });
  await expect(page.getByRole('button', { name: /Play/ })).toBeVisible();
  return errors;
}

test('lobby follows equipped gear and restores the chosen portrait, background and gun slot', async ({ page }) => {
  const errors = await boot(page);
  const frame = () => page.locator('.lobby-runner canvas').evaluate(el => (el as HTMLCanvasElement).toDataURL());
  const starter = await frame();
  await page.evaluate(() => {
    const shop = (window as any).__vrShop;
    shop.buy('skin', 'ash');
    shop.equipSkin('ash');
  });
  const ash = await frame();
  expect(ash !== starter).toBe(true);
  await page.evaluate(() => {
    const shop = (window as any).__vrShop;
    shop.buy('finish', 'arctic');
    shop.equipFinish('kestrel', 'arctic');
  });
  const arctic = await frame();
  expect(arctic !== ash).toBe(true);
  await page.locator('.identity').click();
  await expect(page.locator('.portrait-grid button:not(.locked)')).toHaveCount(2);
  await expect(page.locator('.background-grid button:not(.locked)')).toHaveCount(2);
  await page.getByRole('button', { name: 'Ash', exact: true }).click();
  await page.getByRole('button', { name: 'Meridian', exact: true }).click();
  await page.getByRole('button', { name: /Sidearm ·/i }).click();
  await page.reload();
  await expect(page.locator('.identity img')).toHaveAttribute('src', /ash\.webp$/);
  await expect(page.locator('.lobby .wallpaper img')).toHaveAttribute('src', /urban\.webp/);
  expect(await frame() !== arctic).toBe(true);
  await page.locator('.identity').click();
  await expect(page.getByRole('button', { name: /Sidearm ·/i })).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('shop scrolls at the viewport edge and sells animated wallpapers', async ({ page }) => {
  const errors = await boot(page);
  await page.getByRole('button', { name: 'Shop', exact: true }).click();
  const rail = page.locator('.store-rail');
  await expect(rail).toBeVisible();
  const { width } = page.viewportSize()!;
  const bounds = (await rail.boundingBox())!;
  const y = bounds.y + bounds.height / 2;
  for (const x of [width - 1, 0, width - 1]) {
    await page.mouse.move(x, y);
    await expect.poll(() => rail.evaluate((el, right) => {
      const remaining = right ? el.scrollWidth - el.clientWidth - el.scrollLeft : el.scrollLeft;
      return !el.classList.contains('gliding') && remaining < 2;
    }, x > 0), { timeout: 12000 }).toBe(true);
  }
  await expect(page.locator('[data-tab=catalog]')).toHaveClass(/on/);
  await page.locator('[data-id=catalog]').click();
  await page.getByRole('button', { name: 'Wallpapers', exact: true }).click();
  await expect(page.locator('.wallpaper-list .wcard')).toHaveCount(6);
  for (const id of ['sundial', 'orbit']) {
    await page.locator(`[data-id=${id}]`).click();
    await expect(page.locator('.wpreview .wallpaper img')).toHaveAttribute('src', new RegExp(id + '[.]webp$'));
    await expect(page.locator('[data-id=buy]')).toHaveCount(0);
    await expect(page.locator('[data-id=goto-crate]')).toBeVisible();
  }
  await page.locator('[data-id=riptide]').click();
  const preview = page.locator('.wpreview .wallpaper canvas');
  const firstFrame = await preview.evaluate(el => (el as HTMLCanvasElement).toDataURL());
  await expect.poll(() => preview.evaluate((el, first) =>
    (el as HTMLCanvasElement).toDataURL() !== first, firstFrame)).toBe(true);
  await expect(page.locator('[data-id=goto-crate]')).toContainText('SUPPLY CRATE');
  const buy = page.locator('[data-id=buy]');
  await expect(buy).toContainText('500 CR');
  await buy.click();
  await expect(buy).toContainText('Confirm');
  await buy.click();
  await expect(page.locator('[data-id=riptide]')).toContainText('EQUIPPED');
  expect(await page.evaluate(() => (window as any).__vrShop.wallet.credits)).toBe(1000);
  await page.reload();
  await expect(page.locator('.lobby .wallpaper img')).toHaveAttribute('src', /riptide\.webp$/);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.locator('.lobby .wallpaper img')).toBeVisible();
  await expect(page.locator('.wallpaper canvas')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('main menu navigation works', async ({ page }) => {
  const errors = await boot(page);
  await page.getByRole('button', { name: /Play/ }).click();
  for (const name of [/Quick Match/, /Battle Royale/, /Quick 1v1/, /With Friends/]) await expect(page.getByRole('button', { name })).toBeVisible();
  await page.getByRole('button', { name: /Vs Bots/ }).click();
  await expect(page.getByText('Bot difficulty')).toBeVisible();
  await page.getByRole('button', { name: 'Team Deathmatch', exact: true }).click();
  await expect(page.getByText('Score limit')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Practice/ }).click();
  await expect(page.getByRole('button', { name: /Practice Range/ })).toBeVisible();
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
  await expect(page.locator('.range-lesson')).toContainText('Slide');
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
  await page.getByRole('button', { name: /^Practice/ }).click();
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
  await expect(page.locator('.duel-clock')).toBeVisible();
  await expect(page.locator('.duel-goal')).toHaveText('FIRST TO 2');
  // countdown first (frozen), then live
  await page.waitForFunction(() => { const s = (window as any).__vr.session.latest; return s && s.phase === 'warmup' && s.roundT > 0; });
  await page.waitForFunction(() => (window as any).__vr.session.latest?.phase === 'live', null, { timeout: 40000 });
  await expect(page.locator('.duel-clock')).toBeHidden();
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
  await expect(page.locator('.hud-banner')).toHaveText('VICTORY');
  await expect(page.locator('.hud-banner')).toBeVisible();
  await expect(page.locator('.results-screen')).toHaveCount(0);
  await expect(page.locator('.end-res')).toHaveText('VICTORY', { timeout: 30000 });
  await expect(page.locator('.end-score b')).toHaveText(['2', '0']);
  await expect(page.locator('.cr-earned')).toBeVisible();
  const credits1 = await page.evaluate(() => (window as any).__vrShop.wallet.credits);
  expect(credits1).toBeGreaterThan(credits0);
  await expect(page.locator('.cr-earned dd')).toHaveText('+' + (credits1 - credits0));
  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(page.locator('.results-screen')).toHaveCount(0);
  await expect(page.locator('.duel-clock')).toBeVisible();
  expect(errors).toEqual([]);
});

test('match results show the full standings and identify the local player by ID', async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(() => {
    const app = (window as any).__vr;
    app.startLocal({ mode: 'tdm', mapId: 'arena', scoreLimit: 25, timeLimit: 60, bots: 9, botSkill: 0 });
    const { sim, localId } = app.session.t;
    // Put the local player last, with the same name as the other players.
    for (const player of sim.players.values()) {
      player.name = 'Runner';
      player.score = player.id === localId ? 0 : 100;
    }
    sim.timeLeft = 0.01;
    app.resumeNow();
  });
  await expect(page.locator('.end-res')).toHaveText('DRAW', { timeout: 30000 });
  const table = page.getByRole('table', { name: 'Final standings' });
  await expect(table.locator('tbody tr')).toHaveCount(10);
  await expect(table.locator('.me')).toBeInViewport();
  await expect(table.locator('.me td').last()).toHaveText('0');
  await expect(page.getByRole('button', { name: 'Play again' })).toBeInViewport();
  await page.getByRole('button', { name: 'Main menu' }).click();
  await expect(page.locator('.lobby')).toBeVisible();
  expect(errors).toEqual([]);
});

test('shop: buy a finish with confirmation and see it equipped', async ({ page }) => {
  // Keep the 3D preview stationary while testing selection, confirmation and persistence.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = await boot(page);
  await page.getByRole('button', { name: /Shop/ }).first().click();
  await page.locator('[data-id=catalog]').click();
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
  await expect(page.locator('.shop-card .art.ready').first()).toBeVisible({ timeout: 15_000 });
  const w = await page.evaluate(() => JSON.parse(localStorage.getItem('vr.shop.v1')!));
  expect(w.owned).toContain('finish:arctic');
  expect(w.credits).toBe(1200);
  expect(errors).toEqual([]);
});

test('loadout: locked weapon opens its catalog entry', async ({ page }) => {
  const errors = await boot(page);
  await page.getByRole('button', { name: /Loadout/ }).click();
  const firstLocked = page.locator('.wcard.locked').first();
  const lockedTitle = await firstLocked.locator('.wc-name').innerText();
  await firstLocked.click();
  await expect(page.locator('.wd-name')).toHaveText(lockedTitle);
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
  // emote wheel: hold B, press 3 -> robot; third-person camera, viewmodel hidden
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
  await page.getByRole('button', { name: /^Practice/ }).click();
  await page.getByRole('button', { name: /Practice Range/ }).click();
  await expect(page.locator('.hud-range')).toBeVisible();
  await expect(page.locator('.waypoint')).toBeHidden();
  expect(errors).toEqual([]);
});

test('hotbar and emote wheel keep their controls separate', async ({ page }, info) => {
  const errors = await boot(page);
  await page.getByRole('button', { name: /Play/ }).click();
  await page.getByRole('button', { name: /^Practice/ }).click();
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
    await page.getByRole('menuitem', { name: 'Levitate' }).tap();
  } else {
    await page.mouse.wheel(0, 100);
    await expect(active).toHaveText(/KESTREL/);
    await page.keyboard.press('Digit3');
    await expect(active).toHaveText(/FLUX KNIFE/);
    await page.keyboard.press('KeyB');
    await page.mouse.wheel(0, 100);
    await expect(page.locator('.ew-item.on')).toHaveAttribute('aria-label', 'Backflip');
    // Simulate a downward raw mouse delta under pointer lock, then click to confirm.
    await page.evaluate(() => document.dispatchEvent(new MouseEvent('mousemove', { movementY: 62 })));
    await expect(page.locator('.ew-item.on')).toHaveAttribute('aria-label', 'Levitate');
    await page.mouse.down();
    await page.mouse.up();
  }
  await page.waitForFunction(() => {
    const s = (window as any).__vr.session;
    return s.localEmote?.e === 4 && s.players.avatars.get(s.t.localId)?.emote?.e === 4;
  });
  await expect(page.locator('.emote-wheel')).toBeHidden();
  expect(await page.evaluate(() => {
    const s = (window as any).__vr.session;
    return [s.ws.active, s.ws.shotCounter];
  })).toEqual([2, 0]);
  expect(errors).toEqual([]);
});

test('credit guide, music setting and purchased wheel slots survive a reload', async ({page}) => {
  const errors = await boot(page);
  await page.locator('.balance').click();
  await expect(page.locator('.earn-grid')).toContainText('Personal best bonus');
  await page.getByRole('button', {name:'Open shop'}).click();
  await page.locator('[data-id=catalog]').click();
  await page.getByRole('button', {name:'Emotes', exact:true}).click();
  await page.waitForFunction(() => (window as any).__vr.preview?.dance?.views.avatars.get(1)?.emote?.e === 8);
  await page.getByRole('button', {name:/Buy · 450 CR/}).click();
  await page.getByRole('button', {name:/Confirm · 450 CR/}).click();
  await expect(page.locator('.wheel-slots .chosen')).toHaveText('1');
  await page.getByRole('button', {name:/Slot 5/}).click();
  await page.locator('.back-btn').click();
  await page.locator('.back-btn').click();
  await page.getByRole('button', {name:/Settings/}).first().click();
  await page.getByRole('button', {name:'Audio', exact:true}).click();
  await page.locator('.field').filter({ hasText:'Music' }).locator('input').fill('0.23');
  const name = await page.evaluate(() => JSON.parse(localStorage.getItem('vr.settings.v1')!).playerName);
  await page.reload();
  await page.waitForFunction(() => !!(window as any).__vrShop);
  const saved = await page.evaluate(() => {
    const shop = (window as any).__vrShop;
    return [shop.wallet.credits, shop.owns('emote','loser'), shop.equippedEmotes()[4], shop.equippedEmotes()[0],
      JSON.parse(localStorage.getItem('vr.settings.v1')!).musicVolume, JSON.parse(localStorage.getItem('vr.settings.v1')!).playerName];
  });
  expect(saved).toEqual([1050, true, 8, 4, .23, name]);
  expect(errors).toEqual([]);
});

test('Quick 1v1 matches two people and renders dances and knife skins for the opponent', async ({page, browser}, info) => {
  test.skip(info.project.name !== 'desktop', 'two simultaneous game clients');
  const url = new URL('/?server=http://127.0.0.1:18787', info.project.use.baseURL).href;
  const errors = await boot(page, url);
  const opponent = await browser.newPage({ viewport: { width: 900, height: 520 } });
  try {
    const otherErrors = await boot(opponent, url);
    await page.evaluate(() => {
      const shop = (window as any).__vrShop;
      shop.buy('emote','loser');
      shop.buy('blade','forklight');
      shop.equipBlade('forklight');
      shop.equipFinish('knife','glacier');
    });
    for (const player of [page, opponent]) {
      await player.getByRole('button', {name:/Play/}).first().click();
      await player.getByRole('button', {name:/Quick 1v1/}).click();
      await player.waitForFunction(() => !!(window as any).__vr.session?.latest);
      await player.evaluate(() => (window as any).__vr.resumeNow());
    }
    await page.waitForFunction(() => (window as any).__vr.session.latest.phase === 'live');
    const id = await page.evaluate(() => {
      const session = (window as any).__vr.session;
      session.openWheel();
      session.wheelKey(0);
      return session.t.localId;
    });
    await opponent.waitForFunction(id => {
      const s = (window as any).__vr.session;
      const avatar = s.players.avatars.get(id);
      return s.t.localId !== id && avatar?.modeled && avatar.root.visible && avatar.emote?.e === 8 &&
        avatar.run?.sign?.visible && avatar.emote.t > .2 && !(window as any).__vrShop.owns('emote','loser');
    }, id, { timeout: 10000 });
    await page.evaluate(() => (window as any).__vr.session.selectSlot(2));
    await opponent.waitForFunction(id => {
      const avatar = (window as any).__vr.session.players.avatars.get(id);
      return avatar?.gunId === 'knife' && avatar.gunFin === 'glacier' &&
        avatar.gunModel?.getObjectByName('blade')?.userData.shape === 'forklight' &&
        avatar.gunModel?.getObjectByProperty('isMesh', true)?.material.map?.isTexture;
    }, id, { timeout: 10000 });
    expect([...errors, ...otherErrors]).toEqual([]);
  } finally { await opponent.close(); }
});

test('Flux skins preview, persist and recolor an already loaded knife', async ({page}) => {
  const errors = await boot(page);
  await page.getByRole('button', {name:/Loadout/}).click();
  await page.getByRole('button', {name:'Knife', exact:true}).click();
  await expect(page.locator('.flux-swatch')).toHaveCount(11);
  for (const id of ['shard','raven','zenith','razor','forklight','crescent']) {
    await page.locator('[data-id=blade-' + id + ']').click();
    await page.waitForFunction(shape => (window as any).__vr.preview?.model?.getObjectByName('blade')?.userData.shape === shape, id);
  }
  // only Flux is free: the last knife previewed (Crescent) has to be bought before it can be equipped
  await expect(page.locator('[data-id=buy-blade]')).toContainText('Buy knife · 400 CR');
  expect(await page.evaluate(() => (window as any).__vrShop.wallet.blade)).toBe('flux');
  await page.locator('[data-id=buy-blade]').click();
  await page.locator('[data-id=buy-blade]').click();
  await expect(page.locator('[data-id=blade-crescent]')).toContainText('EQUIPPED');
  await page.locator('[data-id=nebula]').click();
  await page.waitForFunction(() => (window as any).__vr.preview?.model?.getObjectByProperty('isMesh', true)?.material.map?.isTexture);
  await page.getByRole('button', {name:/Buy · 700 CR/}).click();
  await page.getByRole('button', {name:/Confirm · 700 CR/}).click();
  await expect(page.locator('[data-id=nebula]')).toContainText('EQUIPPED');
  await page.reload();
  await page.waitForFunction(() => !!(window as any).__vrShop);
  const restored = await page.evaluate(() => {
    const shop = (window as any).__vrShop;
    shop.equipFinish('knife','prism'); // still locked
    return [shop.equippedFinish('knife'), shop.wallet.credits, shop.wallet.blade];
  });
  expect(restored).toEqual(['nebula', 400, 'crescent']);
  await page.evaluate(() => {
    const app = (window as any).__vr;
    app.startLocal({mode:'ffa', mapId:'afterglow', bots:0, botSkill:0, scoreLimit:20, timeLimit:300});
    app.resumeNow();
    app.session.selectSlot(2);
  });
  await page.waitForFunction(() => (window as any).__vr.session.vm.knifeSkin === 'nebula');
  await page.evaluate(() => (window as any).__vrShop.equipFinish('knife','glacier'));
  await page.waitForFunction(() => {
    const vm = (window as any).__vr.session.vm;
    return vm.knifeSkin === 'glacier' && vm.trail.color.b > vm.trail.color.g && vm.trail.color.g > vm.trail.color.r;
  }, null, {timeout: 10000});
  expect(errors).toEqual([]);
});

test('shop hub: daily gift, crates, exclusives and the loadout reset', async ({ page }) => {
  const errors = await boot(page);
  await page.getByRole('button', { name: /Shop/ }).first().click();
  // gift
  await expect(page.locator('.st-gift')).toContainText('+100 CR');
  await page.locator('[data-id=claim]').click();
  await expect(page.locator('[data-id=claim]')).toBeDisabled();
  await expect(page.locator('.chip .cr')).toHaveText('1,600');
  // today's offers are discounted and none of them is a crate exclusive
  await expect(page.locator('.st-offer')).toHaveCount(4);
  expect(await page.locator('.st-ribbon').allInnerTexts()).toEqual(expect.arrayContaining([expect.stringMatching(/^-\d+%$/)]));
  // crates show their odds and open with a reveal
  await page.locator('[data-id=crate-supply]').click();
  await expect(page.locator('.crate-odds')).toContainText('LEGENDARY');
  await page.locator('[data-id=open-crate]').click();
  await expect(page.locator('.crate-reveal')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.prize-art .art.ready img')).toBeVisible();
  const won = await page.evaluate(() => { const w = (window as any).__vrShop.wallet; return [w.credits, w.opened, w.owned.length]; });
  expect(won[1]).toBe(1);
  expect(won[0]).toBeGreaterThanOrEqual(1600 - 450);
  await page.locator('[data-id=crate-done]').click();
  await expect(page.locator('.crate-overlay')).toHaveCount(0);
  // exclusives cannot be bought, only won
  await page.locator('[data-id=catalog]').click();
  await page.getByRole('button', { name: 'Characters', exact: true }).click();
  await page.locator('[data-id=regent]').click();
  await expect(page.locator('.wd-note')).toContainText('CRATE EXCLUSIVE');
  await expect(page.locator('[data-id=buy]')).toHaveCount(0);
  await expect(page.locator('[data-id=goto-crate]')).toBeVisible();
  const refused = await page.evaluate(() => { const s = (window as any).__vrShop; s.wallet.credits = 99999; return [s.buy('skin', 'regent'), s.owns('skin', 'regent')]; });
  expect(refused).toEqual([false, false]);
  expect(errors).toEqual([]);
});

async function purchasePair(page:Page, primary:string, sidearm:string) {
  await page.getByRole('button', {name:/Loadout/}).click();
  await expect(page.locator('.wcard:not(.locked)')).toHaveCount(1);
  for(const id of [primary,sidearm]) {
    if(id===sidearm) await page.getByRole('button',{name:'Sidearm',exact:true}).click();
    await expect(page.locator('.wcard:not(.locked)')).toHaveCount(1);
    await page.locator('[data-id='+id+'].locked').click();
    await page.locator('[data-id=buy]').click();
    await page.locator('[data-id=buy]').click();
    await page.locator('[data-id=equip]').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-id='+id+']')).toContainText('EQUIPPED');
  }
  expect(await page.evaluate(()=>(window as any).__vrShop.wallet.credits)).toBe(0);
  await page.keyboard.press('Escape');
}

test('profile name and new weapons persist, unowned saved guns reset', async ({page}) => {
  const errors = await boot(page);
  await page.locator('.identity').click();
  await page.getByLabel('Player name').fill('Nova 42!');
  await page.getByRole('button',{name:'Save name'}).click();
  await expect(page.getByLabel('Player name')).toHaveValue('Nova 42');
  await page.evaluate(() => {
    const key='vr.settings.v1';
    const settings=JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key,JSON.stringify({...settings,loadout:['helix','quasar']}));
    localStorage.setItem('vr.shop.v1',JSON.stringify({credits:1550,owned:[]}));
  });
  await page.reload();
  await expect(page.locator('.identity')).toContainText('Nova 42');
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('vr.settings.v1')!).loadout)).toEqual(['kestrel','p9']);
  await purchasePair(page, 'stratus', 'relay');
  await page.reload();
  await page.waitForFunction(()=>!!(window as any).__vr);
  await page.evaluate(() => {
    const app = (window as any).__vr;
    app.startLocal({mode:'ffa', mapId:'orbit', bots:0, botSkill:0, scoreLimit:20, timeLimit:300});
    app.resumeNow();
  });
  for (const id of ['stratus','relay']) {
    await page.waitForFunction(id => {
      const {vm,ws} = (window as any).__vr.session;
      return !ws.switchT && vm.current===id && !!vm.rigs.get(id);
    }, id);
    if (id==='stratus') await page.evaluate(()=>(window as any).__vr.session.selectSlot(1));
  }
  expect(errors).toEqual([]);
});

test('energy loadout supports inspection and switching on Event Horizon', async ({page}, info) => {
  const errors = await boot(page);
  await purchasePair(page, 'helix', 'quasar');
  await page.evaluate(() => {
    const app = (window as any).__vr;
    app.startLocal({mode:'ffa', mapId:'orbit', bots:0, botSkill:0, scoreLimit:20, timeLimit:300});
    app.resumeNow();
  });
  for (const id of ['helix', 'quasar']) {
    await page.waitForFunction(id => {
      const {vm,ws} = (window as any).__vr.session;
      return !ws.switchT && vm.current === id && !!vm.rigs.get(id)?.parts.reactor;
    }, id);
    if (info.project.name === 'mobile') await page.getByRole('button', {name:'Inspect', exact:true}).click();
    else await page.keyboard.press('KeyT');
    await page.waitForFunction(() => (window as any).__vr.session.vm.inspectT > .55, null, {timeout: 10000});
    if (id === 'helix') {
      await page.evaluate(() => (window as any).__vr.session.selectSlot(1));
      await page.waitForFunction(() => !(window as any).__vr.session.vm.inspecting);
    }
  }
  expect(errors).toEqual([]);
});

test('Battle Royale hosts share a room code and launch both clients together', async ({page, browser}, info) => {
  test.skip(info.project.name !== 'desktop', 'requires two WebGL clients');
  test.setTimeout(150000);
  const url = new URL('/?server=http://127.0.0.1:18787', info.project.use.baseURL).href;
  const guest = await browser.newPage({viewport:{width:920,height:560}});
  try {
    const errors = await boot(page,url), guestErrors = await boot(guest,url);
    for(const client of [page,guest]) {
      await client.getByRole('button',{name:/Play/}).first().click();
      await client.getByRole('button',{name:/Battle Royale/}).click();
    }
    await page.getByRole('button',{name:/Timberfall/}).click();
    await page.getByRole('button',{name:'Off',exact:true}).click();
    await page.getByRole('button',{name:'Create private room'}).click();
    await expect(page.locator('.br-code')).toBeVisible({timeout:30000});
    const code = await page.locator('.br-code').innerText();
    expect(code).toMatch(/^[A-Z0-9]{5}$/);
    await expect(page.getByRole('button',{name:'Waiting for players'})).toBeDisabled({timeout:15000});
    await guest.getByPlaceholder('ROOM CODE').fill(code.toLowerCase());
    await guest.getByRole('button',{name:'Join',exact:true}).click();
    await expect(guest.locator('.br-code')).toHaveText(code,{timeout:30000});
    await expect(guest.locator('.br-member')).toHaveCount(2,{timeout:15000});
    await expect(guest.getByRole('button',{name:'Start match'})).toHaveCount(0);
    await guest.getByRole('button',{name:'Ready up'}).click();
    await expect(page.locator('.br-member .checked',{hasText:'READY'})).toHaveCount(1);
    await page.getByRole('button',{name:'Start match'}).click();
    for(const client of [page,guest]) {
      await client.waitForFunction(() => (window as any).__vr.session.latest?.phase === 'live',null,{timeout:35000});
      await client.evaluate(() => (window as any).__vr.resumeNow());
      await expect(client.locator('.br-status')).toContainText('2 ALIVE',{timeout:15000});
      await expect(client.locator('.br-radar canvas')).toBeVisible();
      expect(await client.evaluate(() => {
        const s=(window as any).__vr.session;
        return [s.t.map.id,s.ws.active,...s.ws.slots];
      })).toEqual(['timberfall',2,'knife','knife','knife']);
    }
    await guest.close();
    await expect(page.locator('.end-res')).toContainText('LAST RUNNER STANDING',{timeout:15000});
    expect([...errors,...guestErrors]).toEqual([]);
  } finally { if (!guest.isClosed()) await guest.close(); }
});

test('Battle Royale solo starts on Caldera and eliminated players can spectate', async ({page}) => {
  const errors = await boot(page);
  await page.getByRole('button',{name:/Play/}).first().click();
  await page.getByRole('button',{name:/Battle Royale/}).click();
  await page.getByRole('button',{name:/Play solo/}).click();
  await page.evaluate(() => {
    const app = (window as any).__vr;
    app.resumeNow();
    const sim = app.session.t.sim;
    if (sim.map.id !== 'caldera' || sim.players.size !== 12) throw new Error('Bad royale setup');
    sim.bots.clear();
    sim.roundT = .1;
  });
  await expect(page.locator('.br-status')).toContainText('12 ALIVE',{timeout:30000});
  await page.evaluate(() => {
    const s = (window as any).__vr.session;
    const sim = s.t.sim;
    sim.timeLeft = 36;
    sim.players.get(s.t.localId).hp = .01;
  });
  await expect(page.locator('.br-watch')).toContainText('SPECTATING',{timeout:15000});
  await expect(page.locator('.br-status')).toContainText('11 ALIVE');
  await expect(page.locator('.death')).toBeHidden();
  expect(errors).toEqual([]);
});

test('Battle Royale opens a chest and heals on Sunscar Expanse', async ({page},info) => {
  const errors = await boot(page);
  await page.getByRole('button',{name:/Play/}).first().click();
  await page.getByRole('button',{name:/Battle Royale/}).click();
  await page.getByRole('button',{name:/Sunscar Expanse/}).click();
  await page.getByRole('button',{name:/Play solo/}).click();
  await page.evaluate(() => {
    const app = (window as any).__vr;
    app.resumeNow();
    const s=app.session, sim=s.t.sim;
    if (sim.map.id!=='sunscar') throw new Error('Bad map selection');
    sim.bots.clear();
    sim.roundT=.1;
    const me=sim.players.get(s.t.localId);
    Object.assign(me.mv.pos,sim.map.royale.chests[0]);
    me.hp=70;
  });
  await expect(page.locator('.br-action')).toContainText('OPEN CHEST',{timeout:15000});
  await expect(page.locator('.empty-slot')).toHaveCount(2);
  if (info.project.name==='mobile') await page.getByRole('button',{name:'open',exact:true}).tap();
  else await page.keyboard.press('f');
  const inventory=page.getByRole('dialog',{name:'Inventory'});
  await expect(inventory).toBeVisible({timeout:15000});
  await expect(inventory).toHaveClass(/from-chest/);
  await expect(inventory.locator('.inv-gains')).toContainText('+50 shield · +1 medkit');
  await expect(page.locator('.empty-slot')).toHaveCount(2);
  await inventory.getByRole('button',{name:/^Take /}).first().click();
  await expect(page.locator('.empty-slot')).toHaveCount(1,{timeout:15000});
  await inventory.getByRole('button',{name:'Done'}).click();
  await page.waitForFunction(()=>!(window as any).__vr.session.inventoryOpen);
  await expect(page.locator('.br-kits')).toContainText('1 / 3');
  await expect(page.locator('.shield-meter')).toContainText('SHIELD 50');
  await expect(page.locator('.weapon-tier')).toContainText(/Common|Uncommon|Rare|Epic|Legendary/);
  if (info.project.name==='mobile') await page.getByText('HEAL',{exact:true}).tap();
  else await page.keyboard.press('h');
  await page.waitForFunction(() => (window as any).__vr.session.hp===130,null,{timeout:15000});
  await expect(page.locator('.br-kits')).toContainText('0 / 3');
  await page.evaluate(()=>{
    const s=(window as any).__vr.session, sim=s.t.sim;
    const me=sim.players.get(s.t.localId);
    const bot=[...sim.players.values()].find((p:any)=>p.isBot) as any;
    bot.kits=2;
    bot.ws.slots[0]='kestrel';
    bot.tiers[0]=4;
    Object.assign(bot.mv.pos,me.mv.pos);
    sim.kill(bot,me,'knife',false);
  });
  await expect(page.locator('.br-action')).toContainText('VIEW LOOT');
  if (info.project.name==='mobile') await page.getByRole('button',{name:'open',exact:true}).tap();
  else await page.keyboard.press('f');
  await expect(page.locator('.br-kits')).toContainText('2 / 3');
  await inventory.locator('.inv-list').last().getByRole('button',{name:/KESTREL/}).click();
  await expect(page.locator('.hot-slot.ranked').first()).toContainText('Legendary');
  await inventory.getByRole('button',{name:'Done'}).click();
  if (info.project.name==='mobile') await page.getByRole('button',{name:'Inventory',exact:true}).tap();
  else await page.keyboard.press('i');
  await expect(inventory).toBeVisible();
  expect(await page.evaluate(()=>(window as any).__vrShop.wallet.owned)).toEqual([]);
  expect(errors).toEqual([]);
});

test('practice guide, shoulder camera and knife inspection', async ({page}, info) => {
  test.skip(info.project.name !== 'desktop');
  const errors = await boot(page);
  await page.evaluate(() => {
    const app = (window as any).__vr;
    app.startLocal({mode:'range', mapId:'range', scoreLimit:0, timeLimit:0, bots:0, botSkill:1, infiniteAmmo:true});
    app.resumeNow();
  });
  const guide = page.locator('.range-lesson');
  await expect(guide).toContainText('Target practice');
  await page.keyboard.press('f');
  await expect(guide).toBeHidden();
  await page.waitForFunction(() => (window as any).__vr.session.mv.prevButtons === 0);
  await page.keyboard.press('f');
  await expect(guide).toBeVisible();
  await page.keyboard.press('v');
  await page.waitForFunction(() => (window as any).__vr.session.showingRunner);
  await page.waitForFunction(() => {
    const s = (window as any).__vr.session;
    return s.players.avatars.get(s.t.localId)?.root.visible;
  });
  await page.screenshot({path: info.outputPath('shoulder.jpg')});
  await page.keyboard.press('3');
  await page.waitForFunction(() => {
    const s = (window as any).__vr.session;
    return s.vm.current === 'knife' && s.ws.switchT <= 0;
  });
  await page.keyboard.press('t');
  await page.waitForFunction(() => {
    const s = (window as any).__vr.session;
    return s.vm.inspectT > .5 && s.r.drawViewmodel && !s.showingRunner;
  });
  await page.screenshot({path: info.outputPath('spin.jpg')});
  await page.waitForFunction(() => (window as any).__vr.session.showingRunner);
  expect(errors).toEqual([]);
});

test('optional account saves progress and restores the local guest on sign-out and deletion', async ({ page }, info) => {
  const calls: string[] = [];
  page.on('request', req => { if (req.url().includes('/account/')) calls.push(req.url()); });
  // An invite may select a game server, but account requests must use the configured one.
  await boot(page, '/?server=http://127.0.0.1:14173');
  await page.locator('.identity').click();
  const panel = page.locator('.acct');
  const button = (name: string) => panel.getByRole('button', { name, exact: true });
  const player = page.getByLabel('Player name');
  const guest = await player.inputValue();
  const username = 'test_' + info.project.name + info.retry;
  const password = 'only-for-tests';
  const submit = async (label: string) => {
    await button(label).click();
    await panel.getByLabel('Username', { exact: true }).fill(username);
    await panel.getByLabel('Password', { exact: true }).fill(password);
    await button(label).click();
  };
  expect(calls).toEqual([]);
  await submit('Create account');
  await expect(panel).toContainText('Signed in as ' + username);
  const saved = page.waitForResponse(r => r.url().endsWith('/account/data') &&
    r.request().method() === 'PUT' && r.request().postDataJSON().save.name === 'Sky Runner');
  await page.evaluate(() => (window as any).__vrShop.award(250));
  await player.fill('Sky Runner');
  await page.getByRole('button', { name: 'Save name' }).click();
  expect((await saved).ok()).toBe(true);
  await page.reload();
  await expect(page.locator('.acct-mark')).toBeVisible();
  await page.locator('.identity').click();
  await button('Sign out').click();
  await expect(player).toHaveValue(guest);
  await expect(page.locator('.chip .cr')).toHaveText('1,500');
  await submit('Create account');
  await expect(panel.getByRole('status')).toContainText('username is taken');
  await button('Cancel').click();
  await submit('Sign in');
  await expect(player).toHaveValue('Sky Runner');
  await expect(page.locator('.chip .cr')).toHaveText('1,750');
  await button('Delete account').click();
  await panel.getByLabel('Password', { exact: true }).fill(password);
  await button('Delete for good').click();
  await expect(button('Create account')).toBeVisible();
  await expect(player).toHaveValue(guest);
  await expect(page.locator('.chip .cr')).toHaveText('1,500');
  expect(calls.every(url => url.startsWith('http://127.0.0.1:18787/account/'))).toBe(true);
});

test('guests keep playing if the server has accounts disabled', async ({ page }) => {
  await page.route('**/account/status', route => route.fulfill({ json: { enabled: false } }));
  const errors = await boot(page);
  await page.locator('.identity').click();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.locator('.acct')).toContainText('Accounts aren’t available here');
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: /Play/ }).click();
  await expect(page.getByRole('button', { name: /Vs Bots/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('shop wheel and drag stop between categories, including after coming back', async ({page},info) => {
  test.skip(info.project.name !== 'desktop', 'physical mouse');
  const errors = await boot(page);
  await page.getByRole('button', { name: 'Shop', exact: true }).click();
  const shelf = page.locator('.store-rail');
  const bounds = (await shelf.boundingBox())!;
  const offset = () => shelf.evaluate(el => el.scrollLeft);
  expect(await shelf.evaluate(el => getComputedStyle(el).scrollSnapType)).toBe('none');
  await expect(page.locator('[data-tab=gift]')).toHaveClass(/on/);
  const x = bounds.x + 380, y = bounds.y + bounds.height*.5;
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, 164);
  await expect.poll(offset).toBe(164);
  await page.mouse.wheel(0, 81);
  await expect.poll(offset).toBe(245);
  await page.mouse.down();
  await page.mouse.move(x-180, y, {steps: 7});
  await page.mouse.up();
  await expect.poll(offset).toBe(425);
  await page.waitForTimeout(500);
  expect(await offset()).toBe(425);
  await page.locator('[data-tab=catalog]').click();
  await expect(page.locator('[data-tab=catalog]')).toHaveClass(/on/);
  await expect.poll(() => shelf.evaluate(el => el.scrollWidth-el.clientWidth-el.scrollLeft)).toBeLessThan(2);
  const atCatalog = await offset();
  await page.locator('[data-id=catalog]').click();
  await page.getByRole('button',{name:'Back',exact:true}).click();
  await expect.poll(offset).toBe(atCatalog);
  expect(errors).toEqual([]);
});

test('native touch scroll stays between shop categories and catalog cards', async ({page},info) => {
  test.skip(info.project.name !== 'mobile', 'touchscreen only');
  const errors = await boot(page);
  const touch = await page.context().newCDPSession(page);
  const swipe = async (selector: string) => {
    const rail = page.locator(selector);
    const r = (await rail.boundingBox())!;
    const x = r.x + r.width*.68, y = r.y + r.height*.45;
    const read = () => rail.evaluate(el => el.scrollLeft);
    expect(await rail.evaluate(el => getComputedStyle(el).scrollSnapType)).toBe('none');
    const before = await read();
    await touch.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x,y}]});
    for (let i=1; i<=12; i++) {
      await touch.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x:x-i*12,y}]});
    }
    // Let go with zero velocity so that only snap or edge scrolling could move it further.
    await page.waitForTimeout(200);
    const atRelease = await read();
    expect(atRelease - before).toBeGreaterThan(70);
    expect(atRelease - before).toBeLessThan(160);
    await touch.send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
    await page.waitForTimeout(550);
    expect(await read()).toBe(atRelease);
  };
  await page.getByRole('button',{name:'Shop',exact:true}).tap();
  await page.locator('.store-rail .crate-pic.ready').first().waitFor();
  await swipe('.store-rail');
  await page.locator('[data-tab=catalog]').tap();
  await page.locator('[data-id=catalog]').tap();
  await expect(page.locator('.shop .wlist')).toBeVisible();
  await swipe('.shop .wlist');
  expect(errors).toEqual([]);
});

test('crate latch and reel can be skipped without changing the saved reward', async ({page}) => {
  const errors = await boot(page);
  await page.getByRole('button',{name:'Shop',exact:true}).click();
  await page.locator('[data-id=crate-supply]').click();
  await page.locator('[data-id=open-crate]').click();
  await expect(page.locator('[data-id=crate-skip]')).toBeVisible();
  const wallet = () => page.evaluate(() => {
    const {credits, opened, owned} = (window as any).__vrShop.wallet;
    return { credits, opened, owned };
  });
  const won = await wallet();
  expect(won.opened).toBe(1);
  expect(won.credits).toBe(1050);
  await page.keyboard.press('Escape');
  const reward = page.locator('.crate-reveal');
  await expect(reward).toBeVisible();
  await expect(reward.locator('.art.ready img')).toBeVisible();
  const key = await reward.getAttribute('data-item');
  expect(won.owned).toContain(key);
  await page.locator('[data-id=open-again]').click();
  await page.locator('.crate-roll').waitFor();
  await page.locator('[data-id=crate-skip]').click();
  await expect(reward).toBeVisible();
  expect((await wallet()).opened).toBe(2);
  await page.locator('[data-id=view-item]').click();
  await expect(page.locator('.crate-overlay')).toHaveCount(0);
  await page.reload();
  expect((await wallet()).opened).toBe(2);
  expect((await wallet()).owned).toContain(key);
  expect(errors).toEqual([]);
});

test('reduced motion goes directly to the new crate item', async ({page}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = await boot(page);
  await page.getByRole('button',{name:'Shop',exact:true}).click();
  await page.locator('[data-id=crate-prime]').click();
  await page.locator('[data-id=open-crate]').click();
  await expect(page.locator('.crate-overlay.still .crate-reveal')).toBeVisible();
  await expect(page.locator('.crate-opening, .crate-roll, .crate-shards, [data-id=open-again]')).toHaveCount(0);
  await expect(page.locator('.prize-balance')).toContainText('400 CR');
  expect(errors).toEqual([]);
});

test('choosing a course with a controller leaves the clock waiting until a fresh input', async ({page},info) => {
  test.skip(info.project.name !== 'desktop', 'standard gamepad');
  const errors = await boot(page);
  await page.getByRole('button',{name:'Play',exact:true}).click();
  await page.getByRole('button',{name:/^Time Trials/}).click();
  await page.locator('[data-course=slipstream]').focus();
  const confirm = (down: boolean) => page.evaluate(held => {
    const pad = {
      index:0, axes:[0,0,0,0], mapping:'standard', connected:true,
      buttons: Array.from({length:18}, (_, i) => ({pressed: held && i === 0, value: Number(held && i === 0)})),
    };
    Object.defineProperty(navigator,'getGamepads',{configurable:true, value:()=>[pad]});
  }, down);
  await confirm(true);
  await page.waitForFunction(() => (window as any).__vr.session?.latestTick > 15);
  expect(await page.evaluate(() => (window as any).__vr.session.trialStart)).toBe(-1);
  await expect(page.locator('.trial-sub')).toHaveText('Move to start');
  await confirm(false);
  const tick = await page.evaluate(() => (window as any).__vr.session.latestTick);
  await page.waitForFunction(before => (window as any).__vr.session.latestTick > before+2, tick);
  await confirm(true);
  await page.waitForFunction(() => (window as any).__vr.session.trialStart >= 0);
  expect(errors).toEqual([]);
});

test('speed course gates, recovery, ghost, medals and instant retry', async ({page},info) => {
  const errors = await boot(page);
  const mobile = info.project.name === 'mobile';
  await page.getByRole('button', {name:'Play',exact:true}).click();
  await page.getByRole('button', {name:/^Time Trials/}).click();
  await expect(page.locator('.tr-courses button')).toHaveCount(6);
  await expect(page.locator('.tr-classic button')).toHaveCount(7);
  await page.locator('[data-course=slipstream]').click();
  const ready = () => page.waitForFunction(() => {
    const s = (window as any).__vr.session;
    return s?.alive && !s.paused && s.mv.grounded && s.trialStart < 0;
  });
  await ready();
  if (mobile) {
    await expect(page.getByRole('button',{name:'gate', exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'fire', exact:true}).first()).toBeHidden();
  }
  // Step the local transport synchronously to keep takeoff inputs independent of the test GPU.
  const sprint = (stopAt: number) => page.evaluate(stop => {
    const a = (window as any).__vr, s = a.session, input = a.input;
    const move = input.move, buttons = input.buttons;
    let keys = 0;
    input.move = () => [0,1];
    input.buttons = () => keys;
    const jumped = new Set<number>();
    try {
      for (let i=0; i<1500 && s.trialSplits.length < stop; i++) {
        const z = s.mv.pos.z;
        keys = 4;
        for (const mark of [48.8,15.5,-35.2,-53.2]) {
          if (z < mark && z > mark-3 && !jumped.has(mark)) { keys |= 1; jumped.add(mark); }
        }
        if (z < 33.4 && z > 27.8) keys |= 2;
        s.tick();
      }
    } finally { input.move = move; input.buttons = buttons; }
  }, stopAt);
  await sprint(1);
  await expect(page.locator('.tr-boost')).toContainText('+5%');
  const splits = page.getByRole('button', {name:'Splits', exact:true});
  if (mobile) await splits.dispatchEvent('pointerdown');
  else await page.keyboard.down('Tab');
  await expect(page.locator('.tr-board')).toBeVisible();
  await expect(page.locator('.tr-board .tr-row').nth(1)).toContainText(/Gate 1.*0:0/);
  if (mobile) await splits.dispatchEvent('pointerup');
  else await page.keyboard.up('Tab');
  await expect(page.locator('.tr-board')).toBeHidden();
  if (mobile) await page.getByRole('button',{name:'gate',exact:true}).tap();
  else await page.keyboard.press('h');
  await page.waitForFunction(() => (window as any).__vr.session.trialRun.recoveries === 1);
  await expect(page.locator('.tr-total')).toContainText('1 / 7');
  await expect(page.locator('.tr-charge i.on')).toHaveCount(0);
  if (mobile) await page.getByRole('button',{name:'reset',exact:true}).tap();
  else await page.keyboard.press('f');
  await ready();
  await sprint(7);
  await expect(page.locator('.tr-rank')).toHaveText('GOLD');
  await expect(page.locator('.tr-row.final')).toContainText('0:12.950');
  await expect(page.locator('.tr-finish-head')).toContainText('+90 CR');
  const ghost = () => page.evaluate(() => localStorage.getItem('vr.ghost.slipstream'));
  const best = await ghost();
  expect(JSON.parse(best!)).toHaveLength(Math.round(12.95 * 20) * 3);
  if (mobile) await page.getByRole('button',{name:/^Run again/}).tap();
  else await page.keyboard.press('f');
  await ready();
  await expect(page.locator('.tr-end')).toHaveCount(0);
  await expect(page.locator('.tr-total')).toContainText('PB 0:12.950');
  await sprint(1);
  await page.evaluate(() => {
    const s=(window as any).__vr.session;
    for (let i=0; i<145; i++) s.tick();
  });
  await sprint(7);
  await expect(page.locator('.tr-rank')).toHaveText('SILVER');
  await expect(page.locator('.tr-row.final .behind')).toBeVisible();
  expect(await ghost()).toBe(best);
  expect(await page.evaluate(() => (window as any).__vrShop.wallet.credits)).toBe(1620);
  await page.getByRole('button',{name:/^Next course/}).click();
  await ready();
  expect(await page.evaluate(() => (window as any).__vr.session.t.map.id)).toBe('switchback');
  if (mobile) await page.getByRole('button',{name:'Pause'}).tap(); else await page.keyboard.press('p');
  await page.getByRole('button',{name:'Courses',exact:true}).click();
  await expect(page.locator('[data-course=slipstream]')).toContainText('0:12.950');
  expect(errors).toEqual([]);
});

test('online time trials match public groups and run a private 1v1 through a rematch', async ({page, browser}, info) => {
  test.skip(info.project.name !== 'desktop', 'requires two WebGL clients');
  test.setTimeout(180000);
  const url = new URL('/?server=http://127.0.0.1:18787', info.project.use.baseURL).href;
  const guest = await browser.newPage({viewport:{width:844,height:390}, isMobile:true, hasTouch:true});
  const clients = [page, guest];
  try {
    const errors = await boot(page,url), guestErrors = await boot(guest,url);
    for (const client of clients) {
      await client.getByRole('button',{name:'Play',exact:true}).click();
      await client.getByRole('button',{name:/^Time Trials/}).click();
      await client.getByRole('button',{name:'Multiplayer',exact:true}).click();
      await client.locator('[data-course=deadlock]').click();
      await expect(client.locator('.race-room')).toBeVisible({timeout:30000});
      await expect(client.locator('.race-room h2')).toHaveText('Deadlock');
    }
    await expect(page.locator('.br-member')).toHaveCount(2);
    await expect(guest.locator('.br-code')).toHaveText(await page.locator('.br-code').innerText());
    for (const client of clients) await client.locator('.race-exit').click();

    await page.getByRole('button',{name:'1v1',exact:true}).click();
    await page.getByRole('button',{name:'Private room',exact:true}).click();
    await page.locator('[data-course=slipstream]').click();
    await expect(page.locator('.br-code')).toBeVisible({timeout:30000});
    const code = await page.locator('.br-code').innerText();
    await guest.getByPlaceholder('ROOM CODE').fill(code);
    await guest.getByRole('button',{name:'Join',exact:true}).click();
    await expect(guest.locator('.br-member')).toHaveCount(2,{timeout:30000});
    await guest.locator('.race-ready').click();
    await expect(page.locator('.br-member .checked')).toHaveCount(1);
    await page.locator('.race-ready').click();
    await expect(guest.locator('.tr-countdown')).toHaveText(/^[123]$/);
    for (const client of clients) {
      await client.waitForFunction(() => (window as any).__vr.session.latest?.phase === 'live');
      await client.evaluate(() => (window as any).__vr.resumeNow());
      await expect(client.locator('.tr-places div')).toHaveCount(2);
    }
    await expect(guest.getByRole('button',{name:'gate',exact:true})).toBeVisible();
    await expect(guest.getByRole('button',{name:'reset',exact:true})).toBeHidden();
    const speed = await guest.locator('.hud-vitals').boundingBox();
    const standings = await guest.locator('.tr-places').boundingBox();
    expect(standings!.y).toBeGreaterThan(speed!.y + speed!.height);
    const starts = await Promise.all(clients.map(client => client.evaluate(() => (window as any).__vr.session.trialStart)));
    expect(starts[0]).toBeGreaterThan(0);
    expect(starts[1]).toBe(starts[0]);

    // Steer on the predicted course while the server validates every input and split.
    for (const client of clients) await client.evaluate(() => {
      const { input, session } = (window as any).__vr;
      const jumps = [48.8,15.5,-35.2,-53.2];
      input.move = () => [0,1];
      input.buttons = () => {
        const z = session.mv.pos.z;
        if (z < jumps[0]) { jumps.shift(); return 5; }
        return z < 33.4 && z > 27.8 ? 6 : 4;
      };
    });
    for (const client of clients) {
      await expect(client.locator('.race-ready')).toHaveText('Race again',{timeout:65000});
      await expect(client.locator('.race-final')).toContainText('+30 CR');
      await expect(client.locator('.br-member')).toHaveCount(2);
      expect(await client.evaluate(() => (window as any).__vr.session.trialResult.record)).toBe(false);
      await client.locator('.race-ready').click();
    }
    for (const client of clients) {
      await client.waitForFunction(start => (window as any).__vr.session.trialStart > start, starts[0]);
      expect(await client.evaluate(() => (window as any).__vr.session.trialSplits.length)).toBe(0);
    }
    expect([...errors,...guestErrors]).toEqual([]);
  } finally { await guest.close(); }
});
