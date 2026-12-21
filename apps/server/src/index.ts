import http from 'node:http';
import { WebSocketServer, WebSocket, RawData } from 'ws';
import {
  DUEL_MAPS, MAPS, World, navFor, Reader, decodeInputs, MSG_INPUT, ClientMsg, PROTOCOL_VERSION, sanitizeChat, makeRoomCode, sanitizeName, WEAPONS, WeaponId, DEFAULT_MATCH, TICK_RATE,
} from '@vr/shared';
import { Room, Client, sanitizeCfg, MAX_PLAYERS } from './room';
import { accountRoutes } from './accounts';
import { pickStore } from './store';

/**
 * VECTOR RUSH authoritative game server.
 *  - GET /health        liveness probe
 *  - GET /rooms         public room list (server browser)
 *  - WS  /play          game connection
 *  - /account/*         optional accounts (see accounts.ts)
 */
const PORT = Number(process.env.PORT) || 8787;
const MAX_ROOMS = Number(process.env.MAX_ROOMS) || 40;
const MAX_CLIENTS = Number(process.env.MAX_CLIENTS) || 300;
const rooms = new Map<string, Room>();
const accounts = accountRoutes(pickStore());
let clientCount = 0;
let nextDuel = 0;

function validLoadout(l: unknown): [WeaponId, WeaponId] {
  if (Array.isArray(l) && WEAPONS[l[0] as WeaponId]?.slot === 'primary' && WEAPONS[l[1] as WeaponId]?.slot === 'secondary') return [l[0], l[1]] as [WeaponId, WeaponId];
  return ['kestrel', 'p9'];
}

function createRoom(cfg: ReturnType<typeof sanitizeCfg>, isPublic: boolean): Room | null {
  if (rooms.size >= MAX_ROOMS) return null;
  let code = makeRoomCode();
  while (rooms.has(code)) code = makeRoomCode();
  const r = new Room(code, cfg, isPublic);
  rooms.set(code, r);
  return r;
}

// Seed one public room per mode so the browser is never empty.
function ensureDefaultRooms() {
  const pub = [...rooms.values()].filter((r) => r.isPublic);
  if (!pub.some((r) => r.cfg.mode === 'ffa')) createRoom(sanitizeCfg({ mode: 'ffa', mapId: 'urban', bots: 6, botSkill: 1 }), true);
  if (!pub.some((r) => r.cfg.mode === 'tdm')) createRoom(sanitizeCfg({ mode: 'tdm', mapId: 'industrial', bots: 8, botSkill: 1 }), true);
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store');
  if (accounts(req, res)) return;
  if (req.url === '/health') { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('ok'); return; }
  if (req.url === '/rooms') {
    const list = [...rooms.values()].filter((r) => r.isPublic).map((r) => r.info());
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ rooms: list, version: PROTOCOL_VERSION, tickRate: TICK_RATE }));
    return;
  }
  res.writeHead(200, { 'content-type': 'text/plain' });
  res.end('VECTOR RUSH server');
});

const wss = new WebSocketServer({ server, path: '/play', maxPayload: 4096, perMessageDeflate: false });

