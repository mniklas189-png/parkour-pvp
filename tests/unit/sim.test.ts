import { describe, it, expect } from 'vitest';
import { GameSim, MAPS, COMBAT_MAPS, EvType } from '@vr/shared';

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
      for (const e of sim.events) if (e.t === EvType.Hit && sim.players.get(e.attacker)?.team === sim.players.get(e.victim)?.team) tk++;
    }
    expect(tk).toBe(0);
    expect(sim.teamScores[0] + sim.teamScores[1]).toBeGreaterThan(0);
  }, 60000);
});
