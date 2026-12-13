import { Vec3, v3, clamp, lenXZ, DEG, rng, hash2 } from '../math/vec3';
import { MOVE } from '../movement/config';
import { BTN, MoveState, PlayerMove } from '../movement/types';
import { WEAPONS, WeaponDef, WeaponId } from './defs';

export interface WeaponState {
  slots: [WeaponId, WeaponId, 'knife'];
  mags: [number, number, number];
  active: 0 | 1 | 2;
  cooldown: number;
  /** Remaining reload time; 0 when not reloading. */
  reload: number;
  switchT: number;
  burstLeft: number;
  shotIndex: number;
  bloom: number;
  ads: number;
  shotCounter: number;
  sinceShot: number;
  /** Fire pressed shortly before the weapon was ready (semi-auto input buffering). */
  fireQueued: number;
}

export interface Shot {
  weapon: WeaponId;
  origin: Vec3;
  dirs: Vec3[];
  /** Recoil kick to apply to the view (degrees). */
  kickPitch: number;
  kickYaw: number;
  seed: number;
}

export function newWeaponState(primary: WeaponId, secondary: WeaponId): WeaponState {
  return {
    slots: [primary, secondary, 'knife'], mags: [WEAPONS[primary].mag, WEAPONS[secondary].mag, 0], active: 0,
    cooldown: 0, reload: 0, switchT: WEAPONS[primary].switchTime * 0.5, burstLeft: 0, shotIndex: 0, bloom: 0, ads: 0,
    shotCounter: 0, sinceShot: 10, fireQueued: 0,
  };
}

export function copyWeaponState(o: WeaponState, a: WeaponState): WeaponState {
  o.slots[0] = a.slots[0]; o.slots[1] = a.slots[1]; o.mags[0] = a.mags[0]; o.mags[1] = a.mags[1];
  o.active = a.active; o.cooldown = a.cooldown; o.reload = a.reload; o.switchT = a.switchT; o.burstLeft = a.burstLeft;
  o.shotIndex = a.shotIndex; o.bloom = a.bloom; o.ads = a.ads; o.shotCounter = a.shotCounter; o.sinceShot = a.sinceShot;
  o.fireQueued = a.fireQueued;
  return o;
}

export function nextSlot(ws: WeaponState, start: number, step: number) {
  let slot = start;
  for (let i=0;i<3;i++) {
    slot = (slot + step + 3) % 3;
    if (slot === 2 || ws.slots[slot] !== 'knife') break;
  }
  return slot as WeaponState['active'];
}

export const activeDef = (ws: WeaponState): WeaponDef => WEAPONS[ws.slots[ws.active]];

/** Current spread cone half-angle in degrees. */
export function currentSpread(ws: WeaponState, mv: PlayerMove): number {
  const d = activeDef(ws).spread;
  const a = ws.ads;
  const adsMul = 1 + (d.adsMoveMul - 1) * a;
  let s = d.hip + (d.ads - d.hip) * a;
  const hs = clamp(lenXZ(mv.vel) / MOVE.sprintSpeed, 0, 1.3);
  if (mv.state === MoveState.Slide) s += d.slide * adsMul;
  else if (mv.state === MoveState.Air) s += (d.air + d.move * Math.min(hs, 1)) * adsMul;
  else if (mv.state === MoveState.WallRun) s += (d.air * 0.5) * adsMul;
  else s += d.move * hs * adsMul;
  if (mv.crouched && mv.state === MoveState.Ground) s *= 0.85;
  return s + ws.bloom;
}

function startReload(ws: WeaponState) {
  const d = activeDef(ws);
  if (ws.mags[ws.active] >= d.mag || ws.reload > 0) return;
  ws.reload = d.perShell ? (ws.mags[ws.active] === 0 ? d.reloadEmpty : d.reload) : ws.mags[ws.active] === 0 ? d.reloadEmpty : d.reload;
  ws.ads = Math.min(ws.ads, 0.0);
  ws.burstLeft = 0;
}

const tmpR = v3(), tmpU = v3(), tmpF = v3();

/**
 * Advance weapon logic by one tick. Pushes fired shots into `out`.
 * Deterministic given (state, inputs, playerSeed).
 */
