import { LootChoice, InputCmd, MatchConfig, RosterEntry, Snapshot, WeaponId, MapDef, GameSim } from '@vr/shared';

export interface Transport {
  readonly kind: 'local' | 'online';
  readonly map: MapDef;
  cfg: MatchConfig;
  localId: number;
  ping: number;
  roomCode?: string;
  /** Local transports expose the authoritative sim (used for nav debug & offline helpers). */
  sim?: GameSim;
  isPublic?: boolean;
  setReady?(value: boolean): void;
  startRoyale?(): void;
  chooseLoot(choice: LootChoice): void;
  sendInput(cmd: InputCmd): void;
  setLoadout(l: [WeaponId, WeaponId]): void;
  /** Called every frame. */
  update(dt: number): void;
  close(): void;
  onSnapshot: (s: Snapshot) => void;
  onRoster: (r: RosterEntry[]) => void;
  onDisconnect: (reason: string) => void;
  /** Play an emote starting with input command `fromSeq` (validated by the authority). */
  emote(e: number, fromSeq: number): void;
  /** Send a chat line. */
  chat(text: string): void;
  onChat: (m: ChatLine) => void;
}

/** id -1 = system message. */
export interface ChatLine { id: number; name: string; text: string; team: number }
