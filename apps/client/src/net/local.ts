import { cosmetics } from '../game/shop';
import { EvType, GameSim, InputCmd, MatchConfig, RosterEntry, Snapshot, WeaponId, MapDef } from '@vr/shared';
import { Transport } from './transport';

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
  private rosterT = 0;

  constructor(readonly map: MapDef, public cfg: MatchConfig, name: string, loadout: [WeaponId, WeaponId]) {
    this.sim = new GameSim(map, cfg);
    const me = this.sim.addPlayer(name, { loadout, cos: cosmetics() });
    this.localId = me.id;
    for (let i = 0; i < cfg.bots; i++) this.sim.addBot();
  }

  sendInput(cmd: InputCmd) {
    this.sim.pushInput(this.localId, cmd);
    this.sim.step();
    if (++this.rosterT >= 15 || this.sim.events.some(e => e.t === EvType.Phase)) { this.rosterT = 0; this.onRoster(this.sim.roster()); }
    this.onSnapshot(this.sim.snapshotFor(this.localId, this.sim.events.slice()));
  }

  setLoadout(l: [WeaponId, WeaponId]) { this.sim.setLoadout(this.localId, l); this.sim.setCosmetics(this.localId, cosmetics()); }
  update() {}
  close() {}
  restart() { this.sim.restart(); }
}
