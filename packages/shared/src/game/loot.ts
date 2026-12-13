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
  const slot = gunSlot(id);
  ws.slots[slot] = id;
  ws.mags[slot] = WEAPONS[id].mag;
  ws.active = slot;
  ws.switchT = WEAPONS[id].switchTime;
  ws.reload = ws.ads = ws.bloom = ws.shotIndex = ws.burstLeft = ws.fireQueued = 0;
}

const trace = newTrace(), zero = v3();
function reachDistance(world: World, pos: Vec3, c: Vec3) {
  const d = Math.hypot(pos.x-c.x, pos.y-c.y, pos.z-c.z);
  if (d > CHEST_REACH || Math.abs(pos.y-c.y)>1.65) return Infinity;
  world.trace(trace, v3(pos.x,pos.y+.95,pos.z), v3(c.x,c.y+.55,c.z), zero,zero,MASK_SHOT);
  return trace.fraction < 1 || trace.startSolid ? Infinity : d;
}

/** Both the prompt and server use the same distance and line-of-sight test. */
export function nearbyChest(world: World, pos: Vec3, chests: Vec3[], opened: number[]) {
  let closest = -1, range = CHEST_REACH;
  for (let i=0;i<chests.length;i++) {
    if (opened[i]) continue;
    const d = reachDistance(world,pos,chests[i]);
    if (d > range) continue;
    closest = i; range = d;
  }
  return closest;
}

export const MAX_SHIELD = 100;
export const CHEST_SHIELD = 50;
export const LOOT_TIERS = [
  { name: 'Common', color: '#d3dce9', bonus: 0 },
  { name: 'Uncommon', color: '#59f39a', bonus: 4 },
  { name: 'Rare', color: '#55b6ff', bonus: 8 },
  { name: 'Epic', color: '#cc80ff', bonus: 12 },
  { name: 'Legendary', color: '#ffb338', bonus: 16 },
] as const;
export type GunTiers = [number, number];
export interface LootGun { id: WeaponId; tier: number }
export interface LootDrop {
  owner: number;
  pos: Vec3;
  guns: LootGun[];
  kits: number;
  shield: number;
}
export interface LootState {
  opened: number[];
  drops: LootDrop[];
  tiers: GunTiers;
  shield: number;
  kits: number;
  cooldown: number;
}

export function rollTier(value = Math.random()) {
  return value < .4 ? 0 : value < .7 ? 1 : value < .88 ? 2 : value < .97 ? 3 : 4;
}

export function gunSlot(id: WeaponId) {
  return WEAPONS[id].slot === 'primary' ? 0 : 1;
}

export function dropTier(drop: LootDrop) {
  return drop.guns.reduce((tier, gun) => Math.max(tier, gun.tier), 0);
}

type Inventory = Pick<LootState, 'tiers' | 'kits' | 'shield'>;

export function upgrades(ws: WeaponState, tiers: GunTiers, gun: LootGun) {
  const slot = gunSlot(gun.id);
  return ws.slots[slot] === 'knife' || gun.tier > tiers[slot];
}

export function canLoot(ws: WeaponState, inventory: Inventory, drop: LootDrop) {
  return (drop.kits > 0 && inventory.kits < KIT_LIMIT)
    || (drop.shield > 0 && inventory.shield < MAX_SHIELD)
    || drop.guns.some(gun => upgrades(ws, inventory.tiers, gun));
}

// One interaction takes every upgrade that fits. The rest stays for other runners.
export function takeDrop(ws: WeaponState, inventory: Inventory, drop: LootDrop) {
  const kits = Math.min(drop.kits, KIT_LIMIT - inventory.kits);
  const shield = Math.min(drop.shield, MAX_SHIELD - inventory.shield);
  inventory.kits += kits;
  inventory.shield += shield;
  drop.kits -= kits;
  drop.shield -= shield;
  const gains = drop.guns.filter(g => upgrades(ws, inventory.tiers, g));
  drop.guns = drop.guns.filter(g => !gains.includes(g));
  // Equip the highest tier last so it's selected when both slots were empty.
  for (const gun of gains.sort((a,b) => a.tier-b.tier)) {
    equipLoot(ws, gun.id);
    inventory.tiers[gunSlot(gun.id)] = gun.tier;
  }
}

export function dropAt(world: World, owner: number, pos: Vec3, ws: WeaponState, inventory: Inventory): LootDrop | undefined {
  const guns: LootGun[] = [];
  for (const slot of [0,1] as const) {
    const id = ws.slots[slot];
    if (id !== 'knife') guns.push({ id, tier: inventory.tiers[slot] });
  }
  if (!guns.length && !inventory.kits && !inventory.shield) return;
  // Project airborne eliminations onto the surface below the runner.
  world.trace(trace, v3(pos.x,pos.y+.25,pos.z), v3(pos.x,pos.y-100,pos.z), zero,zero);
  if (trace.fraction >= 1 || trace.startSolid) return;
  return { owner, pos: {...trace.end}, guns, kits: inventory.kits, shield: inventory.shield };
}

export type LootTarget = { chest: number; drop?: LootDrop; noUpgrade?: boolean };
export function nearbyLoot(world: World, pos: Vec3, chests: Vec3[], opened: number[],
  drops: LootDrop[], ws: WeaponState, inventory: Inventory): LootTarget {
  let nearest: LootDrop | undefined, distance = Infinity, noUpgrade = false;
  for (const drop of drops) {
    const d = reachDistance(world, pos, drop.pos);
    if (d >= distance) continue;
    if (canLoot(ws,inventory,drop)) {
      nearest = drop;
      distance = d;
    } else noUpgrade = true;
  }
  if (nearest) return {chest:-1, drop:nearest};
  return {chest:nearbyChest(world,pos,chests,opened),noUpgrade};
}