export function tickWeapon(
  ws: WeaponState, mv: PlayerMove, buttons: number, prevButtons: number, dt: number,
  eye: Vec3, playerSeed: number, infiniteAmmo: boolean, out: Shot[],
) {
  const pressed = buttons & ~prevButtons;
  // weapon switching
  let want: WeaponState['active'] | -1 = -1;
  if (pressed & BTN.SWAP) want = nextSlot(ws, ws.active, 1);
  if (pressed & BTN.SLOT1) want = 0;
  if (pressed & BTN.SLOT2) want = 1;
  if (pressed & BTN.MELEE) want = 2;
  if (want !== -1 && want !== ws.active && (want === 2 || ws.slots[want] !== 'knife')) {
    ws.active = want;
    ws.switchT = WEAPONS[ws.slots[want]].switchTime;
    ws.reload = 0; ws.burstLeft = 0; ws.ads = 0; ws.bloom = 0; ws.shotIndex = 0; ws.fireQueued = 0;
  }
  const d = activeDef(ws);
  ws.switchT = Math.max(0, ws.switchT - dt);
  // keep sub-tick remainder (can go slightly negative) so fire rates aren't quantized to the tick rate
  ws.cooldown = Math.max(-dt, ws.cooldown - dt);
  ws.sinceShot += dt;
  ws.bloom = Math.max(0, ws.bloom - d.spread.bloomDecay * dt * (ws.sinceShot > d.interval ? 1 : 0.25));
  ws.fireQueued = Math.max(0, ws.fireQueued - dt);
  if (ws.sinceShot > d.interval + 0.15 && ws.burstLeft === 0) ws.shotIndex = 0;

  // A slash tests the centre first, then the two edges of the arc. Only one target can register.
  if (d.slot === 'melee') {
    if ((buttons & BTN.FIRE) && ws.cooldown <= 0 && ws.switchT <= 0 && mv.state !== MoveState.Mantle) {
      ws.cooldown += d.interval;
      ws.sinceShot = 0;
      const cp = Math.cos(mv.pitch);
      const dirs = [0, -.2, .2].map(a => v3(-Math.sin(mv.yaw + a) * cp, Math.sin(mv.pitch), -Math.cos(mv.yaw + a) * cp));
      out.push({ weapon: d.id, origin: { ...eye }, dirs, kickPitch: 0, kickYaw: 0, seed: hash2(playerSeed, ws.shotCounter++) });
    }
    return;
  }

  // reload progress
  if (ws.reload > 0) {
    ws.reload -= dt;
    if (d.perShell && (pressed & BTN.FIRE) && ws.mags[ws.active] > 0) { ws.reload = 0; }
    else if (ws.reload <= 0) {
      if (d.perShell) {
        ws.mags[ws.active]++;
        ws.reload = ws.mags[ws.active] < d.mag ? d.perShell : 0;
      } else {
        ws.mags[ws.active] = d.mag;
        ws.reload = 0;
      }
    }
  }
  if ((pressed & BTN.RELOAD) && ws.switchT <= 0) startReload(ws);

  // ADS
  const wantAds = (buttons & BTN.ADS) !== 0 && ws.switchT <= 0 && ws.reload <= 0 && mv.state !== MoveState.Mantle;
  ws.ads = clamp(ws.ads + (wantAds ? 1 : -1.4) * (dt / d.adsTime), 0, 1);

  // triggers
  if (pressed & BTN.FIRE) ws.fireQueued = 0.12;
  let trigger = false;
  if (d.mode === 'auto') trigger = (buttons & BTN.FIRE) !== 0;
  else if (d.mode === 'burst') {
    if (ws.burstLeft === 0 && ws.fireQueued > 0 && ws.cooldown <= 1e-6) ws.burstLeft = d.burstCount ?? 3, ws.fireQueued = 0;
    trigger = ws.burstLeft > 0;
  } else trigger = ws.fireQueued > 0;

  const canFire = ws.switchT <= 0 && ws.cooldown <= 1e-6 && ws.reload <= 0 && mv.state !== MoveState.Mantle;
  if (!trigger || !canFire) {
    if (trigger && ws.mags[ws.active] === 0 && ws.reload <= 0 && ws.switchT <= 0) startReload(ws);
    return;
  }
  if (ws.mags[ws.active] <= 0) { startReload(ws); ws.burstLeft = 0; return; }

  // FIRE
  if (!infiniteAmmo) ws.mags[ws.active]--;
  ws.fireQueued = 0;
  if (d.mode === 'burst') {
    ws.burstLeft--;
    ws.cooldown += ws.burstLeft > 0 ? (d.burstInterval ?? 0.06) : d.interval;
    if (ws.mags[ws.active] === 0) ws.burstLeft = 0;
  } else ws.cooldown += d.interval;

  const spread = currentSpread(ws, mv) * DEG;
  const seed = hash2(playerSeed, ws.shotCounter++);
  const r = rng(seed);
  // basis from view
  const cp = Math.cos(mv.pitch), sp = Math.sin(mv.pitch), cy = Math.cos(mv.yaw), sy = Math.sin(mv.yaw);
  tmpF.x = -sy * cp; tmpF.y = sp; tmpF.z = -cy * cp;
  tmpR.x = cy; tmpR.y = 0; tmpR.z = -sy;
  tmpU.x = sy * sp; tmpU.y = cp; tmpU.z = cy * sp; // up = right x forward
  const dirs: Vec3[] = [];
  const addDir = (ox: number, oy: number) => {
    const tx = Math.tan(ox), ty = Math.tan(oy);
    const x = tmpF.x + tmpR.x * tx + tmpU.x * ty, y = tmpF.y + tmpR.y * tx + tmpU.y * ty, z = tmpF.z + tmpR.z * tx + tmpU.z * ty;
    const l = Math.hypot(x, y, z);
    dirs.push({ x: x / l, y: y / l, z: z / l });
  };
  if (d.pellets > 1) {
    addDir((r() - 0.5) * spread * 0.1, (r() - 0.5) * spread * 0.1);
    const rot = r() * Math.PI * 2;
    for (let i = 1; i < d.pellets; i++) {
      const ring = i % 2 === 0 ? 1 : 0.55;
      const a = rot + (i / (d.pellets - 1)) * Math.PI * 2;
      const rad = spread * ring * (0.85 + r() * 0.3);
      addDir(Math.cos(a) * rad, Math.sin(a) * rad);
    }
  } else {
    const rad = spread * Math.sqrt(r());
    const a = r() * Math.PI * 2;
    addDir(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  // recoil
  const pat = d.recoil;
  const idx = ws.shotIndex < pat.length ? ws.shotIndex : pat.length - 4 + ((ws.shotIndex - pat.length) % Math.min(4, pat.length));
  const k = pat[Math.max(0, Math.min(pat.length - 1, idx))];
  const adsMul = 1 + (d.adsRecoilMul - 1) * ws.ads;
  const kickPitch = (k[0] + (r() - 0.5) * d.recoilRandom) * adsMul;
  const kickYaw = (k[1] + (r() - 0.5) * d.recoilRandom * 2) * adsMul;
  ws.shotIndex++;
  ws.sinceShot = 0;
  ws.bloom = Math.min(d.spread.bloomMax, ws.bloom + d.spread.bloom);
  out.push({ weapon: d.id, origin: { x: eye.x, y: eye.y, z: eye.z }, dirs, kickPitch, kickYaw, seed });
  if (ws.mags[ws.active] === 0 && !infiniteAmmo) ws.burstLeft = 0;
}

/** Damage after distance falloff and hit-zone multiplier. */
export function shotDamage(d: WeaponDef, distance: number, zone: HitZone): number {
  const t = clamp((distance - d.falloffStart) / Math.max(0.001, d.falloffEnd - d.falloffStart), 0, 1);
  const fall = 1 + (d.falloffMin - 1) * t;
  const mul = zone === HitZone.Head ? d.headMul : zone === HitZone.Legs ? d.legMul : 1;
  return d.damage * fall * mul;
}

export const enum HitZone { None = 0, Body = 1, Head = 2, Legs = 3 }
