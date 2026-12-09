import { World, BrushDef, newPlayerMove, PlayerMove, movePlayer, MoveInput, MOVE } from '../src';

export const DT = 1 / MOVE.tickRate;
export const floor = (size = 200): BrushDef => ({ p: [0, -1, 0], s: [size, 1, size], mat: 'concrete' });
export const box = (x: number, y: number, z: number, w: number, h: number, d: number, extra: Partial<BrushDef> = {}): BrushDef =>
  ({ p: [x, y, z], s: [w, h, d], mat: 'concrete', ...extra });

export function spawn(world: World, x = 0, y = 0, z = 0, yaw = 0): PlayerMove {
  const s = newPlayerMove();
  s.pos.x = x; s.pos.y = y; s.pos.z = z; s.yaw = yaw;
  // settle onto ground
  for (let i = 0; i < 10; i++) movePlayer(world, s, inp(), DT);
  return s;
}

export function inp(fwd = 0, right = 0, buttons = 0, yaw = 0, pitch = 0): MoveInput { return { fwd, right, buttons, yaw, pitch }; }

export function run(world: World, s: PlayerMove, ticks: number, f: (i: number) => MoveInput, onTick?: (i: number) => void) {
  for (let i = 0; i < ticks; i++) { movePlayer(world, s, f(i), DT); onTick?.(i); }
}
export const hspeed = (s: PlayerMove) => Math.hypot(s.vel.x, s.vel.z);
