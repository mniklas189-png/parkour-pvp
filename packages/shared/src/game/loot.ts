import { Vec3, v3 } from '../math/vec3';
import { World, newTrace, MASK_SHOT } from '../physics/world';
import { WeaponState, newWeaponState } from '../weapons/system';
import { PRIMARIES, SECONDARIES, WEAPONS, WeaponId } from '../weapons/defs';

export const CHEST_REACH = 2.8;
export const KIT_HEALTH = 60;
export const KIT_LIMIT = 3;

export function knifeOnly(): WeaponState {
  // A knife sentinel in either gun slot denotes an empty slot.
  const state = newWeaponState('knife', 'knife');
  state.active = 2;
  state.switchT = 0;
  return state;
}

export function rollLoot(ws: WeaponState): WeaponId {
  const primary = ws.slots[0] === 'knife', secondary = ws.slots[1] === 'knife';
  const pool = (primary !== secondary ? primary : Math.random() < .64) ? PRIMARIES : SECONDARIES;
  const choices = pool.filter(id => !ws.slots.includes(id));
  return choices[Math.floor(Math.random() * choices.length)];
}

export function equipLoot(ws: WeaponState, id: WeaponId) {
  const slot = WEAPONS[id].slot === 'primary' ? 0 : 1;
  ws.slots[slot] = id;
  ws.mags[slot] = WEAPONS[id].mag;
  ws.active = slot;
  ws.switchT = WEAPONS[id].switchTime;
  ws.reload = ws.ads = ws.bloom = ws.shotIndex = ws.burstLeft = ws.fireQueued = 0;
}

const trace = newTrace(), zero = v3();
/** Both the prompt and server use the same distance and line-of-sight test. */
export function nearbyChest(world: World, pos: Vec3, chests: Vec3[], opened: number[]) {
  let closest = -1, range = CHEST_REACH;
  for (let i=0;i<chests.length;i++) {
    if (opened[i]) continue;
    const c = chests[i];
    const d = Math.hypot(pos.x-c.x, pos.y-c.y, pos.z-c.z);
    if (d > range || Math.abs(pos.y-c.y)>1.65) continue;
    world.trace(trace, v3(pos.x,pos.y+.95,pos.z), v3(c.x,c.y+.55,c.z), zero,zero,MASK_SHOT);
    if (trace.fraction < 1 || trace.startSolid) continue;
    closest = i; range = d;
  }
  return closest;
}
