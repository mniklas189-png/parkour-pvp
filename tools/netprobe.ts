/**
 * Network probe: joins a public room as a bot-like client for N seconds and reports
 * snapshot arrival jitter, server tick progression and RTT. Usage:
 *   npx tsx tools/netprobe.ts [serverUrl] [seconds]
 */
import { WebSocket } from 'ws';
import { Writer, Reader, encodeInputs, decodeSnapshot, MSG_SNAPSHOT, PROTOCOL_VERSION, InputCmd } from '../packages/shared/src/index';

const url = (process.argv[2] ?? 'https://vector-rush-server.onrender.com').replace(/^http/, 'ws') + '/play';
const secs = Number(process.argv[3] ?? 25);
const ws = new WebSocket(url);
ws.binaryType = 'arraybuffer';
const w = new Writer();
let seq = 0, lastArr = 0, lastTick = 0, t0 = 0;
const gaps: number[] = [], tickSteps: number[] = [], rtts: number[] = [], ackLag: number[] = [];
let joined = false;
ws.on('open', () => {
  ws.send(JSON.stringify({ t: 'hello', name: 'probe', version: PROTOCOL_VERSION }));
  ws.send(JSON.stringify({ t: 'quick', loadout: ['kestrel', 'p9'] }));
});
ws.on('message', (d: any, bin: boolean) => {
  const now = performance.now();
  if (!bin) {
    const m = JSON.parse(d.toString());
    if (m.t === 'welcome') { joined = true; t0 = now; console.log('joined room', m.code, m.cfg.mapId, m.cfg.mode); }
    if (m.t === 'ping') ws.send(JSON.stringify({ t: 'pong', c: m.c }));
    if (m.t === 'pong') rtts.push(now - m.c);
    if (m.t === 'error') console.log('error', m.msg);
    return;
  }
  const r = new Reader(new Uint8Array(d));
  if (r.u8() !== MSG_SNAPSHOT) return;
  const s = decodeSnapshot(r);
  if (lastArr) gaps.push(now - lastArr);
  if (lastTick) tickSteps.push(s.tick - lastTick);
  if (s.you) ackLag.push(seq - s.you.ack);
  lastArr = now; lastTick = s.tick;
});
// 60 Hz inputs like a real client
const iv = setInterval(() => {
  if (!joined || ws.readyState !== 1) return;
  const cmd: InputCmd = { seq: ++seq, viewTick: lastTick, fwd: Math.sin(seq / 50), right: 0, buttons: 4, yaw: seq * 0.01, pitch: 0 };
  ws.send(encodeInputs(w, [cmd]));
  if (seq % 60 === 0) ws.send(JSON.stringify({ t: 'ping', c: performance.now() }));
}, 1000 / 60);
setTimeout(() => {
  clearInterval(iv); ws.close();
  const st = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return { n: a.length, avg: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1), p50: +s[Math.floor(s.length * 0.5)].toFixed(1), p95: +s[Math.floor(s.length * 0.95)].toFixed(1), p99: +s[Math.floor(s.length * 0.99)].toFixed(1), max: +s[s.length - 1].toFixed(1) }; };
  const hist: Record<number, number> = {}; for (const t of tickSteps) hist[t] = (hist[t] ?? 0) + 1;
  console.log('snapshot gap ms', JSON.stringify(st(gaps)));
  console.log('server ticks between snapshots', JSON.stringify(hist), '(expected 2)');
  console.log('rtt ms', JSON.stringify(st(rtts)));
  console.log('unacked inputs', JSON.stringify(st(ackLag)));
  console.log('gaps > 100ms:', gaps.filter((g) => g > 100).length, ' > 250ms:', gaps.filter((g) => g > 250).length);
  process.exit(0);
}, secs * 1000);
