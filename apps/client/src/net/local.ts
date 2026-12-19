import { cosmetics } from '../game/shop';
import { EvType, GameSim, LootChoice, InputCmd, MatchConfig, RosterEntry, Snapshot, WeaponId, MapDef, sanitizeChat } from '@vr/shared';
import { Transport, ChatLine } from './transport';
import { settings } from '../engine/settings';

/**
 * Offline transport: runs the authoritative GameSim in-process. The client uses the exact
 * same prediction/interpolation path as online play, with zero latency.
 */
export class LocalTransport implements Transport {
  readonly kind = 'local' as const;
  readonly sim: GameSim;
  localId: number;
  ping = 0;
  onSnapshot: (s: Snapshot) => void = () => {};
  onRoster: (r: RosterEntry[]) => void = () => {};
  onDisconnect: (reason: string) => void = () => {};
  onChat: (m: ChatLine) => void = () => {};
  private rosterT = 0;
  /** Offline bot chatter: short, friendly, rate-limited lines. */
  private botLines: { at: number; id: number; text: string }[] = [];
  private botQuietUntil = 0;
  private clock = 0;

  constructor(readonly map: MapDef, public cfg: MatchConfig, name: string, loadout: [WeaponId, WeaponId]) {
    this.sim = new GameSim(map, cfg);
    const me = this.sim.addPlayer(name, { loadout, cos: cosmetics() });
    this.localId = me.id;
    for (let i = 0; i < cfg.bots; i++) this.sim.addBot();
    if (cfg.mode === 'royale') this.sim.startRoyale();
  }

  chooseLoot(choice: LootChoice) { this.sim.chooseLoot(this.localId,choice); }
  sendInput(cmd: InputCmd) {
    this.sim.pushInput(this.localId, cmd);
    this.sim.step();
    if (++this.rosterT >= 15 || this.sim.events.some(e => e.t === EvType.Phase || e.t === EvType.Kill)) { this.rosterT = 0; this.onRoster(this.sim.roster()); }
    for (const e of this.sim.events) this.botReact(e);
    this.onSnapshot(this.sim.snapshotFor(this.localId, this.sim.events.slice()));
  }

  emote(e: number, fromSeq: number) { this.sim.emote(this.localId, e, fromSeq); }

  chat(text: string) {
    const t = sanitizeChat(text, settings.chatFilter);
    if (!t) return;
    const me = this.sim.players.get(this.localId);
    this.onChat({ id: this.localId, name: me?.name ?? 'You', text: t, team: me?.team ?? 0 });
    const low = t.toLowerCase();
    if (/\bg+g+\b|good game|wp\b|well played/.test(low)) this.botSay(['gg', 'gg wp', 'gg!', 'wp'], 2, 0.6);
    else if (/\b(hi|hey|hello|hallo|yo)\b/.test(low)) this.botSay(['hey', 'yo', 'hi o/', 'sup'], 1, 0.8);
    else if (/\b(nice|ns|nt)\b/.test(low)) this.botSay(['ty', 'thanks', ':)'], 1, 0.9);
  }

  private bots() { return [...this.sim.players.values()].filter((p) => p.isBot); }
  private botSay(lines: string[], count: number, delay: number, from?: number) {
    const bots = from !== undefined ? this.bots().filter((b) => b.id === from) : this.bots().sort(() => Math.random() - 0.5);
    for (const b of bots.slice(0, count)) this.botLines.push({ at: this.clock + delay + Math.random() * 1.2, id: b.id, text: lines[Math.floor(Math.random() * lines.length)] });
  }
  private botReact(e: Snapshot['events'][number]) {
    if (this.clock < this.botQuietUntil) return;
    if (e.t === EvType.Kill && e.killer !== e.victim) {
      const victim = this.sim.players.get(e.victim), killer = this.sim.players.get(e.killer);
      if (!victim || victim.isDummy) return;
      if (e.killer === this.localId && victim.isBot && Math.random() < (e.head ? 0.25 : 0.08)) { this.botSay(e.head ? ['nice shot', 'clean', 'ok that was a good one'] : ['nice', 'wow'], 1, 1.2, victim.id); this.botQuietUntil = this.clock + 6; }
      else if (e.victim === this.localId && killer?.isBot && Math.random() < 0.1) { this.botSay(['gotcha', 'too slow', 'run faster :)'], 1, 1, killer.id); this.botQuietUntil = this.clock + 8; }
    } else if (e.t === EvType.Phase && e.phase === 'ended') { this.botSay(['gg', 'gg wp', 'gg', 'good game'], 2, 1); this.botQuietUntil = this.clock + 4; }
  }

  setLoadout(l: [WeaponId, WeaponId]) { this.sim.setLoadout(this.localId, l); this.sim.setCosmetics(this.localId, cosmetics()); }
  update(dt: number) {
    this.clock += dt;
    for (let i = this.botLines.length - 1; i >= 0; i--) {
      const l = this.botLines[i];
      if (this.clock < l.at) continue;
      this.botLines.splice(i, 1);
      const b = this.sim.players.get(l.id);
      if (b) this.onChat({ id: b.id, name: b.name, text: l.text, team: b.team });
    }
  }
  close() {}
  restart() { this.sim.restart(); }
}