wss.on('connection', (ws: WebSocket) => {
  if (clientCount >= MAX_CLIENTS) { ws.close(1013, 'server full'); return; }
  clientCount++;
  const c: Client = { ws, id: -1, name: 'Runner', room: null, tokens: 240, lastPingSent: 0, rtt: 0, strikes: 0, chatTokens: 3, chatAt: Date.now() };
  let helloed = false;
  const send = (m: object) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(m));

  ws.on('message', (data: RawData, isBinary: boolean) => {
    // token bucket: ~ 2x the expected input rate, refilled in the tick loop
    if (--c.tokens < 0) { if (++c.strikes > 200) ws.close(1008, 'rate limit'); return; }
    try {
      if (isBinary) {
        const buf = data as Buffer;
        const r = new Reader(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
        if (r.u8() !== MSG_INPUT || !c.room) return;
        for (const cmd of decodeInputs(r)) c.room.sim.pushInput(c.id, cmd);
        return;
      }
      const m = JSON.parse(data.toString()) as ClientMsg;
      switch (m.t) {
        case 'hello':
          if (m.version !== PROTOCOL_VERSION) { send({ t: 'error', msg: 'Client out of date — refresh the page.' }); ws.close(); return; }
          c.name = sanitizeName(m.name); helloed = true; break;
        case 'create': {
          if (!helloed || c.room) return;
          const room = createRoom(sanitizeCfg(m.cfg ?? {}), !!m.public);
          if (!room) { send({ t: 'error', msg: 'Server is at capacity. Try again soon.' }); return; }
          room.join(c, validLoadout(m.loadout), m.cos);
          break;
        }
        case 'join': {
          if (!helloed || c.room) return;
          const room = rooms.get(String(m.code ?? '').toUpperCase().trim());
          if (!room) { send({ t: 'error', msg: 'Room not found. Check the code.' }); return; }
          if (room.cfg.race && !room.sim.raceLobby) {
            send({ t:'error', msg:'This race has started. Ask for a new race code.' }); return;
          }
          if (room.cfg.mode === 'royale' && !room.sim.royaleLobby) {
            send({ t: 'error', msg: 'Battle Royale is in progress. Join with this code after the round.' }); return;
          }
          if (!room.join(c, validLoadout(m.loadout), m.cos)) send({ t: 'error', msg: 'Room is full.' });
          break;
        }
        case 'quick': {
          if (!helloed || c.room) return;
          if (m.mode === 'trial') {
            const cfg = sanitizeCfg({mode:'trial', race:m.race === '1v1' ? '1v1' : 'group', mapId:m.mapId});
            const waiting = [...rooms.values()].filter(r => r.isPublic && r.sim.raceLobby &&
              r.cfg.race === cfg.race && r.cfg.mapId === cfg.mapId && r.humanCount < r.max)
              .sort((a,b) => b.humanCount - a.humanCount);
            const room = waiting[0] ?? createRoom(cfg, true);
            if (!room || !room.join(c, validLoadout(m.loadout), m.cos)) send({ t:'error', msg:'No race room available.' });
            break;
          }
          if (m.mode === 'royale') {
            const cfg = sanitizeCfg({mode:'royale', mapId:m.mapId, bots:12});
            const waiting = [...rooms.values()].filter(r => r.isPublic && r.sim.royaleLobby &&
              r.cfg.mapId === cfg.mapId && r.humanCount < r.max).sort((a,b)=>b.humanCount-a.humanCount);
            const room = waiting[0] ?? createRoom(cfg, true);
            if (!room || !room.join(c, validLoadout(m.loadout), m.cos)) send({ t:'error', msg:'No Battle Royale room available.' });
            break;
          }
          if (m.mode === 'duel') {
            // A solo player can explore during warmup. Only a second human starts the match.
            let room = [...rooms.values()].find(r => r.isPublic && r.cfg.mode === 'duel' && !r.cfg.bots && r.humanCount === 1 && r.sim.phase !== 'ended');
            if (!room) {
              const pool = DUEL_MAPS();
              const mapId = pool[nextDuel++ % pool.length].id;
              room = createRoom({ ...sanitizeCfg({ mode: 'duel', mapId }), bots: 0 }, true) ?? undefined;
            }
            if (!room || !room.join(c, validLoadout(m.loadout), m.cos)) send({ t: 'error', msg: 'No 1v1 room available.' });
            break;
          }
          ensureDefaultRooms();
          const best = [...rooms.values()].filter((r) => r.isPublic && !r.cfg.race && r.cfg.mode !== 'duel' && r.cfg.mode !== 'royale' && r.humanCount < r.max).sort((a, b) => b.humanCount - a.humanCount)[0];
          if (!best || !best.join(c, validLoadout(m.loadout), m.cos)) send({ t: 'error', msg: 'No room available.' });
          break;
        }
        case 'loot': c.room?.sim.chooseLoot(c.id, m.choice); break;
        case 'ready': c.room?.setReady(c, m.value === true); break;
        case 'startRoyale': c.room?.startRoyale(c); break;
        case 'loadout': if (c.room) { c.room.sim.setLoadout(c.id, validLoadout(m.l)); if (m.cos) c.room.sim.setCosmetics(c.id, m.cos); c.room.broadcastRoster(); } break;
        case 'leave': c.room?.leave(c); break;
        case 'emote': if (c.room) c.room.sim.emote(c.id, Number(m.e), Number(m.s) || 0); break;
        case 'chat': {
          if (!c.room) return;
          // chat bucket: 3 messages burst, then one every 2 s
          const now = Date.now();
          c.chatTokens = Math.min(3, c.chatTokens + (now - c.chatAt) / 2000); c.chatAt = now;
          if (c.chatTokens < 1) { send({ t: 'chat', id: -1, name: '', text: 'You are sending messages too fast.', team: -1 }); return; }
          const text = sanitizeChat(m.text);
          if (!text) return;
          c.chatTokens -= 1;
          c.room.chat(c, text);
          break;
        }
        case 'ping': send({ t: 'pong', c: m.c }); break;
        default: {
          // test-only hook (never enabled in production): teleport the caller
          const t = m as any;
          if (process.env.VR_TEST === '1' && t.t === 'tp' && c.room) {
            const p = c.room.sim.players.get(c.id);
            if (p) { p.mv.pos.x = +t.x; p.mv.pos.y = +t.y; p.mv.pos.z = +t.z; p.mv.vel.x = p.mv.vel.y = p.mv.vel.z = 0; p.protectT = 0; }
          }
        }
        case 'pong': if (typeof m.c === 'number') c.rtt = c.rtt ? c.rtt * 0.8 + (Date.now() - m.c) * 0.2 : Date.now() - m.c; break;
      }
    } catch {
      if (++c.strikes > 50) ws.close(1008, 'bad data');
    }
  });

  ws.on('close', () => {
    clientCount--;
    c.room?.leave(c);
  });
});

