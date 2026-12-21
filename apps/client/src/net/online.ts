import { cosmetics } from '../game/shop';
import type { ChatLine } from './transport';
import {
  LootChoice, InputCmd, MatchConfig, RosterEntry, Snapshot, WeaponId, MapDef, getMap, Writer, Reader, encodeInputs, decodeSnapshot,
  MSG_SNAPSHOT, ClientMsg, ServerMsg, PROTOCOL_VERSION, RoomInfo,
} from '@vr/shared';
import { Transport } from './transport';

/** Multiplayer server URL: build-time env (GitHub Pages) or ?server= override, else localhost for dev. */
export function serverUrl(): string {
  const q = new URLSearchParams(location.search).get('server');
  return q ? q.replace(/\/$/, '') : configuredServerUrl();
}

// Account credentials must never follow a multiplayer URL supplied by an invite link.
export function configuredServerUrl(): string {
  const env = (import.meta as any).env?.VITE_SERVER_URL as string | undefined;
  if (env) return env.replace(/\/$/, '');
  return `${location.protocol === 'https:' ? 'https' : 'http'}://${location.hostname || 'localhost'}:8787`;
}
const wsUrl = () => serverUrl().replace(/^http/, 'ws') + '/play';

export async function fetchRooms(timeoutMs = 45000): Promise<RoomInfo[]> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(serverUrl() + '/rooms', { signal: ctl.signal });
    const j = await r.json();
    return j.rooms as RoomInfo[];
  } finally { clearTimeout(t); }
}

export type JoinRequest = { kind: 'create'; cfg: Partial<MatchConfig>; public: boolean } | { kind: 'join'; code: string } | { kind: 'quick'; mode?: 'duel' | 'royale' | 'trial'; race?: MatchConfig['race']; mapId?: string };

/**
 * Connects to the authoritative server and resolves once we've been placed in a room.
 */
export function connectOnline(name: string, loadout: [WeaponId, WeaponId], req: JoinRequest, onStatus: (s: string) => void, signal?: AbortSignal): Promise<OnlineTransport> {
  return new Promise((resolve, reject) => {
    let ws: WebSocket;
    try { ws = new WebSocket(wsUrl()); } catch (e) { reject(new Error('Invalid server URL')); return; }
    ws.binaryType = 'arraybuffer';
    const timer = setTimeout(() => { ws.close(); reject(new Error('Server did not respond. It may be waking up — try again in a few seconds.')); }, 50000);
    const cancel = () => {
      clearTimeout(timer);
      ws.onopen = ws.onmessage = null;
      ws.close();
      reject(new Error('Cancelled'));
    };
    if (signal?.aborted) { cancel(); return; }
    signal?.addEventListener('abort', cancel, { once: true });
    ws.onclose = () => { clearTimeout(timer); reject(new Error('Connection closed before joining.')); };
    onStatus('Connecting…');
    ws.onopen = () => {
      onStatus('Joining…');
      const send = (m: ClientMsg) => ws.send(JSON.stringify(m));
      send({ t: 'hello', name, version: PROTOCOL_VERSION });
      const cos = cosmetics();
      if (req.kind === 'create') send({ t: 'create', cfg: req.cfg, public: req.public, loadout, cos });
      else if (req.kind === 'join') send({ t: 'join', code: req.code, loadout, cos });
      else send({ t: 'quick', loadout, cos, mode: req.mode, race:req.race, mapId: req.mapId });
    };
    ws.onerror = () => { clearTimeout(timer); reject(new Error('Could not reach the game server.')); };
    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return;
      const m = JSON.parse(ev.data) as ServerMsg;
      if (m.t === 'error') { clearTimeout(timer); ws.close(); reject(new Error(m.msg)); }
      if (m.t === 'welcome') {
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
        resolve(new OnlineTransport(ws, m.id, m.code, m.cfg, loadout, m.public));
      }
    };
  });
}

export class OnlineTransport implements Transport {
  readonly kind = 'online' as const;
  readonly map: MapDef;
  ping = 0;
  onSnapshot: (s: Snapshot) => void = () => {};
  onRoster: (r: RosterEntry[]) => void = () => {};
  onDisconnect: (reason: string) => void = () => {};
  onChat: (m: ChatLine) => void = () => {};
  private w = new Writer(512);
  private outbox: InputCmd[] = [];
  private pingT = 0;
  private closed = false;

  constructor(private ws: WebSocket, public localId: number, public roomCode: string, public cfg: MatchConfig, _loadout: [WeaponId, WeaponId], public isPublic = false) {
    this.map = getMap(cfg.mapId);
    ws.onmessage = (ev) => this.onMessage(ev);
    ws.onclose = (ev) => { if (!this.closed) this.onDisconnect(ev.reason || 'Connection lost'); };
  }

  private onMessage(ev: MessageEvent) {
    if (typeof ev.data === 'string') {
      const m = JSON.parse(ev.data) as ServerMsg;
      if (m.t === 'roster') this.onRoster(m.list);
      else if (m.t === 'ping') this.send({ t: 'pong', c: m.c });
      else if (m.t === 'pong') { const rtt = performance.now() - m.c; this.ping = this.ping ? this.ping * 0.7 + rtt * 0.3 : rtt; }
      else if (m.t === 'error') this.onDisconnect(m.msg);
      else if (m.t === 'chat') this.onChat({ id: m.id, name: m.name, text: m.text, team: m.team });
      return;
    }
    const r = new Reader(ev.data as ArrayBuffer);
    if (r.u8() === MSG_SNAPSHOT) this.onSnapshot(decodeSnapshot(r));
  }

  private send(m: ClientMsg) { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }

  chooseLoot(choice: LootChoice) { this.send({ t:'loot', choice }); }
  sendInput(cmd: InputCmd) { this.outbox.push(cmd); }

  update(dt: number) {
    if (this.outbox.length && this.ws.readyState === WebSocket.OPEN) {
      // flush once per frame (≥ once per tick) – batches when frame rate < tick rate
      while (this.outbox.length) {
        const batch = this.outbox.splice(0, 8);
        this.ws.send(encodeInputs(this.w, batch));
      }
    }
    this.pingT -= dt;
    if (this.pingT <= 0) { this.pingT = 1; this.send({ t: 'ping', c: performance.now() }); }
  }

  setReady(value: boolean) { this.send({ t:'ready', value }); }
  startRoyale() { this.send({ t: 'startRoyale' }); }
  setLoadout(l: [WeaponId, WeaponId]) { this.send({ t: 'loadout', l, cos: cosmetics() }); }
  emote(e: number, fromSeq: number) { this.send({ t: 'emote', e, s: fromSeq }); }
  chat(text: string) { this.send({ t: 'chat', text }); }
  close() { this.closed = true; this.send({ t: 'leave' }); this.ws.close(); }
}
