import { bladeModel, gunSlot, inReach, KIT_LIMIT, LOOT_TIERS, MAX_SHIELD, WEAPONS, type WeaponId } from '@vr/shared';
import type { ChestPickup, GameSession } from '../game/session';
import { wallet } from '../game/shop';
import { h, clear } from './dom';
import { settings } from '../engine/settings';

const slotNames = ['Primary', 'Sidearm', 'Knife'];

function item(id:WeaponId, slot:number, tier:number, ammo:number, action:string, select:()=>void) {
  const empty = slot !== 2 && id === 'knife';
  const rank = id === 'knife' ? null : LOOT_TIERS[tier];
  const title = empty ? 'Empty' : id === 'knife' ? bladeModel(wallet.blade).name : WEAPONS[id].name;
  const src = id === 'knife' ? 'blades/'+wallet.blade : 'thumbs/'+id;
  return h('button',{class:'inv-item', disabled:empty, style:'--tier:'+(rank?.color ?? '#a6b1c6'),
    'aria-label':action+' '+title, onclick:select},
    empty ? h('i',null,'+') : h('img',{src:import.meta.env.BASE_URL+'models/'+src+'.webp',alt:'',draggable:false}),
    h('div',null,h('small',null,slotNames[slot],rank?'  /  '+rank.name:''),
      h('b',null,title),
      h('span',null,rank ? ammo+' / '+WEAPONS[id].mag+'   ·   '+(rank.bonus?'+'+rank.bonus+'% damage':'Base damage')
        : empty ? 'Find a chest' : '+17% speed')),
    h('strong',null,action));
}

/** The match keeps running while the bag is open. Refresh when a nearby item changes hands. */
export class Inventory {
  private gear=h('div',{class:'inv-list'});
  private nearby=h('div',{class:'inv-list'});
  private meters=h('div',{class:'inv-meters mono'});
  private key='';
  readonly root:HTMLElement;
  constructor(private session:GameSession, private close:(slot?:number)=>void, private chest?:ChestPickup) {
    const title = chest ? (chest.gold ? 'Gold chest' : 'Chest opened') : 'Inventory';
    const supplies = chest && [
      chest.shield && '+' + chest.shield + ' shield',
      chest.kits && '+' + chest.kits + (chest.kits === 1 ? ' medkit' : ' medkits'),
    ].filter(Boolean).join('  ·  ');
    this.root=h('div',{class:'screen inventory' + (chest ? ' from-chest' : '') + (settings.reduceMotion ? ' still' : ''),
      style:'--chest:' + (chest?.gold ? '#ffca50' : '#65ebff'),role:'dialog','aria-label':'Inventory'},
      h('div',{class:'inv-panel'},
        h('header',null,
          h('div',{class:'inv-title'},
            chest && h('i',{class:'inv-chest','aria-hidden':'true',
              style:`background-image:url("${import.meta.env.BASE_URL}crates/loot-${chest.gold ? 'apex' : 'supply'}.webp")`}),
            h('div',null,h('small',null,'Battle Royale  /  Match live'),h('h2',null,title))),
          chest && h('strong',{class:'inv-gains mono',role:'status'},supplies || 'Supplies full'),
          this.meters,h('button',{class:'btn small inv-close',onclick:()=>close()},'Done')),
        h('div',{class:'inv-columns'},
          h('section',null,h('h3',null,'Carrying'),this.gear),
          h('section',null,h('h3',null,'Nearby loot'),this.nearby)),
        h('footer',null,'A swap leaves your old gun here. Found gear lasts for this match.',
          h('span',{class:'mono'},'Inventory  ·  '+settings.keys.inventory.replace(/^Key/,'')))));
    this.update();
    if (chest && !settings.reduceMotion) this.nearby.classList.add('inv-unlock');
  }

  update() {
    const s=this.session, loot=s.latest?.loot;
    if (!loot) return;
    const drops=loot.drops.filter(d=>inReach(s.world,s.mv.pos,d));
    if (this.chest?.uid) {
      const i = drops.findIndex(d => d.uid === this.chest!.uid);
      if (i > 0) drops.unshift(...drops.splice(i, 1));
    }
    const key=JSON.stringify([s.ws.slots,s.ws.mags,s.ws.active,loot.tiers,loot.kits,loot.shield,drops]);
    this.meters.textContent=Math.ceil(s.hp)+' HP    '+loot.shield+' SHIELD    '+loot.kits+'/'+KIT_LIMIT+' MEDKITS';
    if (key===this.key) return;
    this.key=key;
    this.nearby.classList.remove('inv-unlock');
    clear(this.gear); clear(this.nearby);
    s.ws.slots.forEach((id,slot)=>{
      this.gear.append(item(id,slot,loot.tiers[slot] ?? 0,s.ws.mags[slot],
        slot!==2 && id==='knife' ? '' : slot===s.ws.active ? 'In hand' : 'Select',()=>this.close(slot)));
    });
    for(const drop of drops) {
      for(const gun of drop.guns) {
        const slot=gunSlot(gun.id), held=s.ws.slots[slot];
        const action=held==='knife'?'Take':gun.tier<loot.tiers[slot]?'Swap ↓':'Swap';
        this.nearby.append(item(gun.id,slot,gun.tier,gun.ammo,action,()=>{
          s.t.chooseLoot({uid:drop.uid,gun:gun.id,tier:gun.tier});
        }));
      }
      if (drop.kits || drop.shield) {
        const full=(!drop.kits || loot.kits>=KIT_LIMIT) && (!drop.shield || loot.shield>=MAX_SHIELD);
        this.nearby.append(h('button',{class:'btn small',disabled:full,onclick:()=>s.t.chooseLoot({uid:drop.uid})},
          full ? 'Supplies full' : 'Take supplies', '  ·  ',[drop.kits && drop.kits+' medkit(s)',drop.shield && drop.shield+' shield'].filter(Boolean).join(' + ')));
      }
    }
    if (!this.nearby.children.length) this.nearby.append(h('div',{class:'inv-empty'},
      h('b',null,'No loot in reach'), h('span',null,'Open a chest or move closer to a glowing pack.')));
  }
}
