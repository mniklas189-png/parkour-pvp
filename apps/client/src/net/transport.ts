import { InputCmd, MatchConfig, RosterEntry, Snapshot, WeaponId, MapDef, GameSim } from '@vr/shared';

export interface Transport {
  readonly kind: 'local' | 'online';
  readonly map: MapDef;
  cfg: MatchConfig;
  localId: number;
  ping: number;
  roomCode?: string;
  /** Local transports expose the authoritative sim (used for nav debug & offline helpers). */
  sim?: GameSim;
  sendInput(cmd: InputCmd): void;
  setLoadout(l: [WeaponId, WeaponId]): void;
  /** Called every frame. */
  update(dt: number): void;
  close(): void;
  onSnapshot: (s: Snapshot) => void;
  onRoster: (r: RosterEntry[]) => void;
  onDisconnect: (reason: string) => void;
}
