import { WebSocket } from 'ws';
import {
  RACE_CAPACITY, ROYALE_MAX, ROYALE_MAP, zoneOf, EvType, GameSim, getMap, MatchConfig, DEFAULT_MATCH, Writer, encodeSnapshot, SimEvent, ServerMsg, RoomInfo, WeaponId, MAPS, BotSkill, Cosmetics,
} from '@vr/shared';

export const MAX_PLAYERS = 12;
const SNAPSHOT_EVERY = 2; // 30 Hz snapshots at 60 Hz simulation

export interface Client {
  ws: WebSocket;
  id: number;
  name: string;
  room: Room | null;
  /** Token bucket for message rate limiting. */
  tokens: number;
  lastPingSent: number;
  rtt: number;
  strikes: number;
  chatTokens: number;
  chatAt: number;
}

const royaleMap = (id?: string) => id && Object.hasOwn(MAPS, id) && MAPS[id].royale ? id : ROYALE_MAP;

export function sanitizeCfg(c: Partial<MatchConfig>): MatchConfig {
  if (c.mode === 'trial' && (c.race === '1v1' || c.race === 'group')) {
    const mapId = typeof c.mapId === 'string' && Object.hasOwn(MAPS,c.mapId) && MAPS[c.mapId].trial ? c.mapId : 'slipstream';
    return { mode:'trial', race:c.race, mapId, bots:0, botSkill:1, timeLimit:Math.max(120, MAPS[mapId].trial!.bronze * 2), scoreLimit:0 };
  }
  if (c.mode === 'royale') return {
    mode: 'royale', mapId: royaleMap(c.mapId), scoreLimit: 0, timeLimit: zoneOf(MAPS[royaleMap(c.mapId)].royale).seconds, intermission: 12,
    bots: Math.min(ROYALE_MAX, Math.max(0, Math.round(Number(c.bots) || 0))),
    botSkill: c.botSkill === 0 || c.botSkill === 2 ? c.botSkill : 1,
  };
  const mode = c.mode === 'tdm' ? 'tdm' : c.mode === 'duel' ? 'duel' : 'ffa';
  const duel = mode === 'duel';
  const mapId = typeof c.mapId === 'string' && Object.hasOwn(MAPS, c.mapId) && MAPS[c.mapId].modes.includes(mode)
    ? c.mapId : duel ? 'crucible' : DEFAULT_MATCH.mapId;
  return {
    mode, mapId,
    scoreLimit: duel ? Math.max(3, Math.min(10, Math.round(Number(c.scoreLimit) || 5))) : Math.max(5, Math.min(100, Math.round(Number(c.scoreLimit) || (mode === 'tdm' ? 50 : 25)))),
    timeLimit: Math.max(120, Math.min(1800, Math.round(Number(c.timeLimit) || 600))),
    // duels always keep a bot sparring partner until a human opponent arrives
    bots: duel ? 2 : Math.max(0, Math.min(MAX_PLAYERS - 1, Math.round(Number(c.bots) || 0))),
    botSkill: (Math.max(0, Math.min(2, Math.round(Number(c.botSkill) || 1))) as BotSkill),
    intermission: 12,
  };
}

/** One authoritative match: owns a GameSim, ticks at 60 Hz, streams snapshots. */
export class Room {
  sim: GameSim;
  clients = new Map<number, Client>();
  private writer = new Writer(8192);
  private pendingEvents: SimEvent[] = [];
  private rosterT = 0;
  private ready = new Set<number>();
  emptySince = 0;
  createdAt = Date.now();

  constructor(readonly code: string, public cfg: MatchConfig, readonly isPublic: boolean) {
    this.sim = new GameSim(getMap(cfg.mapId), cfg);
    this.balanceBots();
  }

  info(): RoomInfo {
    let humans = 0;
    for (const p of this.sim.players.values()) if (!p.isBot && !p.isDummy) humans++;
    return { code: this.code, race:this.cfg.race, mode: this.cfg.mode, mapId: this.cfg.mapId, players: this.sim.players.size, humans, max: this.max, phase: this.sim.phase, joinable: humans < this.max && (!this.cfg.race || this.sim.raceLobby) && (this.cfg.mode !== 'royale' || this.sim.royaleLobby) };
  }

  /** Player capacity (a 1v1 room holds exactly two). */
  get max() { return this.cfg.race ? RACE_CAPACITY[this.cfg.race] : this.cfg.mode === 'royale' ? ROYALE_MAX : this.cfg.mode === 'duel' ? 2 : MAX_PLAYERS; }
  get humanCount() { return this.clients.size; }

