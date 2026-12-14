import { describe, expect, it } from 'vitest';
import {
  GameSim, MAPS, BTN, EvType, TICK_RATE, inputFrozen, Reader, Writer, encodeSnapshot, decodeSnapshot, PlayerEntity,
  BREACH_COUNTDOWN, BREACH_ROUND_PAUSE, BREACH_ROUND_TIME, BREACH_FUSE, BREACH_PLANT_TIME, BREACH_DEFUSE_TIME, BREACH_ROUNDS,
} from '@vr/shared';
import { sanitizeCfg } from '../../apps/server/src/room';

const cfg = { mode: 'breach' as const, mapId: 'urban', scoreLimit: BREACH_ROUNDS, timeLimit: 0, bots: 0, botSkill: 1 as const };
const seqs = new Map<number, number>();

/** Step the sim `seconds`, feeding every player an idle command (plus `use` holders pressing USE). */
function run(sim: GameSim, seconds: number, use: PlayerEntity[] = []) {
  for (let i = 0; i < Math.round(seconds * TICK_RATE); i++) {
    for (const p of sim.players.values()) {
      const seq = (seqs.get(p.id) ?? 0) + 1;
      seqs.set(p.id, seq);
      sim.pushInput(p.id, { seq, viewTick: sim.tick, fwd: 0, right: 0, buttons: use.includes(p) ? BTN.USE : 0, yaw: p.mv.yaw, pitch: 0 });
    }
    sim.step();
    if (sim.phase === 'ended') return;
  }
}

function put(p: PlayerEntity, x: number, y: number, z: number) {
  p.mv.pos.x = x; p.mv.pos.y = y; p.mv.pos.z = z;
  p.mv.vel.x = p.mv.vel.y = p.mv.vel.z = 0;
}

/** Two per side, round live. Team 0 attacks first. */
function game() {
  seqs.clear();
  const sim = new GameSim(MAPS.urban, cfg);
  const [a1, d1, a2, d2] = ['A1', 'D1', 'A2', 'D2'].map((n) => sim.addPlayer(n));
  expect([a1.team, a2.team, d1.team, d2.team]).toEqual([0, 0, 1, 1]);
  run(sim, BREACH_COUNTDOWN + 0.1);
  expect(sim.phase).toBe('live');
  return { sim, a1, a2, d1, d2 };
}

/** Let the post-round pause and countdown run out. */
const nextRound = (sim: GameSim) => run(sim, BREACH_ROUND_PAUSE + BREACH_COUNTDOWN + 0.1);