// Fixed-rate simulation loop with drift correction.
const TICK_MS = 1000 / TICK_RATE;
let next = performance.now();
let lastHousekeeping = Date.now();
function loop() {
  const now = performance.now();
  let steps = 0;
  while (now >= next && steps < 5) {
    for (const r of rooms.values()) if (r.clients.size > 0) r.tick();
    next += TICK_MS;
    steps++;
  }
  if (now - next > 250) {
    // we fell far behind (throttled CPU): skip ahead instead of spiralling, but credit the skipped
    // time so players' queued inputs from the stall are still simulated rather than becoming lag.
    const skipped = Math.floor((now - next) / TICK_MS);
    for (const r of rooms.values()) r.sim.grantCredits(skipped);
    next = now;
  }
  // refill rate-limit buckets & ping
  const wall = Date.now();
  for (const r of rooms.values()) for (const c of r.clients.values()) {
    c.tokens = Math.min(240, c.tokens + steps * 2);
    if (wall - c.lastPingSent > 2000) { c.lastPingSent = wall; r.send(c, { t: 'ping', c: wall }); }
  }
  if (wall - lastHousekeeping > 5000) {
    lastHousekeeping = wall;
    for (const [code, r] of rooms) {
      if (!r.clients.size && (r.cfg.race || (r.cfg.mode === 'duel' && !r.cfg.bots))) rooms.delete(code);
      else if (r.clients.size === 0 && wall - r.emptySince > 60_000 && wall - r.createdAt > 60_000 && !(r.isPublic && [...rooms.values()].filter((x) => x.isPublic && x.cfg.mode === r.cfg.mode).length <= 1)) rooms.delete(code);
    }
  }
  setTimeout(loop, Math.max(0, next - performance.now() - 1));
}

// The Battle Royale arenas take a moment to build bot navigation for. Do it before the first room needs it.
for (const map of Object.values(MAPS)) if (map.royale) navFor(new World(map.brushes, map.gravityScale), map);
ensureDefaultRooms();
server.listen({ port: PORT, host: process.env.VR_HOST }, () => {
  console.log(`[vector-rush] server listening on :${PORT} (tick ${TICK_RATE} Hz)`);
  loop();
});
void DEFAULT_MATCH;
