/**
 * Visual QA harness: drives the game in headless Chrome and saves screenshots.
 * Usage: node tools/shots.mjs <scenario> [outDir]   (dev server must run on :5173)
 * Scenarios: weapons | ads | maps | menus | mobile | anim
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
const scenario = process.argv[2] ?? 'weapons';
const out = process.argv[3] ?? 'shots';
fs.mkdirSync(out, { recursive: true });
const mobile = scenario === 'mobile' || scenario === 'tablet';
const tablet = scenario === 'tablet';
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--use-angle=gl'] });
const ctx = await b.newContext(tablet ? { viewport: { width: 1180, height: 820 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : mobile ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { viewport: { width: 1280, height: 720 } });
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', (e) => errors.push(String(e)));
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
if (!mobile) await p.addInitScript(() => localStorage.setItem('vr.settings.v1', JSON.stringify({ quality: 'high', dynamicResolution: false, tutorialSeen: true, version: 2 })));
await p.goto('http://localhost:5173/');
await p.waitForFunction(() => !!window.__vr, null, { timeout: 60000 });
await p.waitForTimeout(1500);
const shot = async (name) => { await p.screenshot({ path: `${out}/${scenario}_${name}.png` }); console.log('saved', name); };
const start = async (cfg) => {
  await p.evaluate((c) => { const a = window.__vr; if (a.session) a.leave(); a.startLocal(c); }, cfg);
  await p.waitForTimeout(1500);
  await p.evaluate(() => window.__vr.resumeNow?.());
  await p.waitForTimeout(400);
};
const setWeapon = (slot0, slot1, active) => p.evaluate(([a, b2, act]) => {
  const s = window.__vr.session; const sp = s.t.sim.players.get(s.t.localId);
  for (const ws of [s.ws, sp.ws]) { ws.slots[0] = a; ws.slots[1] = b2; ws.active = act; ws.switchT = 0; ws.reload = 0; ws.mags[0] = 30; ws.mags[1] = 10; }
}, [slot0, slot1, active]);
const ads = (on) => p.evaluate((v) => { window.__vr.session.input.mouseButtons = v ? 4 : 0; }, on);
const look = (yaw, pitch) => p.evaluate(([y, pt]) => { const s = window.__vr.session; s.viewYaw = y; s.viewPitch = pt; }, [yaw, pitch]);

if (scenario === 'weapons' || scenario === 'ads') {
  await start({ mode: 'range', mapId: 'range', scoreLimit: 0, timeLimit: 0, bots: 0, botSkill: 1, infiniteAmmo: true });
  await look(0, -0.01);
  const only = process.argv[4]?.split(',');
  const pairs = [['kestrel', 0], ['halberd', 0], ['wisp', 0], ['breaker', 0], ['longbow', 0], ['vandal', 0], ['talon', 0], ['p9', 1], ['rook', 1], ['hornet', 1]];
  for (const [w, act] of pairs) {
    if (only && !only.includes(w)) continue;
    if (act === 0) await setWeapon(w, 'p9', 0); else await setWeapon('kestrel', w, 1);
    await p.waitForTimeout(1200);
    if (scenario === 'weapons') await shot(w);
    else { await ads(true); await p.waitForTimeout(700); await shot(w + '_ads'); await ads(false); await p.waitForTimeout(400); }
  }
}
if (scenario === 'finishes') {
  const fins = (process.argv[4] ?? 'factory,woodland,tiger,carbon,circuit,gold').split(',');
  const weapon = process.argv[5] ?? 'kestrel';
  for (const f of fins) {
    await p.evaluate(([w, fid]) => { const s = window.__vrShop; s.wallet.owned.push('finish:' + fid); s.equipFinish(w, fid); }, [weapon, f]);
    await start({ mode: 'range', mapId: 'range', scoreLimit: 0, timeLimit: 0, bots: 0, botSkill: 1, infiniteAmmo: true });
    await look(0, -0.01);
    const prim = ['p9', 'rook', 'hornet'].includes(weapon) ? 'kestrel' : weapon;
    await setWeapon(prim, prim === weapon ? 'p9' : weapon, prim === weapon ? 0 : 1);
    await p.waitForTimeout(2500);
    await shot(`${weapon}_${f}`);
  }
}
if (scenario === 'players') {
  if (process.argv[5]) await p.evaluate((y) => { globalThis.__yaws = y.split(',').map(Number); }, process.argv[5]);
  // a frozen bot posed in front of the camera, in several skins
  await start({ mode: 'ffa', mapId: 'crucible', scoreLimit: 50, timeLimit: 600, bots: 1, botSkill: 0 });
  const skins = (process.argv[4] ?? 'runner,vanguard,warden,cinder,regent').split(',');
  for (const [i, sk] of skins.entries()) {
    await p.evaluate(([skin, i]) => {
      const s = window.__vr.session; const sim = s.t.sim; const me = sim.players.get(s.t.localId);
      const bot = [...sim.players.values()].find((q) => q.isBot);
      sim.bots.clear();
      me.protectT = 99; bot.protectT = 99;
      me.mv.pos.x = -20; me.mv.pos.z = 0; me.mv.pos.y = 0; me.mv.vel.x = me.mv.vel.y = me.mv.vel.z = 0;
      bot.mv.pos.x = -16.5; bot.mv.pos.z = 0; bot.mv.pos.y = 0; bot.mv.yaw = (globalThis.__yaws ?? [Math.PI / 2 + 0.5, Math.PI / 2 - 0.9, -Math.PI / 2 + 0.6, Math.PI / 2, Math.PI / 2 + 2.4])[i % 5];
      bot.mv.pitch = 0; bot.mv.vel.x = bot.mv.vel.z = 0;
      bot.loadout = ['vandal', 'hornet']; bot.ws.slots[0] = ['kestrel', 'vandal', 'talon', 'wisp', 'longbow'][i % 5]; bot.ws.active = 0;
      sim.setCosmetics(bot.id, { skin, fin: { [bot.ws.slots[0]]: ['factory', 'woodland', 'tiger', 'ember', 'gold'][i % 5] } });
      bot.loadout = [bot.ws.slots[0], 'p9'];
      s.viewYaw = -Math.PI / 2; s.viewPitch = 0.05;
    }, [sk, i]);
    await p.waitForTimeout(1800);
    await shot('player_' + sk);
  }
}
if (scenario === 'spots') {
  // node tools/shots.mjs spots <out> <map> "x,y,z,yawDeg,pitchDeg;..."
  await start({ mode: 'ffa', mapId: process.argv[4] ?? 'urban', scoreLimit: 99, timeLimit: 999, bots: 0, botSkill: 0 });
  const spots = (process.argv[5] ?? '0,0,0,0,0').split(';').map((t) => t.split(',').map(Number));
  for (const [i, sp] of spots.entries()) {
    await p.evaluate(([x, y, z, yaw, pitch]) => {
      const s = window.__vr.session; const me = s.t.sim.players.get(s.t.localId);
      me.mv.pos.x = x; me.mv.pos.y = y; me.mv.pos.z = z; me.mv.vel.x = me.mv.vel.y = me.mv.vel.z = 0; me.protectT = 99;
      s.viewYaw = yaw * Math.PI / 180; s.viewPitch = pitch * Math.PI / 180;
    }, sp);
    await p.waitForTimeout(1500);
    await shot('spot' + i);
  }
}
if (scenario === 'walk') {
  // a bot driven by scripted input runs past a side-on camera; frames show the gait
  // node tools/shots.mjs walk <out> <buttons> <fwd> <right> [frames]
  const buttons = +(process.argv[4] ?? 4), fwd = +(process.argv[5] ?? 1), right = +(process.argv[6] ?? 0), frames = +(process.argv[7] ?? 8);
  await start({ mode: 'ffa', mapId: 'range', scoreLimit: 99, timeLimit: 999, bots: 1, botSkill: 0 });
  await p.evaluate(([buttons, fwd, right]) => {
    const s = window.__vr.session; const sim = s.t.sim; const me = sim.players.get(s.t.localId);
    const bot = [...sim.players.values()].find((q) => q.isBot);
    sim.bots.clear(); bot.protectT = me.protectT = 1e9;
    me.mv.pos.x = 0; me.mv.pos.y = 0; me.mv.pos.z = 2;
    bot.mv.pos.x = -8; bot.mv.pos.y = 0; bot.mv.pos.z = -3; bot.mv.vel.x = bot.mv.vel.z = 0;
    s.viewYaw = 0; s.viewPitch = -0.08;
    let seq = bot.ack;
    window.__drive = setInterval(() => { sim.pushInput(bot.id, { seq: ++seq, viewTick: sim.tick, fwd, right, buttons, yaw: -Math.PI / 2, pitch: 0 }); if (bot.mv.pos.x > 8) { bot.mv.pos.x = -8; } }, 16);
  }, [buttons, fwd, right]);
  await p.waitForTimeout(1500);
  for (let i = 0; i < frames; i++) { await shot('f' + i); await p.waitForTimeout(45); }
}
if (scenario === 'anim') {
  await start({ mode: 'range', mapId: 'range', scoreLimit: 0, timeLimit: 0, bots: 0, botSkill: 1, infiniteAmmo: false });
  for (const [w, act] of [['kestrel', 0], ['breaker', 0], ['rook', 1]]) {
    if (act === 0) await setWeapon(w, 'p9', 0); else await setWeapon('kestrel', w, 1);
    await p.evaluate(() => { const s = window.__vr.session; const sp = s.t.sim.players.get(s.t.localId); sp.ws.mags[sp.ws.active] = 1; s.ws.mags[s.ws.active] = 1; });
    await p.waitForTimeout(800);
    await p.keyboard.press('KeyR');
    for (const t of [250, 450, 500]) { await p.waitForTimeout(t); await shot(`${w}_reload_${t}`); }
    await p.waitForTimeout(2500);
  }
  await setWeapon('kestrel', 'p9', 0);
  await p.waitForTimeout(800);
  await p.keyboard.press('KeyT');
  for (const t of [600, 1000]) { await p.waitForTimeout(t); await shot(`inspect_${t}`); }
}
if (scenario === 'maps') {
  for (const m of ['urban', 'industrial', 'arena']) {
    await start({ mode: 'ffa', mapId: m, scoreLimit: 99, timeLimit: 999, bots: 5, botSkill: 0 });
    const views = await p.evaluate(() => window.__vr.session.t.map.menuCam);
    for (let i = 0; i < Math.min(3, views.length); i++) {
      await p.evaluate((v) => { const s = window.__vr.session; const sp = s.t.sim.players.get(s.t.localId); sp.mv.pos.x = v[0]; sp.mv.pos.y = v[1] - 1.6; sp.mv.pos.z = v[2]; sp.protectT = 99; s.viewYaw = Math.atan2(-(v[3] - v[0]), -(v[5] - v[2])); s.viewPitch = Math.atan2(v[4] - v[1], Math.hypot(v[3] - v[0], v[5] - v[2])); }, views[i]);
      await p.waitForTimeout(900);
      await shot(`${m}_${i}`);
    }
  }
}
if (scenario === 'menus' || scenario === 'mobile' || scenario === 'tablet') {
  await shot('main');
  await p.getByRole('button', { name: /Play/ }).click(); await p.waitForTimeout(400); await shot('play');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.getByRole('button', { name: /Loadout/ }).click(); await p.waitForTimeout(1500); await shot('loadout');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.getByRole('button', { name: /Settings/ }).click(); await p.waitForTimeout(400); await shot('settings');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.getByRole('button', { name: /Profile/ }).click(); await p.waitForTimeout(400); await shot('profile');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.getByRole('button', { name: /Shop/ }).first().click(); await p.waitForTimeout(2000); await shot('shop_weapons');
  await p.getByRole('button', { name: 'Finishes', exact: true }).click(); await p.waitForTimeout(400);
  await p.locator('.shop-card').nth(5).click(); await p.waitForTimeout(2000); await shot('shop_finishes');
  await p.getByRole('button', { name: 'Characters', exact: true }).click(); await p.waitForTimeout(400);
  await p.locator('.shop-card').nth(3).click(); await p.waitForTimeout(2500); await shot('shop_skins');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.getByRole('button', { name: /Play/ }).click(); await p.waitForTimeout(300);
  await p.getByRole('button', { name: /1v1 Duel/ }).click(); await p.waitForTimeout(500); await shot('duel_setup');
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  if (mobile) { await p.keyboard.press('Escape'); await start({ mode: 'ffa', mapId: 'arena', scoreLimit: 99, timeLimit: 999, bots: 3, botSkill: 0 }); await p.waitForTimeout(1500); await shot('ingame'); await p.evaluate(() => window.__vr.togglePause(true)); await p.waitForTimeout(500); await shot('pause'); }
}
console.log('errors:', JSON.stringify(errors));
await b.close();
