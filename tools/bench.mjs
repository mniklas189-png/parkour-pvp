/**
 * GPU benchmark (real GPU via headless Chrome + ANGLE/GL). Usage:
 *   node tools/bench.mjs <url> <quality> [seconds]
 * Flies each combat map's camera path during a 8-bot match at 1920x1080 and reports
 * CPU time of a frame (sim + render submit) and GPU time (EXT_disjoint_timer_query_webgl2).
 */
import { chromium } from '@playwright/test';
const [url = 'http://localhost:5173/', quality = 'high', secs = '8'] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=gl', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.addInitScript((q) => localStorage.setItem('vr.settings.v1', JSON.stringify({ quality: q, dynamicResolution: false, renderScale: 1, tutorialSeen: true, version: 2, showFps: true })), quality);
await p.goto(url);
await p.waitForFunction(() => !!window.__vr, null, { timeout: 60000 });
await p.waitForTimeout(2500);
const out = [];
for (const map of (process.env.BENCH_MAPS ?? 'urban,industrial,arena').split(',')) {
  const r = await p.evaluate(async ([m, opt]) => {
    const app = window.__vr;
    if (app.session) app.leave();
    app.startLocal({ mode: 'ffa', mapId: m, scoreLimit: 999, timeLimit: 999, bots: 7, botSkill: 1 });
    if (app.resumeNow) app.resumeNow();
    await new Promise((r) => setTimeout(r, 2500));
    const R = app.renderer, gl = R.gl.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const orig = R.render.bind(R);
    const cpu = [], gpu = [], pend = [];
    R.render = () => {
      const t0 = performance.now();
      let q = null;
      if (ext) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); }
      orig();
      if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); pend.push(q); }
      cpu.push(performance.now() - t0);
      while (pend.length && gl.getQueryParameter(pend[0], gl.QUERY_RESULT_AVAILABLE)) { const qq = pend.shift(); gpu.push(gl.getQueryParameter(qq, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(qq); }
    };
    const s = app.session, path = s.t.map.menuCam, me = s.t.sim.players.get(s.t.localId);
    const t0 = performance.now(); let frames = 0;
    await new Promise((res) => { const step = () => {
      const k = ((performance.now() - t0) / (opt.length * 1000)) * path.length, i = Math.floor(k) % path.length, f = k - Math.floor(k);
      const a = path[i], c = path[(i + 1) % path.length];
      me.mv.pos.x = a[0] + (c[0] - a[0]) * f; me.mv.pos.y = a[1] + (c[1] - a[1]) * f - 1.6; me.mv.pos.z = a[2] + (c[2] - a[2]) * f; me.mv.vel.x = me.mv.vel.y = me.mv.vel.z = 0; me.protectT = 99;
      s.viewYaw = Math.atan2(-(a[3] - a[0]), -(a[5] - a[2]));
      frames++;
      if (performance.now() - t0 < opt.length * 1000) requestAnimationFrame(step); else res();
    }; requestAnimationFrame(step); });
    R.render = orig;
    const st = (x) => { const v = [...x].sort((u, w) => u - w); return { avg: +(x.reduce((u, w) => u + w, 0) / x.length).toFixed(2), p95: +v[Math.floor(v.length * 0.95)].toFixed(2) }; };
    return { map: m, fps: Math.round(frames / opt.length), cpu: st(cpu), gpu: gpu.length ? st(gpu) : null, calls: R.info.calls, tris: R.info.tris };
  }, [map, { length: +secs }]);
  out.push(r);
}
console.log(JSON.stringify({ url, quality, results: out }));
await b.close();
