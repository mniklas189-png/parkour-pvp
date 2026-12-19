import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, ChildProcess } from 'node:child_process';
import { WebSocket } from 'ws';
import { Writer, Reader, encodeInputs, decodeSnapshot, MSG_SNAPSHOT, PROTOCOL_VERSION, Snapshot, EvType, InputCmd } from '@vr/shared';

const PORT = 18000 + Math.floor(Math.random() * 1000);
let proc: ChildProcess;

beforeAll(async () => {
  proc = spawn(process.execPath, ['--import', 'tsx', 'apps/server/src/index.ts'], { env: { ...process.env, PORT: String(PORT), VR_TEST: '1', DATABASE_URL: '', VR_DATA_DIR: '', RENDER: 'true' }, stdio: 'pipe' });
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`http://localhost:${PORT}/health`); if (r.ok) return; } catch { /* */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
}, 20000);
afterAll(() => { proc?.kill(); });

class TestClient {
  ws: WebSocket; id = -1; code = ''; snaps: Snapshot[] = []; json: any[] = []; seq = 0; w = new Writer();
  constructor() { this.ws = new WebSocket(`ws://localhost:${PORT}/play`); this.ws.binaryType = 'arraybuffer'; }
  open() { return new Promise<void>((res, rej) => { this.ws.on('open', () => res()); this.ws.on('error', rej); this.ws.on('message', (d, bin) => {
    if (bin) { const r = new Reader(new Uint8Array(d as ArrayBuffer)); if (r.u8() === MSG_SNAPSHOT) this.snaps.push(decodeSnapshot(r)); }
    else { const m = JSON.parse(d.toString()); this.json.push(m); if (m.t === 'welcome') { this.id = m.id; this.code = m.code; } }
  }); }); }
  send(m: object) { this.ws.send(JSON.stringify(m)); }
  input(c: Partial<InputCmd>) { const cmd: InputCmd = { seq: ++this.seq, viewTick: this.snaps.at(-1)?.tick ?? 0, fwd: 0, right: 0, buttons: 0, yaw: 0, pitch: 0, ...c }; this.ws.send(encodeInputs(this.w, [cmd])); }
  async until(fn: () => boolean, ms = 5000) { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 20)); } }
}

