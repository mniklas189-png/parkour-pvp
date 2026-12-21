import { describe, expect, it } from 'vitest';
import { BTN, EvType, GameSim, MAPS, MAX_BOOST, MEV, MOVE } from '@vr/shared';
import { sanitizeCfg } from '../../apps/server/src/room';

function runner(mapId: string) {
  const map = MAPS[mapId];
  const sim = new GameSim(map, { mode: 'trial', mapId, bots: 0, botSkill: 1, scoreLimit: 0, timeLimit: 0 });
  const p = sim.addPlayer('Runner');
  function step(buttons = 0, fwd = 0, yaw = p.mv.yaw) {
    sim.pushInput(p.id, { seq: sim.tick + 1, viewTick: sim.tick, fwd, right: 0, buttons, yaw, pitch: 0 });
    sim.step();
    return sim.events.find(e => e.t === EvType.Trial);
  }
  return { sim, p, step, trial: map.trial! };
}

// Recorded lines expressed as approach points, so these exercise the real movement controller
// including air control, jump pads and gate bounds. No teleports or velocity overrides.
describe('medal runs', () => {
  it.each([
    ['slipstream', false, MEV.PAD | MEV.SLIDE_START],
    ['switchback', false, MEV.WALLRUN_START | MEV.SLIDE_START],
    ['switchback', true, MEV.JUMP | MEV.SLIDE_START],
    ['apogee', false, MEV.DOUBLE_JUMP | MEV.PAD],
  ] as const)('%s (stepping stones = %s) has a continuous gold line', (id, stones, required) => {
    const { sim, p, step, trial } = runner(id);
    const pressed = new Set<string>();
    const gates: number[] = [];
    let moves = 0;
    for (let i = 0; i < trial.gold * MOVE.tickRate + 10; i++) {
      const { x, z } = p.mv.pos, n = p.trial.next;
      let yaw = 0, buttons: number = BTN.SPRINT;
      const aim = (tx: number, tz: number) => { yaw = Math.atan2(x - tx, z - tz); };
      const jump = (key: string) => {
        if (!pressed.has(key)) { buttons |= BTN.JUMP; pressed.add(key); }
      };
      if (id === 'slipstream') {
        if (z < 48.8) jump('rail');
        if (z < 33.4 && z > 27.8) buttons |= BTN.CROUCH;
        if (z < 15.5) jump('gap');
        if (z < -35.2) jump('rail2');
        if (z < -53.2) jump('gap2');
      } else if (id === 'switchback') {
        if (n < 2 && stones) {
          if (z > 11) aim(-23, 10);
          if (z < 10.5) jump('step1');
          if (z < 1.6) jump('step2');
        } else if (n < 2) {
          if (z > 12) aim(-28.19, 11.9);
          if (z < 12) jump('wall');
        } else if (n === 2) aim(-26, -35);
        else if (n < 5) {
          yaw = -Math.PI / 2;
          if (x > -18.4 && x < -12.4) buttons |= BTN.CROUCH;
          if (x > -2.5) jump('gap');
        } else if (n === 5 && stones) {
          if (z < -20) aim(20, -19.9); else yaw = Math.PI;
          if (z > -19.6) jump('step3');
          if (z > -10.1) jump('step4');
        } else if (n === 5) {
          if (z < -21) aim(25.2, -20.9); else yaw = Math.PI;
          if (z > -21) jump('wall2');
        } else if (n === 6) {
          aim(22, 25);
          if (z > 5.3) jump('rail');
        } else {
          aim(5, 34);
          if (z > 24) jump('cut');
        }
      } else {
        if (n < 4) {
          if (z < 35.6) jump('gap');
          if (z < 9.3) jump('jump');
          if (z < 4.4) jump('double');
          if (z < -16) aim(-16, -33);
        } else if (n === 4) {
          yaw = -Math.PI / 2;
          if (x > -6.7) jump('jump2');
          if (x > -1.7) jump('double2');
        } else if (n === 5) aim(23, -10);
        else if (n === 6) {
          aim(17, 17);
          if (z > -5.9) jump('drift');
        } else {
          yaw = Math.PI;
          if (z > 19) aim(0, 39);
        }
      }
      const e = step(buttons, 1, yaw);
      moves |= p.mv.events;
      if (!e || e.t !== EvType.Trial || e.kind === 'start') continue;
      expect(['cp', 'finish']).toContain(e.kind);
      gates.push(e.index);
      if (e.kind === 'finish') break;
      expect(p.trial.boost).toBe(Math.min(MAX_BOOST, gates.length));
    }
    expect(gates).toEqual(trial.checkpoints.map((_, i) => i));
    expect(moves & required).toBe(required);
    if (stones) expect(moves & MEV.WALLRUN_START).toBe(0);
    expect(p.trial.splits.at(-1)).toBeLessThanOrEqual(trial.gold);
    expect(p.trial.splits.at(-1)).toBe((sim.tick - p.trial.startTick) / MOVE.tickRate);
    expect(p.trial.active).toBe(false);
    expect(step(BTN.SPRINT, 1)).toBeUndefined();
    expect(step(BTN.USE)).toMatchObject({ kind: 'reset' });
    expect(p.trial).toMatchObject({ active: false, boost: 0, next: 0, splits: [], recoveries: 0 });
  });
});

