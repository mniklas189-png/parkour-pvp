import { describe, expect, it } from 'vitest';
import { BTN, MAPS, MOVE, Reader, Writer, decodeSnapshot, encodeSnapshot, type RaceFormat } from '@vr/shared';
import { Room, sanitizeCfg, type Client } from '../../apps/server/src/room';

function race(format: RaceFormat = '1v1', count = 2) {
  const room = new Room('RACER', sanitizeCfg({ mode:'trial', race:format, mapId:'slipstream', bots:8 }), false);
  const clients = Array.from({length:count}, (_, i) => ({ name:'Runner' + i, ws:{readyState:0} } as Client));
  for (const client of clients) expect(room.join(client, ['kestrel','p9'])).toBe(true);
  const sim = room.sim;
  const players = [...sim.players.values()];
  function input(i:number, buttons:number, fwd = 1) {
    sim.pushInput(players[i].id, {seq:sim.tick+1, viewTick:sim.tick, fwd, right:0, buttons, yaw:0, pitch:0});
  }
  function launch() {
    clients.forEach(c => room.setReady(c,true));
    for (let i=0; i<3*MOVE.tickRate; i++) sim.step();
    expect(sim.phase).toBe('live');
  }
  function sprint(indices: number[]) {
    const jumps = players.map(() => [48.8,15.5,-35.2,-53.2]);
    for (let t=0; t<15*MOVE.tickRate; t++) {
      for (const i of indices) {
        const {z} = players[i].mv.pos;
        let buttons = BTN.SPRINT | BTN.FIRE;
        if (z < jumps[i][0]) { jumps[i].shift(); buttons |= BTN.JUMP; }
        if (z < 33.4 && z > 27.8) buttons |= BTN.CROUCH;
        input(i, buttons);
      }
      sim.step();
      if (indices.every(i => !players[i].trial.active)) return;
    }
    throw Error('Runners failed to finish');
  }
  function state() {
    const reader = new Reader(encodeSnapshot(new Writer(), sim.snapshotFor(players[0].id, [])).slice());
    reader.u8();
    return decodeSnapshot(reader).race!;
  }
  return { room, clients, players, sim, launch, sprint, input, state };
}

describe('online time trials', () => {
  it('only admits runners to an open lobby and starts both clocks together', () => {
    const {room, clients, sim, players, input, state} = race();
    expect(room.info()).toMatchObject({race:'1v1', max:2, players:2, joinable:false});
    expect(room.join({} as Client, ['kestrel','p9'])).toBe(false);
    room.setReady(clients[0], true);
    expect(sim.raceLobby).toBe(true);
    room.setReady(clients[1], true);
    const start = {...players[0].mv.pos};
    for (let i=0; i<179; i++) { input(0,BTN.SPRINT | BTN.JUMP); sim.step(); }
    expect(players[0].mv.pos).toEqual(start);
    expect(sim.phase).toBe('warmup');
    sim.step();
    expect(players.map(p => p.trial.startTick)).toEqual([180,180]);
    expect(state().startTick).toBe(180);
    input(0,BTN.USE); sim.step();
    expect(state().rows.find(p => p.id === players[0].id)?.recoveries).toBe(1);
    for (let i=0; i<80; i++) { input(0,BTN.SPRINT); sim.step(); }
    expect(players[0].trial.next).toBe(1);
    input(0,BTN.HEAL); sim.step();
    expect(players[0].trial).toMatchObject({startTick:180, recoveries:2, boost:0, next:1});
  });

  it('shares tied first place, prevents attacks and clears results for a rematch', () => {
    const {room, clients, sim, players, launch, sprint, state} = race();
    launch();
    sprint([0,1]);
    expect(sim.phase).toBe('ended');
    expect(state().rows.map(r => r.place)).toEqual([1,1]);
    expect(players.map(p => p.shots)).toEqual([0,0]);
    expect(state().rows[0].splits).toHaveLength(MAPS.slipstream.trial!.checkpoints.length);
    clients.forEach(c => room.setReady(c,true));
    expect(sim.roundT).toBe(3);
    expect(state().rows.every(r => !r.splits.length)).toBe(true);
  });

  it('keeps finish times after disconnect and limits chasing runners to another 30 seconds', () => {
    const {room, clients, sim, launch, sprint, state} = race('group', 3);
    launch();
    expect(room.join({} as Client, ['kestrel','p9'])).toBe(false);
    sprint([2]);
    room.leave(clients[2]);
    room.leave(clients[0]);
    sim.step();
    expect(state().rows.map(p => p.name)).toEqual(['Runner2','Runner1','Runner0']);
    expect(state().rows[0]).toMatchObject({place:1, left:true});
    expect(sim.timeLeft).toBeCloseTo(30 - 1/MOVE.tickRate);
    for (let i=0; i<30*MOVE.tickRate; i++) sim.step();
    expect(sim.phase).toBe('ended');
    room.setReady(clients[1],true);
    expect(room.info().joinable).toBe(true);
  });

  it('handles a full group, departures during ready-up and a cancelled start', () => {
    const {room, clients, sim} = race('group', 8);
    expect(room.info()).toMatchObject({max:8, humans:8, joinable:false});
    clients.slice(0,7).forEach(c => room.setReady(c,true));
    expect(sim.raceLobby).toBe(true);
    room.leave(clients[7]);
    expect(sim.roundT).toBe(3);
    clients.slice(1,7).forEach(c => room.leave(c));
    expect(sim.raceLobby).toBe(true);
    expect(room.info().joinable).toBe(true);
  });
});
