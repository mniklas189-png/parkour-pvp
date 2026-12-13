import { describe, expect, it } from 'vitest';
import { World, newTrace, v3, MASK_SHOT, nearbyChest, nextSlot, BTN, Reader, Writer, encodeSnapshot, decodeSnapshot, GameSim, MAPS, ROYALE_SECONDS, stormAt, EvType } from '@vr/shared';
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

describe('Battle Royale loot', () => {
  for (const map of Object.values(MAPS).filter(m=>m.royale)) {
    it(map.name + ' has grounded chests and a visible first chest for each spawn', () => {
      const world = new World(map.brushes), trace = newTrace();
      const chests = map.royale!.chests;
      for (const c of chests) {
        world.trace(trace,v3(c.x,c.y+.1,c.z),v3(c.x,c.y-.32,c.z),v3(-.5,0,-.5),v3(.5,.94,.5),MASK_SHOT);
        expect(trace.startSolid).toBeFalsy();
        expect(trace.fraction).toBeLessThan(1);
        expect(Math.abs(trace.end.y-c.y)).toBeLessThan(.07);
      }
      map.spawns.forEach(({p:[x,y,z],yaw},i)=>{
        const angle=yaw*Math.PI/180;
        expect(nearbyChest(world,v3(x-2*Math.sin(angle),y,z-2*Math.cos(angle)),chests,[])).toBe(i);
      });
    });

    it(map.name + ' bots collect their own loot after the countdown', () => {
      const sim = new GameSim(map, sanitizeCfg({...config,mapId:map.id}));
      for (let i=0;i<12;i++) sim.addBot();
      sim.startRoyale();
      for (let i=0;i<290;i++) sim.step();
      expect(sim.opened.every(id=>!id)).toBe(true);
      for (let i=0;i<300;i++) sim.step();
      expect(new Set(sim.opened.filter(Boolean)).size).toBe(12);
    });
  }

  it('resolves simultaneous claims once, replicates loot, heals, and resets', () => {
    const {sim,runners:[a,b]}=game();
    const input = (buttons:number, both=false)=>{
      for (const p of both?[a,b]:[a]) sim.pushInput(p.id,{
        seq:p.ack+1,viewTick:sim.tick,fwd:0,right:0,buttons,yaw:0,pitch:0,
      });
      sim.step();
    };
    input(BTN.SLOT1|BTN.USE);
    expect(a.ws.active).toBe(2);
    expect(nextSlot(a.ws,2,1)).toBe(2);
    input(0);
    const chests=sim.map.royale!.chests;
    for(const p of [a,b]) Object.assign(p.mv.pos,chests[0]);
    input(BTN.USE,true);
    expect(sim.opened[0]).toBe(a.id);
    expect(b.kits).toBe(0);
    expect(a.kits).toBe(1);
    expect(a.ws.active).not.toBe(2);
    expect(nextSlot(a.ws,a.ws.active,1)).toBe(2);
    input(BTN.HEAL);
    expect(a.kits).toBe(1);
    Object.assign(a.mv.pos,chests[1]);
    input(BTN.USE);
    expect(a.ws.slots.filter(id=>id==='knife')).toHaveLength(1);
    a.hp=30;
    input(BTN.HEAL);
    expect(a.hp).toBe(90);
    input(0); input(BTN.HEAL);
    expect(a.hp).toBe(90);
    const reader=new Reader(encodeSnapshot(new Writer(),sim.snapshotFor(a.id,[])).slice());
    reader.u8();
    const decoded=decodeSnapshot(reader);
    expect(decoded.loot).toMatchObject({kits:1,opened:sim.opened});
    expect(decoded.loot!.cooldown).toBeGreaterThan(3);
    expect(decoded.you!.ws.slots).toEqual(a.ws.slots);
    sim.restart();
    expect(sim.opened.every(id=>!id)).toBe(true);
    expect(a.kits).toBe(0);
    expect(a.ws.slots).toEqual(['knife','knife','knife']);
  });
});