describe('trial recovery', () => {
  it('catches tight racing lines before the turn on Switchback and Apogee', () => {
    for (const [id, gate, x, z] of [
      ['switchback', 3, -22, -26.5], // crest of the ramp, right side
      ['switchback', 5, 17, -26],   // inside line towards the stepping stone
      ['apogee', 4, -13, -30],      // landing on the launch deck
      ['apogee', 5, 12, -28],
      ['apogee', 6, 15, -12],
    ] as const) {
      const { p, step, trial } = runner(id);
      p.trial.active = true;
      p.trial.next = gate - 1;
      p.mv.pos = { x, y:trial.checkpoints[gate - 1].p[1], z };
      expect(step()).toMatchObject({kind:'cp', index:gate - 1});
    }
  });

  it('keeps dedicated courses out of multiplayer combat rotation', () => {
    for (const course of Object.values(MAPS).filter(m => m.trial?.difficulty)) {
      for (const mode of ['trial', 'ffa', 'tdm', 'duel', 'royale'] as const) {
        const cfg = sanitizeCfg({mode, mapId: course.id});
        expect(cfg.mapId).not.toBe(course.id);
        expect(MAPS[cfg.mapId].modes).toContain(cfg.mode);
      }
    }
  });

  for (const map of Object.values(MAPS).filter(m => m.trial?.difficulty)) {
    it(map.id + ' can return safely to every gate without discarding elapsed time', () => {
      const { p, step, trial, sim } = runner(map.id);
      for (let i = 0; i < trial.checkpoints.length - 1; i++) {
        const [x,y,z] = trial.checkpoints[i].p;
        p.mv.pos = { x, y, z };
        step(BTN.SPRINT, 1);
        const start = p.trial.startTick;
        expect(p.trial.next).toBe(i + 1);
        if (i % 2) p.mv.pos.y = map.killY - 5;
        expect(step(i % 2 ? 0 : BTN.HEAL)).toMatchObject({ kind: 'recover', index: i });
        for (let t = 0; t < 30; t++) step(i % 2 ? 0 : BTN.HEAL);
        expect(p.trial).toMatchObject({ boost: 0, next: i + 1, startTick: start, recoveries: i + 1, active: true });
        expect(p.trial.splits).toHaveLength(i + 1);
        expect((sim.tick - start) / MOVE.tickRate).toBeGreaterThan(p.trial.splits[i]);
        expect(p.mv.pos.y).toBeCloseTo(y);
        expect(p.mv.pos.x).toBeCloseTo(x);
        expect(p.mv.pos.z).toBeCloseTo(z);
      }
    });
  }

  it('slow gates break the chain, falls before gate one reset to the start', () => {
    const { p, step } = runner('slipstream');
    p.mv.pos.y = -10;
    expect(step()).toMatchObject({ kind: 'reset' });
    for (let i = 0; i < 60; i++) step(BTN.SPRINT, 1);
    expect(p.trial.boost).toBe(1);
    p.mv.pos.z = 38;
    p.mv.vel.z = 0;
    expect(step()).toMatchObject({ kind: 'cp', index: 1 });
    expect(p.trial.boost).toBe(0);
  });

  it('classic courses keep their loadout, crossing pose and unboosted physics', () => {
    const { p, step } = runner('orbit');
    expect(p.ws.slots[0]).not.toBe('knife');
    p.mv.pos = { x: -3, y: 10, z: 2 };
    p.mv.vel.x = 9;
    step(BTN.SPRINT, 1);
    expect(p.trial.boost).toBe(0);
    const pos = { ...p.mv.pos }, vel = { ...p.mv.vel };
    step();
    expect(step(BTN.HEAL)).toMatchObject({ kind: 'recover' });
    expect(p.mv.pos).toEqual(pos);
    expect(p.mv.vel).toEqual(vel);
  });
});

