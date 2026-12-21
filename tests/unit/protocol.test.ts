import { describe, it, expect } from 'vitest';
import { EvType, GameSim, MAPS, Writer, Reader, encodeSnapshot, decodeSnapshot, encodeInputs, decodeInputs, MSG_SNAPSHOT, MSG_INPUT } from '@vr/shared';

describe('protocol', () => {
  it('preserves the trial event order, gate and recovery time', () => {
    const sim = new GameSim(MAPS.slipstream, { mode: 'trial', mapId: 'slipstream', scoreLimit: 0, timeLimit: 0, bots: 0, botSkill: 1 });
    const me = sim.addPlayer('Tester');
    const events = (['start','cp','recover','finish','reset'] as const).map((kind,i) =>
      ({ t: EvType.Trial, id: me.id, kind, index: i % 2, time: i * 1.25 } as const));
    const r = new Reader(encodeSnapshot(new Writer(), sim.snapshotFor(me.id, events)).slice());
    expect(r.u8()).toBe(MSG_SNAPSHOT);
    expect(decodeSnapshot(r).events).toEqual(events);
  });

  it('snapshot round-trips exactly for prediction state', () => {
    const sim = new GameSim(MAPS.arena, { mode: 'ffa', mapId: 'arena', scoreLimit: 30, timeLimit: 300, bots: 0, botSkill: 1 });
    const me = sim.addPlayer('Tester');
    for (let i = 0; i < 4; i++) sim.addBot();
    const evs = [];
    for (let i = 0; i < 600; i++) { sim.pushInput(me.id, { seq: i + 1, viewTick: sim.tick, fwd: 1, right: 0.3, buttons: i % 30 === 0 ? 1 : 0, yaw: i * 0.01, pitch: 0.1 }); sim.step(); evs.push(...sim.events); }
    const snap = sim.snapshotFor(me.id, evs.slice(-50));
    const w = new Writer();
    const bytes = encodeSnapshot(w, snap);
    const r = new Reader(bytes.slice());
    expect(r.u8()).toBe(MSG_SNAPSHOT);
    const d = decodeSnapshot(r);
    expect(d.tick).toBe(snap.tick);
    expect(d.players.length).toBe(snap.players.length);
    expect(d.you!.mv.pos).toEqual(snap.you!.mv.pos);
    expect(d.you!.mv.vel).toEqual(snap.you!.mv.vel);
    expect(d.you!.ws.mags).toEqual(snap.you!.ws.mags);
    expect(d.events.length).toBe(snap.events.length);
    console.log(`snapshot: ${bytes.length} bytes for ${snap.players.length} players + ${snap.events.length} events`);
  });

  it('inputs round-trip', () => {
    const w = new Writer();
    const cmds = [{ seq: 7, viewTick: 123.5, fwd: 1, right: -1, buttons: 0xfff, yaw: 1.2345, pitch: -0.5 }];
    const r = new Reader(encodeInputs(w, cmds).slice());
    expect(r.u8()).toBe(MSG_INPUT);
    const d = decodeInputs(r);
    expect(d[0].seq).toBe(7); expect(d[0].yaw).toBe(1.2345); expect(d[0].buttons).toBe(0xfff); expect(d[0].fwd).toBe(1);
  });

  it('server rejects malformed input values', () => {
    const sim = new GameSim(MAPS.arena, { mode: 'ffa', mapId: 'arena', scoreLimit: 30, timeLimit: 300, bots: 0, botSkill: 1 });
    const p = sim.addPlayer('X');
    sim.pushInput(p.id, { seq: 1, viewTick: 0, fwd: NaN, right: 0, buttons: 0, yaw: 0, pitch: 0 });
    sim.pushInput(p.id, { seq: 2, viewTick: 0, fwd: 50, right: -50, buttons: 0xffff, yaw: 0, pitch: 9 });
    expect(p.queue.length).toBe(1);
    expect(p.queue[0].fwd).toBe(1); expect(p.queue[0].right).toBe(-1); expect(p.queue[0].pitch).toBeLessThan(1.6); expect(p.queue[0].buttons).toBe(0xfff);
    // speed-hack: flooding commands can't simulate faster than real time (+3% drift tolerance + burst cap)
    const before = p.cmdsRun;
    for (let i = 3; i < 400; i++) sim.pushInput(p.id, { seq: i, viewTick: 0, fwd: 1, right: 0, buttons: 4, yaw: 0, pitch: 0 });
    for (let i = 0; i < 60; i++) sim.step();
    expect(p.cmdsRun - before).toBeLessThanOrEqual(Math.ceil(60 * 1.03) + 12);
    // sustained 2x send rate for 10 s: still bounded, and the queue (input latency) stays capped
    let seq = 400;
    const start = p.cmdsRun;
    for (let t = 0; t < 600; t++) { sim.pushInput(p.id, { seq: seq++, viewTick: 0, fwd: 1, right: 0, buttons: 4, yaw: 0, pitch: 0 }); sim.pushInput(p.id, { seq: seq++, viewTick: 0, fwd: 1, right: 0, buttons: 4, yaw: 0, pitch: 0 }); sim.step(); }
    expect(p.cmdsRun - start).toBeLessThanOrEqual(Math.ceil(600 * 1.03) + 12);
    expect(p.queue.length).toBeLessThanOrEqual(24);
  });

  it('a slightly fast client clock does not build up input lag', () => {
    const sim = new GameSim(MAPS.arena, { mode: 'ffa', mapId: 'arena', scoreLimit: 30, timeLimit: 300, bots: 0, botSkill: 1 });
    const p = sim.addPlayer('X');
    let seq = 0, acc = 0;
    // client sends 1% faster than the server ticks, with bursty delivery
    for (let t = 0; t < 60 * 120; t++) {
      acc += 1.01;
      const burst = t % 7 === 0 ? 0 : 1; // occasional late packet then catch-up
      while (acc >= 1 && burst) { acc -= 1; sim.pushInput(p.id, { seq: ++seq, viewTick: 0, fwd: 0, right: 0, buttons: 0, yaw: 0, pitch: 0 }); }
      sim.step();
    }
    expect(seq - p.ack).toBeLessThanOrEqual(4);
  });
});

it('the fixed melee slot survives reconciliation with a server snapshot', () => {
  const sim = new GameSim(MAPS.crucible, { mode: 'ffa', mapId: 'crucible', scoreLimit: 30, timeLimit: 300, bots: 0, botSkill: 1 });
  const me = sim.addPlayer('Tester');
  me.ws.active = 2;
  const r = new Reader(encodeSnapshot(new Writer(), sim.snapshotFor(me.id, [])).slice());
  expect(r.u8()).toBe(MSG_SNAPSHOT);
  const ws = decodeSnapshot(r).you!.ws;
  expect(ws.slots[ws.active]).toBe('knife');
  expect(ws.mags[ws.active]).toBe(0);
});
