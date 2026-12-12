import { describe, expect, it } from 'vitest';
import { GameSim, MAPS, ROYALE_SECONDS, stormAt, EvType } from '@vr/shared';
import { Room, sanitizeCfg, type Client } from '../../apps/server/src/room';

const config = sanitizeCfg({mode:'royale', mapId:'arena', scoreLimit:99, bots:0});
function game() {
  const sim = new GameSim(MAPS.caldera, config);
  const runners = ['One','Two','Three'].map(name => sim.addPlayer(name));
  expect(sim.startRoyale()).toBe(true);
  for (let i=0;i<302;i++) sim.step();
  expect(sim.phase).toBe('live');
  return {sim,runners};
}

describe('Battle Royale', () => {
  it('uses the dedicated map and a monotonic storm with five stages', () => {
    expect(config.mapId).toBe('caldera');
    expect(config.scoreLimit).toBe(0);
    let radius = Infinity;
    for(let i=ROYALE_SECONDS*10;i>=0;i--) {
      const zone = stormAt(i/10);
      expect(zone.radius).toBeLessThanOrEqual(radius);
      radius = zone.radius;
    }
    expect(radius).toBe(0);
    expect(stormAt(0).stage).toBe(5);
  });
  it('keeps eliminated players out and places the last survivor above the kill leader', () => {
    const {sim,runners:[a,b,c]} = game();
    sim.kill(c,b,'p9',false);
    for(let i=0;i<300;i++) sim.step();
    expect(c.alive).toBe(false);
    expect(c.placement).toBe(3);
    b.kills=9;
    sim.kill(b,a,'p9',false);
    expect(sim.phase).toBe('ended');
    expect(sim.roster().map(r => [r.id,r.placement])).toEqual([[a.id,1],[b.id,2],[c.id,3]]);
    expect(sim.events).toContainEqual({t:EvType.Phase, phase:'ended', winner:a.id, winnerTeam:-1});
    for(let i=0;i<730;i++) sim.step();
    expect(sim.royaleLobby).toBe(true);
    expect(sim.roster().every(p=>!p.placement && !p.kills && !p.deaths)).toBe(true);
  });
  it('drains health only outside the server circle and finishes even with idle runners', () => {
    const {sim,runners:[a,b,c]} = game();
    sim.timeLeft=20;
    a.mv.pos.x=a.mv.pos.z=0;
    sim.step();
    expect(a.hp).toBe(150);
    expect(b.hp).toBeLessThan(150);
    for(let i=0;i<310;i++)sim.step();
    expect(sim.phase).toBe('ended');
    expect([a.alive,b.alive,c.alive]).toEqual([true,false,false]);
  });
  it('transfers hosting, locks late entry and handles a live disconnect', () => {
    const room = new Room('ABCDE',config,false);
    const user = (name:string) => ({name,ws:{readyState:0}} as Client);
    const a=user('One'),b=user('Two'),c=user('Three');
    room.join(a,['kestrel','p9']);
    expect(room.startRoyale(a)).toBe(false);
    room.join(b,['kestrel','p9']);
    expect(room.startRoyale(b)).toBe(false);
    room.leave(a);
    room.join(c,['kestrel','p9']);
    expect(room.startRoyale(b)).toBe(true);
    expect(room.join(a,['kestrel','p9'])).toBe(false);
    for(let i=0;i<310;i++) room.tick();
    room.leave(c); room.tick();
    expect(room.sim.phase).toBe('ended');
    expect(room.sim.roster()[0].placement).toBe(1);
  });
  it('can fill an entire lobby with bots and replace them with friends before launch', () => {
    const room = new Room('ABCDE',sanitizeCfg({mode:'royale',bots:12}),false);
    const a={name:'host',ws:{readyState:0}} as Client, b={name:'guest',ws:{readyState:0}} as Client;
    room.join(a,['kestrel','p9']); room.join(b,['kestrel','p9']);
    expect(room.info()).toMatchObject({players:12,humans:2});
    room.startRoyale(a);
    room.leave(b);
    expect(room.sim.players.size).toBe(11);
    for (let i=0;i<11200 && room.sim.phase!=='ended';i++) room.sim.step();
    expect(room.sim.phase).toBe('ended');
    expect(room.sim.roster().map(r=>r.placement)).toEqual([1,2,3,4,5,6,7,8,9,10,11]);
  }, 15000);
});
