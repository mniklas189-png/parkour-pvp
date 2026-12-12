import { describe, it, expect } from 'vitest';
import {
  WEAPONS, WEAPON_IDS, shotDamage, HitZone, newWeaponState, tickWeapon, newPlayerMove, BTN, MAX_HEALTH, Shot, rayVsPlayer, v3, MoveState,
} from '@vr/shared';

const DT = 1 / 60;
function fireFor(id: 'kestrel' | 'wisp' | 'p9' | 'helix' | 'quasar', ticks: number, seed = 1) {
  const secondary = WEAPONS[id].slot === 'secondary';
  const ws = newWeaponState(secondary ? 'kestrel' : id, secondary ? id : 'p9');
  if (secondary) ws.active = 1;
  ws.switchT = 0;
  const mv = newPlayerMove(); mv.state = MoveState.Ground;
  const out: Shot[] = [];
  let prev = 0;
  for (let i = 0; i < ticks; i++) { const b = BTN.FIRE; tickWeapon(ws, mv, b, prev, DT, v3(0, 1.6, 0), seed, false, out); prev = b; }
  return { ws, out };
}

describe('weapons', () => {
  it('Helix releases a pair of pulses and Quasar emits a six-spark fan', () => {
    const pair = fireFor('helix', 12), fan = fireFor('quasar', 12);
    expect(pair.out.map(s => s.dirs.length)).toEqual([1,1]);
    expect(fan.out.map(s => s.dirs.length)).toEqual([6]);
    expect(pair.ws.mags[0]).toBe(18);
    expect(fan.ws.mags[1]).toBe(4);
  });

  it('every weapon has sane data', () => {
    for (const id of WEAPON_IDS) {
      const d = WEAPONS[id];
      if (d.slot === 'melee') expect(d.mag).toBe(0);
      else expect(d.mag).toBeGreaterThan(0);
      expect(d.interval).toBeGreaterThan(0.03);
      expect(d.recoil.length).toBeGreaterThan(0);
      expect(d.falloffEnd).toBeGreaterThanOrEqual(d.falloffStart);
    }
  });

  it('headshot multiplier and falloff apply', () => {
    const k = WEAPONS.kestrel;
    expect(shotDamage(k, 10, HitZone.Head)).toBeCloseTo(k.damage * k.headMul);
    expect(shotDamage(k, 10, HitZone.Legs)).toBeCloseTo(k.damage * k.legMul);
    expect(shotDamage(k, 1000, HitZone.Body)).toBeCloseTo(k.damage * k.falloffMin);
  });

  it('longbow one-shots on headshot at any range; no body one-shot', () => {
    const l = WEAPONS.longbow;
    expect(shotDamage(l, 150, HitZone.Head)).toBeGreaterThanOrEqual(MAX_HEALTH);
    expect(shotDamage(l, 5, HitZone.Body)).toBeLessThan(MAX_HEALTH);
  });

  it('full-auto respects fire rate and mag size, then reloads', () => {
    const { ws, out } = fireFor('kestrel', 60 * 3);
    expect(out.length).toBe(WEAPONS.kestrel.mag);
    expect(ws.reload > 0 || ws.mags[0] === WEAPONS.kestrel.mag).toBe(true);
    const { out: o2 } = fireFor('kestrel', 60);
    expect(o2.length).toBeGreaterThanOrEqual(9);
    expect(o2.length).toBeLessThanOrEqual(11);
  });

  it('semi-auto fires once per press', () => {
    const { out } = fireFor('p9', 60);
    expect(out.length).toBe(1);
  });

  it('spread & recoil are deterministic for the same seed', () => {
    const a = fireFor('wisp', 30, 42).out, b = fireFor('wisp', 30, 42).out;
    expect(a.map((s) => [s.dirs[0], s.kickPitch])).toEqual(b.map((s) => [s.dirs[0], s.kickPitch]));
    const c = fireFor('wisp', 30, 43).out;
    expect(c[3].dirs[0]).not.toEqual(a[3].dirs[0]);
  });

  it('hitboxes: head above body, crouch lowers head', () => {
    const o = v3(0, 1.64, 5), d = v3(0, 0, -1);
    expect(rayVsPlayer(o, d, 100, v3(0, 0, 0), false)?.zone).toBe(HitZone.Head);
    expect(rayVsPlayer(v3(0, 1.2, 5), d, 100, v3(0, 0, 0), false)?.zone).toBe(HitZone.Body);
    expect(rayVsPlayer(v3(0, 0.4, 5), d, 100, v3(0, 0, 0), false)?.zone).toBe(HitZone.Legs);
    expect(rayVsPlayer(o, d, 100, v3(0, 0, 0), true)).toBeNull();
    expect(rayVsPlayer(v3(1, 1.6, 5), d, 100, v3(0, 0, 0), false)).toBeNull();
  });

  it('prints a TTK table', () => {
    const rows: string[] = [];
    for (const id of WEAPON_IDS) {
      const d = WEAPONS[id];
      if (d.slot === 'melee') { rows.push(d.name + '    melee'); continue; }
      const per = (dist: number) => shotDamage(d, dist, HitZone.Body) * d.pellets * (d.pellets > 1 ? 0.8 : 1);
      const ttk = (dist: number) => {
        const shots = Math.ceil(MAX_HEALTH / per(dist));
        if (d.burstCount) { const bursts = Math.ceil(shots / d.burstCount); return (bursts - 1) * d.interval + ((shots - 1) % d.burstCount) * (d.burstInterval ?? 0); }
        return (shots - 1) * d.interval;
      };
      rows.push(`${d.name.padEnd(12)} 10m ${ttk(10).toFixed(2)}s  30m ${ttk(30).toFixed(2)}s  60m ${ttk(60).toFixed(2)}s`);
    }
    console.log('TTK (body, 150hp)\n' + rows.join('\n'));
    expect(rows.length).toBe(WEAPON_IDS.length);
  });
});