describe('Breach', () => {
  it('is an allowed server mode that keeps its round limit', () => {
    const c = sanitizeCfg({ mode: 'breach', mapId: 'urban', bots: 9 });
    expect(c.mode).toBe('breach');
    expect(c.mapId).toBe('urban');
    expect(c.scoreLimit).toBe(BREACH_ROUNDS);
  });

  it('waits for both sides, then freezes everyone at their side spawns for the countdown', () => {
    seqs.clear();
    const sim = new GameSim(MAPS.urban, cfg);
    const a = sim.addPlayer('Solo');
    run(sim, 1);
    expect(sim.phase).toBe('warmup');
    expect(sim.roundT).toBe(0);
    const d = sim.addPlayer('Rival');
    expect(sim.roundT).toBeCloseTo(BREACH_COUNTDOWN, 3);
    expect(inputFrozen('breach', sim.phase, sim.roundT)).toBe(true);
    expect(a.mv.pos.x).toBeLessThan(0); // west street
    expect(d.mv.pos.x).toBeGreaterThan(20); // east office
    run(sim, BREACH_COUNTDOWN + 0.1);
    expect(sim.phase).toBe('live');
    expect(sim.timeLeft).toBeGreaterThan(BREACH_ROUND_TIME - 1);
  });

  it('gives the round to attackers when every defender is down, with no respawns mid-round', () => {
    const { sim, a1, d1, d2 } = game();
    sim.kill(d1, a1, 'kestrel', false);
    run(sim, 4);
    expect(d1.alive).toBe(false);
    expect(sim.phase).toBe('live');
    sim.kill(d2, a1, 'kestrel', false);
    expect(sim.teamScores).toEqual([1, 0]);
    expect(sim.phase).toBe('warmup');
    nextRound(sim);
    expect(sim.phase).toBe('live');
    expect(d1.alive && d2.alive).toBe(true);
  });

  it('gives the round to defenders when time runs out before the Core is armed', () => {
    const { sim } = game();
    run(sim, BREACH_ROUND_TIME + 0.2);
    expect(sim.teamScores).toEqual([0, 1]);
  });

  it('arms the Core only inside a site, then detonates for the attackers even if they all fall', () => {
    const { sim, a1, a2, d1 } = game();
    run(sim, BREACH_PLANT_TIME + 0.5, [a1]); // at spawn: not a site
    expect(sim.core.planted).toBe(false);
    const site = MAPS.urban.breach!.sites[0];
    put(a1, site.p[0], site.p[1] + 0.02, site.p[2]);
    run(sim, BREACH_PLANT_TIME + 0.2, [a1]);
    expect(sim.core.planted).toBe(true);
    expect(sim.core.site).toBe(0);
    expect(sim.timeLeft).toBeGreaterThan(BREACH_FUSE - 1);
    sim.kill(a1, d1, 'p9', false);
    sim.kill(a2, d1, 'p9', false);
    expect(sim.phase).toBe('live'); // defenders still have to neutralise it
    let boom = false;
    for (let i = 0; i < (BREACH_FUSE + 1) * TICK_RATE && sim.phase === 'live'; i++) {
      run(sim, 1 / TICK_RATE);
      boom ||= sim.events.some((e) => e.t === EvType.Core && e.kind === 'boom');
    }
    expect(boom).toBe(true);
    expect(sim.teamScores).toEqual([1, 0]);
  });

  it('lets a defender neutralise the armed Core', () => {
    const { sim, a1, d1 } = game();
    const site = MAPS.urban.breach!.sites[1];
    put(a1, site.p[0], site.p[1] + 0.02, site.p[2]);
    run(sim, BREACH_PLANT_TIME + 0.2, [a1]);
    expect(sim.core.planted).toBe(true);
    put(d1, sim.core.x + 1, sim.core.y + 0.02, sim.core.z);
    run(sim, BREACH_DEFUSE_TIME * 0.5, [d1]);
    const snap = sim.snapshotFor(d1.id, []);
    expect(snap.breach!.prog).toBeGreaterThan(0.4);
    run(sim, BREACH_DEFUSE_TIME * 0.5 + 0.2, [d1]);
    expect(sim.teamScores).toEqual([0, 1]);
  });

  it('swaps sides at halftime and ends at the round limit', () => {
    const { sim, a1, a2, d1 } = game();
    for (let r = 0; r < BREACH_ROUNDS - 1; r++) {
      expect(sim.atk).toBe(0);
      sim.kill(a1, d1, 'p9', false); sim.kill(a2, d1, 'p9', false); // defenders take the first four
      nextRound(sim);
    }
    expect(sim.teamScores).toEqual([0, 4]);
    expect(sim.atk).toBe(1); // team 1 now attacks, from the west street
    expect(d1.mv.pos.x).toBeLessThan(0);
    // team 1 attacks: eliminating team 0 wins it the match
    sim.kill(a1, d1, 'p9', false); sim.kill(a2, d1, 'p9', false);
    expect(sim.phase).toBe('ended');
    expect(sim.events).toContainEqual({ t: EvType.Phase, phase: 'ended', winner: expect.any(Number), winnerTeam: 1 });
  });

  it('round-trips the Core state and events over the wire', () => {
    const { sim, a1 } = game();
    const site = MAPS.urban.breach!.sites[0];
    put(a1, site.p[0], site.p[1] + 0.02, site.p[2]);
    let plantEv: any;
    for (let i = 0; i < (BREACH_PLANT_TIME + 0.5) * TICK_RATE && !plantEv; i++) {
      run(sim, 1 / TICK_RATE, [a1]);
      plantEv = sim.events.find((e) => e.t === EvType.Core);
    }
    const s = sim.snapshotFor(a1.id, sim.events.slice());
    const back = decodeSnapshot(new Reader(encodeSnapshot(new Writer(), s).slice(1)));
    expect(back.breach).toMatchObject({ atk: 0, planted: true, site: 0 });
    expect(back.breach!.x).toBeCloseTo(sim.core.x, 3);
    expect(back.events).toContainEqual(expect.objectContaining({ t: EvType.Core, kind: 'plant', id: a1.id, site: 0 }));
  });
});