describe('server', () => {
  it('lists public rooms', async () => {
    const r = await (await fetch(`http://localhost:${PORT}/rooms`)).json();
    expect(r.version).toBe(PROTOCOL_VERSION);
    expect(r.rooms.length).toBeGreaterThanOrEqual(2);
  });

  it('creates a private room, second player joins by code, both are simulated and can hit each other', async () => {
    const a = new TestClient(), b = new TestClient();
    await Promise.all([a.open(), b.open()]);
    a.send({ t: 'hello', name: 'Alpha<script>', version: PROTOCOL_VERSION });
    a.send({ t: 'create', cfg: { mode: 'ffa', mapId: 'arena', bots: 0 }, public: false, loadout: ['kestrel', 'p9'] });
    await a.until(() => a.code !== '');
    expect(a.code).toMatch(/^[A-Z2-9]{5}$/);
    b.send({ t: 'hello', name: 'Bravo', version: PROTOCOL_VERSION });
    b.send({ t: 'join', code: a.code.toLowerCase(), loadout: ['longbow', 'rook'] });
    await b.until(() => b.id > 0);
    await a.until(() => a.snaps.some((s) => s.players.length === 2));
    const roster = a.json.filter((m) => m.t === 'roster').at(-1);
    expect(roster.list.map((e: any) => e.name).sort()).toEqual(['Alphascript', 'Bravo']);
    // B walks forward: server moves B authoritatively
    await b.until(() => !!b.snaps.at(-1)?.you);
    const start = b.snaps.at(-1)!.you!.mv.pos;
    for (let i = 0; i < 60; i++) { b.input({ fwd: 1, buttons: 4 }); a.input({}); await new Promise((r) => setTimeout(r, 16)); }
    await b.until(() => b.snaps.at(-1)!.you!.ack >= 50);
    const end = b.snaps.at(-1)!.you!.mv.pos;
    expect(Math.hypot(end.x - start.x, end.z - start.z)).toBeGreaterThan(2);
    // invalid room code
    const c = new TestClient(); await c.open();
    c.send({ t: 'hello', name: 'C', version: PROTOCOL_VERSION });
    c.send({ t: 'join', code: 'ZZZZZ', loadout: ['kestrel', 'p9'] });
    await c.until(() => c.json.some((m) => m.t === 'error'));
    // A aims at B and fires: expect hit events (place both in the open mid)
    a.send({ t: 'tp', x: -20, y: 0, z: 0 }); b.send({ t: 'tp', x: -8, y: 0, z: 0 });
    for (let i = 0; i < 20; i++) { a.input({}); b.input({}); await new Promise((r) => setTimeout(r, 16)); }
    let gotHit = false;
    for (let i = 0; i < 240 && !gotHit; i++) {
      const s = a.snaps.at(-1)!;
      const me = s.players.find((p) => p.id === a.id)!, them = s.players.find((p) => p.id === b.id)!;
      const dx = them.x - me.x, dz = them.z - me.z, dy = (them.y + 1.2) - (me.y + 1.62);
      const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(dy, Math.hypot(dx, dz));
      a.input({ yaw, pitch, buttons: i % 2 ? 8 : 0 });
      b.input({});
      await new Promise((r) => setTimeout(r, 16));
      gotHit = a.snaps.some((sn) => sn.events.some((e) => e.t === EvType.Hit && e.attacker === a.id && e.victim === b.id));
    }
    const shotsA = a.snaps.reduce((n, sn) => n + sn.events.filter((e) => e.t === EvType.Shot && e.id === a.id).length, 0);
    const last = a.snaps.at(-1)!;
    if (!gotHit) console.log('shots', shotsA, JSON.stringify(last.players.map((p) => [p.id, p.x.toFixed(1), p.y.toFixed(1), p.z.toFixed(1), p.flags])), JSON.stringify(a.snaps.flatMap((sn) => sn.events.filter((e) => e.t === EvType.Shot)).slice(-1)));
    expect(gotHit).toBe(true);
    a.ws.close(); b.ws.close(); c.ws.close();
  }, 30000);

  it('rejects outdated clients', async () => {
    const c = new TestClient(); await c.open();
    c.send({ t: 'hello', name: 'Old', version: 0 });
    await c.until(() => c.json.some((m) => m.t === 'error'));
  });

  it('a player-made public Battle Royale lobby is listed and filled by Find public lobby', async () => {
    const host = new TestClient(), guest = new TestClient();
    try {
      await Promise.all([host.open(), guest.open()]);
      host.send({ t: 'hello', name: 'Host', version: PROTOCOL_VERSION });
      host.send({ t: 'create', cfg: { mode: 'royale', mapId: 'caldera', bots: 5 }, public: true, loadout: ['kestrel', 'p9'] });
      await host.until(() => !!host.code && !!host.snaps.length);
      expect(host.json.find((m) => m.t === 'welcome')).toMatchObject({ public: true, cfg: { mode: 'royale', mapId: 'caldera' } });
      const { rooms } = await (await fetch(`http://localhost:${PORT}/rooms`)).json();
      expect(rooms.find((r: any) => r.code === host.code)).toMatchObject({ mode: 'royale', mapId: 'caldera', joinable: true, humans: 1 });
      guest.send({ t: 'hello', name: 'Guest', version: PROTOCOL_VERSION });
      guest.send({ t: 'quick', mode: 'royale', mapId: 'caldera', loadout: ['kestrel', 'p9'] });
      await guest.until(() => !!guest.code);
      expect(guest.code).toBe(host.code);
    } finally { for (const c of [host, guest]) c.ws.close(); }
  }, 15000);

  it('matches public Battle Royale by map, relays readiness and locks the live room', async () => {
    const host=new TestClient(), guest=new TestClient(), other=new TestClient();
    const join=async (c: TestClient,mapId:string)=>{
      c.send({t:'hello', name:'Runner', version:PROTOCOL_VERSION});
      c.send({t:'quick', mode:'royale', mapId, loadout:['kestrel','p9']});
      await c.until(()=>!!c.code && !!c.snaps.length);
      expect(c.snaps[0].you?.ws.slots).toEqual(['knife','knife','knife']);
      expect(c.snaps[0].players).toHaveLength(12);
    };
    try {
      await Promise.all([host.open(),guest.open(),other.open()]);
      await join(host,'sunscar');
      await join(other,'timberfall');
      await join(guest,'sunscar');
      expect(guest.code).toBe(host.code);
      expect(other.code).not.toBe(host.code);
      guest.send({t:'ready',value:true});
      await host.until(()=>host.json.some(m=>m.t==='roster' && m.list.some((p:any)=>p.id===guest.id && p.ready)));
      host.send({t:'startRoyale'});
      await guest.until(()=>guest.snaps.some(s=>s.roundT>0));
      const {rooms}=await (await fetch(`http://localhost:${PORT}/rooms`)).json();
      expect(rooms.find((r:any)=>r.code===host.code)).toMatchObject({mapId:'sunscar',joinable:false,humans:2});
      expect(rooms.find((r:any)=>r.code===other.code)).toMatchObject({mapId:'timberfall',joinable:true,humans:1});
    } finally { for (const c of [host,guest,other]) c.ws.close(); }
  },15000);

  it('quick 1v1 pairs two players in a two-slot room, without bots, and relays skins', async () => {
    const a = new TestClient(), b = new TestClient();
    await Promise.all([a.open(), b.open()]);
    a.send({ t: 'hello', name: 'Duelist A', version: PROTOCOL_VERSION });
    a.send({ t: 'quick', mode: 'duel', loadout: ['vandal', 'hornet'], cos: { skin: 'regent', fin: { vandal: 'gold' } } });
    await a.until(() => a.code !== '');
    await a.until(() => a.snaps.length >= 3);
    expect(a.snaps.every(s => s.players.length === 1 && s.phase === 'warmup' && s.roundT === 0)).toBe(true);
    b.send({ t: 'hello', name: 'Duelist B', version: PROTOCOL_VERSION });
    b.send({ t: 'quick', mode: 'duel', loadout: ['talon', 'p9'], cos: { skin: 'nightfall', fin: {} } });
    await b.until(() => b.code !== '');
    expect(b.code).toBe(a.code);
    await a.until(() => { const r = a.json.filter((m) => m.t === 'roster').at(-1); return r && r.list.length === 2 && r.list.every((e: any) => !e.bot); });
    const roster = a.json.filter((m) => m.t === 'roster').at(-1);
    const ea = roster.list.find((e: any) => e.name === 'Duelist A');
    expect(ea.skin).toBe('regent');
    expect(ea.fin).toEqual({ vandal: 'gold' });
    // the round countdown starts with both players frozen
    await a.until(() => { const s = a.snaps.at(-1)!; return s.phase === 'warmup' && s.roundT > 0; });
    await a.until(() => a.snaps.at(-1)!.phase === 'live', 6000);
    const rooms = (await (await fetch(`http://localhost:${PORT}/rooms`)).json()).rooms;
    expect(rooms.find((r: any) => r.code === a.code).max).toBe(2);
    b.ws.close();
    await a.until(() => a.snaps.at(-1)?.players.length === 1);
    expect(a.snaps.at(-1)).toMatchObject({ phase: 'warmup', roundT: 0, teamScores: [0, 0] });
    const next = new TestClient();
    await next.open();
    next.send({ t: 'hello', name: 'Challenger', version: PROTOCOL_VERSION });
    next.send({ t: 'quick', mode: 'duel', loadout: ['talon', 'p9'] });
    await next.until(() => next.snaps.length > 0);
    expect(next.code).toBe(a.code);
    expect(next.snaps[0].roundT).toBeGreaterThan(0);
    next.ws.close();
    a.ws.close();
  }, 20000);

  it('relays filtered chat to the room, rate-limits spam, and broadcasts emotes', async () => {
    const a = new TestClient(), b = new TestClient();
    await Promise.all([a.open(), b.open()]);
    a.send({ t: 'hello', name: 'Talker', version: PROTOCOL_VERSION });
    a.send({ t: 'create', cfg: { mode: 'ffa', mapId: 'arena', bots: 0 }, public: false, loadout: ['kestrel', 'p9'] });
    await a.until(() => a.code !== '');
    b.send({ t: 'hello', name: 'Listener', version: PROTOCOL_VERSION });
    b.send({ t: 'join', code: a.code, loadout: ['kestrel', 'p9'] });
    await b.until(() => b.id > 0);
    a.send({ t: 'chat', text: '  hello   there \u0000 ' });
    await b.until(() => b.json.some((m) => m.t === 'chat'));
    const first = b.json.find((m) => m.t === 'chat');
    expect(first).toMatchObject({ id: a.id, name: 'Talker', text: 'hello there' });
    a.send({ t: 'chat', text: 'what the shit' });
    await b.until(() => b.json.filter((m) => m.t === 'chat').length >= 2);
    expect(b.json.filter((m) => m.t === 'chat')[1].text).toBe('what the ****');
    for (let i = 0; i < 4; i++) a.send({ t: 'chat', text: 'spam ' + i });
    await a.until(() => a.json.some((m) => m.t === 'chat' && m.id === -1));
    expect(b.json.filter((m) => m.t === 'chat' && m.text.startsWith('spam')).length).toBeLessThanOrEqual(1);
    // emotes are part of every snapshot, so the other player sees them (and joins in mid-emote)
    for (let i = 0; i < 30; i++) { a.input({}); await new Promise((r) => setTimeout(r, 16)); }
    a.send({ t: 'emote', e: 3, s: a.seq + 1 });
    for (let i = 0; i < 20; i++) { a.input({}); await new Promise((r) => setTimeout(r, 16)); }
    await b.until(() => b.snaps.some((s) => s.players.some((p) => p.id === a.id && p.emote === 3)));
    a.input({ fwd: 1 });
    await b.until(() => b.snaps.at(-1)!.players.some((p) => p.id === a.id && p.emote === -1));
    a.send({ t: 'emote', e: 99 });
  }, 20000);
});
