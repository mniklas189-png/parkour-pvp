import { describe, expect, it } from 'vitest';
import { WEAPONS, rollTier, HitZone, equipLoot, World, newTrace, v3, MASK_SHOT, nearbyChest, nextSlot, BTN, Reader, Writer, encodeSnapshot, decodeSnapshot, GameSim, MAPS, ROYALE_SECONDS, ROYALE_HALF, ROYALE_MAX, stormAt, EvType, rollGoldTier, GOLD_KITS, GOLD_SHIELD, LOOT_TIERS } from '@vr/shared';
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
    for (let i=0;i<(ROYALE_SECONDS+15)*60 && room.sim.phase!=='ended';i++) room.sim.step();
    expect(room.sim.phase).toBe('ended');
    expect(room.sim.roster().map(r=>r.placement)).toEqual([1,2,3,4,5,6,7,8,9,10,11]);
  }, 40000);
});

describe('Battle Royale arenas and chest tiers', () => {
  const arenas = Object.values(MAPS).filter(m => m.royale);
  it('starts the storm outside every corner of each arena and scales it with the arena', () => {
    expect(stormAt(ROYALE_SECONDS).radius).toBeGreaterThanOrEqual(ROYALE_HALF * Math.SQRT2);
    expect(ROYALE_HALF).toBe(196);
    const big = {half:294, seconds:420};
    expect(stormAt(420, big).radius).toBeGreaterThanOrEqual(294 * Math.SQRT2);
    expect(stormAt(420, big).target).toBeCloseTo(160 * 1.5);
    expect(stormAt(0, big).stage).toBe(5);
    // The same moment in a proportionally longer match is the same stage.
    expect(stormAt(420 - 100 * 420 / 285, big).stage).toBe(stormAt(285 - 100).stage);
  });
  it('fits a full lobby: you plus 24 bots', () => expect(ROYALE_MAX).toBe(25));
  it('replaces Redline Canyon and Azure Keys with two arenas much larger than Caldera', () => {
    expect(arenas.map(m => m.id).sort()).toEqual(['caldera','sunscar','timberfall']);
    for (const id of ['sunscar','timberfall']) expect(MAPS[id].royale!.half).toBeGreaterThanOrEqual(MAPS.caldera.royale!.half * 1.5);
  });
  for (const map of arenas) {
    it(map.name + ' has a spawn for every runner, many brown chests and a few gold ones', () => {
      const {chests,half} = map.royale!;
      expect(map.spawns.length).toBeGreaterThanOrEqual(ROYALE_MAX);
      expect(chests.length).toBeLessThanOrEqual(255);
      const gold = chests.filter(c => c.gold), brown = chests.filter(c => !c.gold);
      expect(gold.length).toBeGreaterThanOrEqual(8);
      expect(brown.length).toBeGreaterThan(gold.length * 3);
      // Every spawn is beside a brown chest.
      expect(chests.slice(0,map.spawns.length).every(c => !c.gold)).toBe(true);
      for (const c of chests) expect(Math.max(Math.abs(c.x),Math.abs(c.z))).toBeLessThan(half);
      for (const {p:[x,,z]} of map.spawns) expect(Math.max(Math.abs(x),Math.abs(z))).toBeLessThan(half);
      // Spawns are spread around the edge, at least 30 m apart.
      expect(new Set(map.spawns.map(s => Math.floor(Math.atan2(s.p[0],s.p[2]) / (Math.PI / 6)))).size).toBeGreaterThanOrEqual(12);
      for (const [i,a] of map.spawns.entries()) for (const b of map.spawns.slice(i+1))
        expect(Math.hypot(a.p[0]-b.p[0],a.p[2]-b.p[2])).toBeGreaterThan(30);
    });
  }
  it('rolls gold tiers at Rare or better', () => {
    expect([0,.49,.5,.84,.85,.99].map(v => rollGoldTier(v))).toEqual([2,2,3,3,4,4]);
    for (let i=0;i<500;i++) expect(rollGoldTier()).toBeGreaterThanOrEqual(2);
  });
  it('gives a gold chest two Rare+ guns, two medkits and a full shield, and a brown chest one gun', () => {
    const {sim,runners:[a,b]} = game();
    const chests = sim.map.royale!.chests;
    const goldAt = chests.findIndex(c => c.gold), brownAt = 0;
    const open = (p: typeof a, i: number) => {
      Object.assign(p.mv.pos, chests[i]);
      sim.pushInput(p.id,{seq:p.ack+1,viewTick:sim.tick,fwd:0,right:0,buttons:BTN.USE,yaw:0,pitch:0});
      sim.step();
    };
    open(a, goldAt);
    expect(sim.opened[goldAt]).toBe(a.id);
    expect([a.kits,a.shield]).toEqual([GOLD_KITS,GOLD_SHIELD]);
    const drop = sim.drops[0];
    expect(drop.guns).toHaveLength(2);
    expect(drop.guns.map(g => WEAPONS[g.id].slot).sort()).toEqual(['primary','secondary']);
    for (const g of drop.guns) expect(g.tier).toBeGreaterThanOrEqual(2);
    expect(new Set(drop.guns.map(g => g.id)).size).toBe(2);
    expect(LOOT_TIERS[drop.guns[0].tier].bonus).toBeGreaterThanOrEqual(8);
    open(b, brownAt);
    const brownDrop = sim.drops.find(d => d !== drop)!;
    expect(brownDrop.guns).toHaveLength(1);
    expect([b.kits,b.shield]).toEqual([1,50]);
  });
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
    expect(a.shield).toBe(50);
    expect(a.kits).toBe(1);
    expect(a.ws.active).toBe(2);
    function chooseFirst() {
      const {uid,guns:[gun]}=sim.drops[0];
      expect(sim.chooseLoot(a.id,{uid,gun:gun.id,tier:gun.tier})).toBe(true);
    }
    chooseFirst();
    expect(a.ws.active).not.toBe(2);
    expect(nextSlot(a.ws,a.ws.active,1)).toBe(2);
    input(BTN.HEAL);
    expect(a.kits).toBe(1);
    Object.assign(a.mv.pos,chests[1]);
    input(BTN.USE);
    chooseFirst();
    expect(a.ws.slots.filter(id=>id==='knife')).toHaveLength(1);
    a.hp=30;
    input(BTN.HEAL);
    expect(a.hp).toBe(90);
    input(0); input(BTN.HEAL);
    expect(a.hp).toBe(90);
    const reader=new Reader(encodeSnapshot(new Writer(),sim.snapshotFor(a.id,[])).slice());
    reader.u8();
    const decoded=decodeSnapshot(reader);
    expect(decoded.loot).toMatchObject({kits:1,opened:sim.opened,shield:100,tiers:a.tiers});
    expect(decoded.loot!.cooldown).toBeGreaterThan(3);
    expect(decoded.you!.ws.slots).toEqual(a.ws.slots);
    sim.restart();
    expect(sim.opened.every(id=>!id)).toBe(true);
    expect(a.kits).toBe(0);
    expect(a.shield).toBe(0);
    expect(a.tiers).toEqual([0,0]);
    expect(a.ws.slots).toEqual(['knife','knife','knife']);
  });
});

