import { describe, it, expect } from 'vitest';
import { GameSim, BTN, MAPS, COMBAT_MAPS, EvType } from '@vr/shared';

describe('bot matches (headless)', () => {
  for (const map of COMBAT_MAPS()) {
    it(`${map.id}: 8 bots play a 90s FFA with kills, movement and acceptable tick cost`, () => {
      const sim = new GameSim(map, { mode: 'ffa', mapId: map.id, scoreLimit: 999, timeLimit: 999, bots: 0, botSkill: 1 });
      for (let i = 0; i < 8; i++) sim.addBot();
      const start = new Map([...sim.players.values()].map((p) => [p.id, { ...p.mv.pos }]));
      let kills = 0, shots = 0, falls = 0;
      const t0 = performance.now();
      const ticks = 60 * 90;
      for (let i = 0; i < ticks; i++) {
        sim.step();
        for (const e of sim.events) {
          if (e.t === EvType.Kill) { kills++; if (e.killer === e.victim) falls++; }
          if (e.t === EvType.Shot) shots++;
        }
      }
      const ms = (performance.now() - t0) / ticks;
      let moved = 0;
      for (const p of sim.players.values()) { const s = start.get(p.id)!; if (Math.hypot(p.mv.pos.x - s.x, p.mv.pos.z - s.z) > 3 || p.deaths > 0) moved++; }
      console.log(`[${map.id}] kills=${kills} (falls ${falls}) shots=${shots} moved=${moved}/8 tick=${ms.toFixed(3)}ms`);
      expect(moved).toBeGreaterThanOrEqual(7);
      expect(shots).toBeGreaterThan(50);
      expect(kills - falls).toBeGreaterThan(3);
      expect(ms).toBeLessThan(4);
    }, 60000);
  }

  it('TDM assigns balanced teams and has no friendly fire', () => {
    const sim = new GameSim(MAPS.arena, { mode: 'tdm', mapId: 'arena', scoreLimit: 999, timeLimit: 999, bots: 0, botSkill: 2 });
    for (let i = 0; i < 8; i++) sim.addBot();
    const teams = [...sim.players.values()].map((p) => p.team);
    expect(teams.filter((t) => t === 0).length).toBe(4);
    let tk = 0;
    for (let i = 0; i < 60 * 40; i++) {
      sim.step();
      // Landing damage records the same player as attacker and victim.
      for (const e of sim.events) if (e.t === EvType.Hit && e.attacker !== e.victim && sim.players.get(e.attacker)?.team === sim.players.get(e.victim)?.team) tk++;
    }
    expect(tk).toBe(0);
    expect(sim.teamScores[0] + sim.teamScores[1]).toBeGreaterThan(0);
  }, 60000);
});

it('holding the trial reset key restarts only once per press', () => {
  const sim = new GameSim(MAPS.arena, { mode: 'trial', mapId: 'arena', scoreLimit: 0, timeLimit: 0, bots: 0, botSkill: 0 });
  const p = sim.addPlayer('Runner');
  let resets = 0;
  for (const [seq, buttons] of [0, BTN.USE, BTN.USE, BTN.USE, 0, BTN.USE].entries()) {
    sim.pushInput(p.id, { seq: seq + 1, viewTick: sim.tick, fwd: 0, right: 0, yaw: 0, pitch: 0, buttons });
    sim.step();
    resets += sim.events.filter(e => e.t === EvType.Trial && e.kind === 'reset').length;
  }
  expect(resets).toBe(2);
});

it('a Flux swing registers one close opponent once and respects solid walls', () => {
  function swing(z: number, targetZ: number) {
    const sim = new GameSim(MAPS.crucible, { mode: 'ffa', mapId: 'crucible', scoreLimit: 20, timeLimit: 300, bots: 0, botSkill: 0 });
    const runner = sim.addPlayer('Runner'), other = sim.addPlayer('Other');
    Object.assign(runner.mv.pos, { x: -9, y: 0, z });
    Object.assign(other.mv.pos, { x: -9, y: 0, z: targetZ });
    other.protectT = 0;
    for (let seq = 1; seq <= 22; seq++) {
      const buttons = seq === 1 ? BTN.MELEE : seq >= 18 ? BTN.FIRE | BTN.ADS | BTN.RELOAD : 0;
      sim.pushInput(runner.id, { seq, viewTick: sim.tick, fwd: 0, right: 0, yaw: 0, pitch: -.15, buttons });
      sim.step();
    }
    expect(runner.ws.active).toBe(2);
    expect(runner.ws.ads).toBe(0);
    expect(runner.ws.reload).toBe(0);
    expect(runner.ws.mags).toEqual([28, 15, 0]);
    expect(runner.shots).toBe(1);
    return runner.damage;
  }
  expect(swing(0, -1.5)).toBe(75);
  expect(swing(0, -3.5)).toBe(0);
  expect(swing(-5.6, -7.4)).toBe(0);
});
