import { describe, it, expect } from 'vitest';
import { GameSim, MAPS, sanitizeCosmetics, WEAPONS, MAX_HEALTH } from '@vr/shared';

const cfg = { mode: 'duel' as const, mapId: 'crucible', scoreLimit: 3, timeLimit: 600, bots: 0, botSkill: 1 as const };
const stepFor = (sim: GameSim, secs: number) => { for (let i = 0; i < Math.round(secs * 60); i++) sim.step(); };

describe('1v1 duel', () => {
  it('waits alone, then starts a countdown with both players frozen at opposite spawns', () => {
    const sim = new GameSim(MAPS.crucible, cfg);
    const a = sim.addPlayer('A');
    expect(sim.phase).toBe('warmup');
    expect(sim.roundT).toBe(0);
    const b = sim.addPlayer('B');
    expect(a.team).not.toBe(b.team);
    expect(sim.phase).toBe('warmup');
    expect(sim.roundT).toBeGreaterThan(2.9);
    expect(Math.sign(a.mv.pos.x)).toBe(-Math.sign(b.mv.pos.x));
    // frozen: holding forward does nothing during the countdown
    const x0 = a.mv.pos.x;
    for (let i = 1; i <= 60; i++) { sim.pushInput(a.id, { seq: i, viewTick: sim.tick, fwd: 1, right: 0, buttons: 0, yaw: -Math.PI / 2, pitch: 0 }); sim.step(); }
    expect(a.mv.pos.x).toBeCloseTo(x0, 3);
    stepFor(sim, 2.1);
    expect(sim.phase).toBe('live');
  });

  it('awards rounds, respawns both players, ends at the round limit', () => {
    const sim = new GameSim(MAPS.crucible, cfg);
    const a = sim.addPlayer('A'), b = sim.addPlayer('B');
    stepFor(sim, 3.1);
    for (let round = 1; round <= 3; round++) {
      expect(sim.phase).toBe('live');
      sim.damage(b, a, 1000, 1, 'kestrel', b.mv.pos);
      expect(b.alive).toBe(false);
      expect(sim.teamScores[a.team]).toBe(round);
      if (round < 3) {
        expect(sim.phase).toBe('warmup');
        stepFor(sim, 1); // survivor-only pause: the dead player stays dead
        expect(b.alive).toBe(false);
        stepFor(sim, 1.1);
        expect(b.alive).toBe(true);
        expect(a.hp).toBe(MAX_HEALTH);
        stepFor(sim, 3);
      }
    }
    expect(sim.phase).toBe('ended');
  });

  it('a fall gives the round to the opponent; no damage between rounds', () => {
    const sim = new GameSim(MAPS.crucible, cfg);
    const a = sim.addPlayer('A'), b = sim.addPlayer('B');
    stepFor(sim, 3.1);
    sim.kill(a, a, 'kestrel', false);
    expect(sim.teamScores[b.team]).toBe(1);
    const hp = b.hp;
    sim.damage(b, a, 50, 1, 'kestrel', b.mv.pos);
    expect(b.hp).toBe(hp);
  });

  it('opponent leaving returns to waiting', () => {
    const sim = new GameSim(MAPS.crucible, cfg);
    sim.addPlayer('A'); const b = sim.addPlayer('B');
    stepFor(sim, 3.1);
    sim.removePlayer(b.id);
    expect(sim.phase).toBe('warmup');
    expect(sim.teamScores).toEqual([0, 0]);
  });
});