// Timed approaches in metres. Only movement inputs are supplied, including after a gate reset.
describe('challenge courses', () => {
  function run(id: string, rightBridge = false, recoverAt = 0) {
    const { p, trial, step } = runner(id);
    const pressed = new Set<number>();
    let moves = 0, kicks = 0;
    for (let i=0; i<trial.silver * MOVE.tickRate; i++) {
      const {x,z} = p.mv.pos, n = p.trial.next;
      let yaw = 0, buttons: number = BTN.SPRINT;
      const aim = (tx:number, tz:number) => { yaw = Math.atan2(x-tx,z-tz); };
      function jump(...points:number[]) {
        for (const at of points) if (z < at && !pressed.has(at)) {
          buttons |= BTN.JUMP;
          pressed.add(at);
        }
      }
      if (id === 'cloudbreak') {
        if (n === 1 && z < 70) aim(0,50);
        if (n === 2 && z < 37) aim(10,17);
        if (n === 3 && z > -7) aim(6,-8);
        if (n === 4 && z > -17) aim(4,-18);
        if (z < -18 && z >= -40) aim(4,-42);
        jump(11,1,-10,-20);
        if (z < -30 && z > -35) buttons |= BTN.CROUCH;
      } else if (id === 'foundry') {
        jump(76.2,7,2.4,-51.8,-77,-82,-100.8);
        if ((z < 64 && z > 59) || (z < -65 && z > -70)) buttons |= BTN.CROUCH;
        if (z < 56 && z >= 47) aim(3.6,46.6);
        if (z < 47 && z >= 35) aim(-3.6,34.8);
        if (z < 35 && z >= 23) aim(4.1,22.8);
        if (z < 23 && z > 9) aim(0,8);
        if (z < -10 && z > -21) aim(rightBridge ? 3 : -3,-21.5);
        if (z < -21 && z > -38) aim(rightBridge ? 3 : -3,-39);
        if (!rightBridge) jump(-25.8);
        else if (z < -26 && z > -31) buttons |= BTN.CROUCH;
        if (z < -38 && z > -49) aim(0,-50);
      } else {
        jump(86,74,52,40,17,13,7.2,3,-2.7,-6,-56,-61,-75.8,-97.8,-107.5,-113);
        if (z < 67 && z > 54) aim(-1,53);
        if (z < 33 && z > 22) aim(-5,21);
        if (z < 22 && z > 10) aim(-3,9);
        if (z < 10 && z > 0) aim(-6,-1);
        if (z < 0 && z > -15) aim(-4,-16);
        if (z < -15 && z > -22) aim(-4,-23);
        if ((z < -45 && z > -50) || (z < -87 && z > -92)) buttons |= BTN.CROUCH;
      }
      if (recoverAt && n === recoverAt && !p.trial.recoveries) buttons = BTN.HEAL;
      const e = step(buttons, 1, yaw);
      moves |= p.mv.events;
      if (p.mv.events & MEV.WALLJUMP) kicks++;
      if (e?.t === EvType.Trial && e.kind === 'finish') break;
    }
    expect(p.trial.next).toBe(trial.checkpoints.length);
    expect(p.trial.recoveries).toBe(recoverAt ? 1 : 0);
    expect(p.trial.splits.at(-1)).toBeLessThanOrEqual(recoverAt ? trial.silver : trial.gold);
    return { moves, kicks };
  }

  it('links all four flight hoops and the hangar slide', () => {
    const {moves} = run('cloudbreak');
    expect(moves & MEV.PAD).toBeTruthy();
    expect(moves & MEV.SLIDE_START).toBeTruthy();
  });

  it.each([true,false])('both Foundry bridges allow gold (right = %s)', right => {
    expect(run('foundry',right).moves & MEV.DOUBLE_JUMP).toBeTruthy();
  });

  it('connects both wall kicks and the final precision gap', () => {
    expect(run('deadlock').kicks).toBe(2);
  });

  it.each(['cloudbreak','foundry','deadlock'])('%s can be completed from every unboosted recovery', id => {
    for (let i=1; i<MAPS[id].trial!.checkpoints.length; i++) run(id,false,i);
  });

  it.each(['cloudbreak','foundry'])('%s penalizes a missed obstacle and retains the earned gate', id => {
    const { p, step, trial } = runner(id);
    for (let i=0; i<65; i++) step(BTN.SPRINT,1);
    expect(p.trial.next).toBe(1);
    const start = p.trial.startTick;
    if (trial.hoops) {
      const hoop = trial.hoops[0];
      p.mv.pos = {x:hoop.x+hoop.radius+1, y:hoop.y, z:hoop.z+.05};
    }
    for (let i=0; i<64 && !p.trial.recoveries; i++) step(BTN.SPRINT,1);
    expect(p.trial).toMatchObject({next:1, boost:0, recoveries:1, startTick:start, active:true});
    expect(p.mv.pos.z).toBe(trial.checkpoints[0].p[2]);
  });
});