describe('Battle Royale elimination packs', () => {
  it('awards five tiers and resolves shields before health while storm damage bypasses shields', () => {
    expect([0,.4,.7,.88,.97].map(rollTier)).toEqual([0,1,2,3,4]);
    const {sim,runners:[a,b]}=game();
    equipLoot(a.ws,'kestrel');
    a.tiers[0]=4;
    b.shield=100;
    sim.damage(b,a,50,HitZone.Body,'kestrel',b.mv.pos);
    expect([b.hp,b.shield]).toEqual([150,42]);
    sim.damage(b,a,50,HitZone.Body,'knife',b.mv.pos);
    expect([b.hp,b.shield]).toEqual([142,0]);
    b.shield=100;
    sim.timeLeft=20; sim.step();
    expect(b.hp).toBeLessThan(142);
    expect(b.shield).toBe(100);
  });

  it('grounds an airborne pack, synchronizes its contents, and prevents duplicate claims', () => {
    const {sim,runners:[a,b,c]}=game();
    equipLoot(b.ws,'kestrel'); equipLoot(b.ws,'p9');
    b.tiers=[4,2]; b.kits=2;
    const spot=sim.map.royale!.chests[0];
    sim.opened[0]=b.id;
    Object.assign(b.mv.pos,spot,{y:spot.y+6});
    sim.kill(b,a,'knife',false);
    sim.kill(b,a,'knife',false);
    expect(sim.drops).toHaveLength(1);
    expect(sim.drops[0].pos.y).toBeCloseTo(spot.y,1);
    const before=sim.snapshotFor(c.id,[]);
    const r=new Reader(encodeSnapshot(new Writer(),before).slice());
    r.u8();
    const loot=decodeSnapshot(r).loot!;
    expect(loot.drops[0]).toMatchObject({owner:b.id,kits:2,guns:[{id:'kestrel',tier:4},{id:'p9',tier:2}]});
    for(const p of [a,c]) {
      Object.assign(p.mv.pos,spot);
      sim.pushInput(p.id,{seq:p.ack+1,viewTick:sim.tick,fwd:0,right:0,buttons:BTN.USE,yaw:0,pitch:0});
    }
    sim.step();
    const uid=loot.drops[0].uid;
    expect(a.ws.active).toBe(2);
    expect(sim.chooseLoot(a.id,{uid,gun:'kestrel',tier:4})).toBe(true);
    expect(sim.chooseLoot(c.id,{uid,gun:'kestrel',tier:4})).toBe(false);
    expect(a.ws.slots[1]).toBe('knife');
    expect(sim.chooseLoot(a.id,{uid,gun:'p9',tier:2})).toBe(true);
    expect(a.ws.slots).toEqual(['kestrel','p9','knife']);
    expect(a.tiers).toEqual([4,2]);
    expect(a.kits).toBe(2);
    expect(c.kits).toBe(0);
    expect(c.ws.active).toBe(2);
    expect(sim.drops).toHaveLength(0);
    expect(before.loot!.drops[0].guns).toHaveLength(2);
  });

  it('swaps only on request, preserves ammo, rejects stale choices and clears loot on restart', () => {
    const {sim,runners:[a,b,c]}=game();
    equipLoot(a.ws,'kestrel'); a.tiers[0]=4; a.kits=2; a.shield=80;
    equipLoot(b.ws,'wisp'); b.tiers[0]=2; b.kits=3; b.shield=50;
    sim.kill(b,b,'knife',false);
    const claim=(p:typeof a)=>{
      sim.pushInput(p.id,{seq:p.ack+1,viewTick:sim.tick,fwd:0,right:0,buttons:BTN.USE,yaw:0,pitch:0});
      sim.step();
    };
    const uid=sim.drops[0].uid;
    expect(sim.chooseLoot(c.id,{uid,gun:'wisp',tier:2})).toBe(false);
    claim(c);
    expect(c.kits).toBe(0);
    Object.assign(a.mv.pos,b.mv.pos);
    claim(a);
    expect([a.ws.slots[0],a.shield,a.kits]).toEqual(['kestrel',100,3]);
    expect(sim.drops[0]).toMatchObject({kits:2,shield:30,guns:[{id:'wisp',tier:2}]});
    expect(sim.chooseLoot(a.id,{uid,gun:'wisp',tier:4})).toBe(false);
    a.ws.mags[0]=7;
    expect(sim.chooseLoot(a.id,{uid,gun:'wisp',tier:2})).toBe(true);
    expect(a.ws.slots).toEqual(['wisp','knife','knife']);
    expect(sim.drops[0].guns).toEqual([{id:'kestrel',tier:4,ammo:7}]);
    expect(sim.chooseLoot(a.id,{uid,gun:'wisp',tier:2})).toBe(false);
    expect(sim.chooseLoot(b.id,{uid,gun:'kestrel',tier:4})).toBe(false);
    expect(sim.chooseLoot(a.id,{uid,gun:'kestrel',tier:4})).toBe(true);
    expect(a.ws.mags[0]).toBe(7);
    sim.restart();
    expect(sim.drops).toHaveLength(0);
  });
});