describe('cosmetics', () => {
  it('rejects unknown skins/finishes and weapons', () => {
    const c = sanitizeCosmetics({ skin: 'hacker', blade: 'unknown', fin: { kestrel: 'gold', nuke: 'gold', knife: 'gold', wisp: 'nebula', p9: 'tiger' } });
    expect(c.blade).toBeUndefined();
    expect(c.skin).toBe('runner');
    expect(c.fin).toEqual({ kestrel: 'gold', p9: 'tiger' });
    expect(sanitizeCosmetics('junk')).toEqual({ skin: 'runner', fin: {} });
  });
  it('roster shows equipped finishes only for the loadout', () => {
    const sim = new GameSim(MAPS.arena, { mode: 'ffa', mapId: 'arena', scoreLimit: 10, timeLimit: 300, bots: 0, botSkill: 1 });
    const p = sim.addPlayer('P', { loadout: ['vandal', 'hornet'], cos: { skin: 'regent', blade: 'crescent', fin: { vandal: 'gold', kestrel: 'tiger', knife: 'nebula' } } });
    const r = sim.roster().find((e) => e.id === p.id)!;
    expect(r.blade).toBe('crescent');
    expect(r.skin).toBe('regent');
    expect(r.fin).toEqual({ vandal: 'gold', knife: 'nebula' });
    expect(WEAPONS.vandal.slot).toBe('primary');
    expect(WEAPONS.hornet.slot).toBe('secondary');
  });
});

import { sanitizeChat, EMOTES, Reader, Writer, encodeSnapshot, decodeSnapshot } from '@vr/shared';
describe('emotes & chat', () => {
  it('emotes are validated, rate-limited and broadcast in snapshots until they end', () => {
    const sim = new GameSim(MAPS.arena, { mode: 'ffa', mapId: 'arena', scoreLimit: 10, timeLimit: 300, bots: 0, botSkill: 1 });
    const p = sim.addPlayer('P'), q = sim.addPlayer('Q');
    let seq = 0;
    const idle = (n: number, fwd = 0) => { for (let i = 0; i < n; i++) { sim.pushInput(p.id, { seq: ++seq, viewTick: sim.tick, fwd, right: 0, buttons: 0, yaw: 0, pitch: 0 }); sim.step(); } };
    const seen = () => sim.snapshotFor(q.id, []).players.find((n) => n.id === p.id)!;
    idle(60);
    expect(sim.emote(p.id, 99)).toBe(false);
    expect(sim.emote(p.id, 1.5)).toBe(false);
    // a movement command still queued from before the request must not cancel it
    sim.pushInput(p.id, { seq: ++seq, viewTick: sim.tick, fwd: 1, right: 0, buttons: 0, yaw: 0, pitch: 0 });
    expect(sim.emote(p.id, 3, seq + 1)).toBe(true);
    expect(sim.emote(p.id, 2, seq + 1)).toBe(false); // cooldown
    sim.step();
    idle(2);
    expect(seen().emote).toBe(3);
    // other players get it through the wire
    const r = new Reader(encodeSnapshot(new Writer(), sim.snapshotFor(q.id, [])).slice());
    r.u8();
    const d = decodeSnapshot(r).players.find((n) => n.id === p.id)!;
    expect(d.emote).toBe(3);
    expect(d.emoteStart).toBe(seen().emoteStart);
    // it ends on its own
    idle(Math.ceil(EMOTES[3].dur * 60) + 2);
    expect(seen().emote).toBe(-1);
    // moving cancels it
    expect(sim.emote(p.id, 0, seq + 1)).toBe(true);
    idle(3);
    expect(seen().emote).toBe(0);
    idle(1, 1);
    expect(seen().emote).toBe(-1);
    expect(EMOTES.filter(e => !e.price)).toHaveLength(8);
    expect(EMOTES.filter(e => e.price)).toHaveLength(4);
  });
  it('chat is cleaned and filtered', () => {
    expect(sanitizeChat('  hello\\n\u0000 world  ')).toBe('hello\\n world');
    expect(sanitizeChat('gg   wp')).toBe('gg wp');
    expect(sanitizeChat('x'.repeat(300)).length).toBe(120);
    expect(sanitizeChat('you are a f.u.c.k.i.n.g noob')).not.toMatch(/f\.u\.c\.k/);
    expect(sanitizeChat('sh1t happens')).toBe('**** happens');
    expect(sanitizeChat('scunthorpe and dickens are fine')).toBe('scunthorpe and dickens are fine');
    expect(sanitizeChat(42 as unknown)).toBe('');
  });
});