  join(c: Client, loadout: [WeaponId, WeaponId], cos?: Cosmetics): boolean {
    if (this.cfg.race && !this.sim.raceLobby) return false;
    if (this.cfg.mode === 'royale' && !this.sim.royaleLobby) return false;
    if (this.clients.size >= this.max) return false;
    // make room by removing a bot if full
    if (this.sim.players.size >= this.max) {
      const bot = [...this.sim.players.values()].find((p) => p.isBot);
      if (bot) this.sim.removePlayer(bot.id); else return false;
    }
    const p = this.sim.addPlayer(c.name, { loadout, cos });
    c.id = p.id;
    c.room = this;
    this.clients.set(p.id, c);
    this.send(c, { t: 'welcome', id: p.id, code: this.code, cfg: this.cfg, public: this.isPublic });
    this.balanceBots();
    this.broadcastRoster();
    return true;
  }

  setReady(c: Client, value: boolean) {
    if (!this.clients.has(c.id) || value === this.ready.has(c.id)) return;
    if (this.cfg.race) {
      if (!this.sim.raceLobby && this.sim.phase !== 'ended') return;
      if (value && this.sim.phase === 'ended' && this.humanCount === 1) this.sim.restart();
    } else if (!this.sim.royaleLobby) return;
    if (value) this.ready.add(c.id); else this.ready.delete(c.id);
    if (this.cfg.race && this.ready.size === this.humanCount && this.sim.startRace()) this.ready.clear();
    this.broadcastRoster();
  }

  startRoyale(c: Client) {
    // Insertion order transfers hosting to the next human when the host leaves.
    if (this.clients.values().next().value !== c) return false;
    if (!this.sim.startRoyale()) return false;
    this.ready.clear();
    return true;
  }

  leave(c: Client) {
    if (!this.clients.has(c.id)) return;
    this.clients.delete(c.id);
    this.ready.delete(c.id);
    this.sim.removePlayer(c.id);
    if (this.cfg.race && this.humanCount === 1) {
      if (this.sim.phase === 'warmup' || (this.sim.phase === 'ended' && this.ready.size)) {
        this.sim.restart();
        this.ready.clear();
      }
    }
    if (this.cfg.race && this.ready.size === this.humanCount && this.sim.startRace()) this.ready.clear();
    c.room = null;
    if (this.clients.size === 0) {
      this.emptySince = Date.now();
      if (this.cfg.race || this.cfg.mode === 'royale') {
        this.sim.restart();
        this.pendingEvents.length = 0;
      }
    }
    this.balanceBots();
    this.broadcastRoster();
  }

  /** Keep the lobby at least `cfg.bots` strong by filling with bots. */
  private balanceBots() {
    if (this.cfg.mode === 'royale' && !this.sim.royaleLobby) return;
    const target = Math.min(this.cfg.bots, this.max);
    const players = [...this.sim.players.values()].filter((p) => !p.isDummy);
    const bots = players.filter((p) => p.isBot);
    if (players.length < target && players.length < this.max) for (let i = players.length; i < target; i++) this.sim.addBot();
    else if (players.length > target && bots.length) {
      let extra = players.length - target;
      for (const b of bots) { if (extra-- <= 0) break; this.sim.removePlayer(b.id); }
    }
  }

  tick() {
    const waiting = this.sim.royaleLobby;
    this.sim.step();
    if (!waiting && this.sim.royaleLobby) this.balanceBots();
    for (const e of this.sim.events) this.pendingEvents.push(e);
    // kills and phase changes go out at once, so the scoreboard keeps up with the kill feed
    if (++this.rosterT >= 60 || this.sim.events.some(e => e.t === EvType.Phase || e.t === EvType.Kill)) {
      this.rosterT = 0;
      this.broadcastRoster();
    }
    if (this.sim.tick % SNAPSHOT_EVERY === 0) {
      for (const c of this.clients.values()) {
        const p = this.sim.players.get(c.id);
        if (p) p.ping = Math.round(c.rtt);
        const snap = this.sim.snapshotFor(c.id, this.pendingEvents);
        const bytes = encodeSnapshot(this.writer, snap);
        if (c.ws.readyState === WebSocket.OPEN && c.ws.bufferedAmount < 256 * 1024) c.ws.send(bytes);
      }
      this.pendingEvents.length = 0;
    }
  }

  broadcastRoster() {
    const list = this.sim.roster();
    if (this.sim.royaleLobby || this.cfg.race) for (const p of list) p.ready = this.ready.has(p.id);
    const msg: ServerMsg = { t: 'roster', list };
    const s = JSON.stringify(msg);
    for (const c of this.clients.values()) if (c.ws.readyState === WebSocket.OPEN) c.ws.send(s);
  }

  /** Relay a (sanitised) chat line to everyone in the room. */
  chat(from: Client, text: string) {
    const p = this.sim.players.get(from.id);
    const s = JSON.stringify({ t: 'chat', id: from.id, name: from.name, text, team: p?.team ?? 0 } satisfies ServerMsg);
    for (const c of this.clients.values()) if (c.ws.readyState === WebSocket.OPEN) c.ws.send(s);
  }

  send(c: Client, m: ServerMsg) { if (c.ws.readyState === WebSocket.OPEN) c.ws.send(JSON.stringify(m)); }
}
