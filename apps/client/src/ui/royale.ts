import { settings } from '../engine/settings';
import { LootState, LootTarget, WeaponState, LOOT_TIERS, dropTier, BF, MapDef, Snapshot, ChestDef, MAX_HEALTH, stormAt } from '@vr/shared';
import { h } from './dom';

export class RoyaleHud {
  private map = h('canvas', { width: 400, height: 400, 'aria-label':'Battle Royale safe zone' });
  private terrain = h('canvas', { width: 400, height: 400 });
  private counter = h('b');
  private clock = h('span');
  private danger = h('div', { class:'br-danger' });
  private chests: ChestDef[] = [];
  /** Minimap pixels per metre. */
  private k = 1;
  private opened: number[] = [];
  private drops: LootState['drops'] = [];
  private action = h('div', { class: 'br-action mono' });
  private kits = h('div', { class: 'br-kits mono' });
  private watch = h('div', { class:'br-watch' });
  readonly root = h('div', {class:'br-hud hidden'},
    h('div',{class:'br-radar'},this.map), h('div',{class:'br-status mono'},this.counter,this.clock),this.danger,this.watch,this.action,this.kits);

  setMap(map: MapDef) {
    this.root.className = 'br-hud hidden';
    if (!map.royale) return;
    this.chests = map.royale.chests;
    const half = map.royale.half, k = this.k = 200 / half;
    this.opened = [];
    this.drops = [];
    this.action.textContent = this.kits.textContent = '';
    this.map.setAttribute('aria-label', map.name + ' safe zone');
    const c = this.terrain.getContext('2d')!;
    c.setTransform(k,0,0,k,200,200);
    c.fillStyle='#192e43';
    c.fillRect(-half,-half,2*half,2*half);
    c.fillStyle='#41596e';
    // the hand-built core keeps its tracks
    if (map.id === 'caldera') { c.fillRect(-4,-96,8,192); c.fillRect(-96,-4,192,8); }
    for (const b of map.brushes) {
      if (b.p[1]<0 || (b.flags ?? 0) & (BF.DECOR | BF.INVISIBLE)) continue;
      c.save();
      c.translate(b.p[0], b.p[2]); c.rotate(-(b.yaw ?? 0)*Math.PI/180);
      c.fillStyle = (b.flags ?? 0) & BF.JUMPPAD ? '#ff8b38' : b.mat==='ice' ? '#649fc3' : '#8298af';
      c.fillRect(-b.s[0]/2,-b.s[2]/2,b.s[0],b.s[2]);
      c.restore();
    }
    c.font=`bold ${10/k}px sans-serif`; c.textAlign='center'; c.lineWidth=2/k;
    for (const [label,x,z] of map.royale.landmarks) {
      c.strokeStyle='#0c243d'; c.fillStyle='#fff';
      c.strokeText(label,x,z); c.fillText(label,x,z);
    }
  }

  loot(state: NonNullable<Snapshot['loot']>, near: LootTarget, ws: WeaponState, enabled: boolean, device: string, hp: number) {
    this.opened = state.opened;
    this.drops = state.drops;
    const label = (key: 'heal'|'use') => device === 'pad' ? (key === 'use' ? 'R3' : 'D-PAD ↓') :
      device === 'touch' ? 'TAP OPEN' : settings.keys[key].replace(/^(Digit|Key)/,'');
    const {drop, chest} = near;
    const gold = chest >= 0 && !!this.chests[chest]?.gold;
    const unarmed = ws.slots[0] === 'knife' && ws.slots[1] === 'knife';
    this.action.classList.toggle('near', chest >= 0 || !!drop);
    this.action.style.backgroundColor = drop ? LOOT_TIERS[dropTier(drop)].color : '';
    if (enabled && drop) {
      this.action.textContent = label('use')+'  ·  VIEW LOOT';
    } else {
      const noun = gold ? 'GOLD CHEST' : 'CHEST';
      this.action.textContent = !enabled ? '' : chest >= 0 ? (device==='touch' ? 'TAP OPEN '+noun : label('use')+'  ·  OPEN '+noun) :
        unarmed ? '◆  FIND A CHEST' : '';
    }
    const bag = device==='touch' ? '' : '   ·   '+(device==='pad'?'D-PAD ←':settings.keys.inventory.replace(/^(Digit|Key)/,''))+' BAG';
    this.kits.textContent = enabled ? '✚  '+state.kits+'  /  3   ·   '+ (state.cooldown > 0 ? Math.ceil(state.cooldown)+'s' :
      device === 'touch' ? 'MEDKITS' : label('heal')+' HEAL')+bag : '';
    this.kits.classList.toggle('usable',hp<MAX_HEALTH && state.kits>0 && state.cooldown<=0);
  }

  update(zone: ReturnType<typeof stormAt>, alive: number, kills: number, x: number, z: number, yaw: number, watching: string) {
    const distance = Math.hypot(x,z) - zone.radius;
    this.root.classList.remove('hidden');
    this.root.classList.toggle('outside', distance > 0 && !watching);
    this.counter.textContent = alive+' ALIVE  ·  '+kills+' KILLS';
    this.clock.textContent = 'ZONE '+zone.stage+(zone.closing ? ' CLOSING' : ' IN')+' '+Math.ceil(zone.seconds)+'s';
    this.danger.textContent = 'OUTSIDE ZONE  ·  '+Math.ceil(distance)+' M TO SAFETY';
    this.watch.textContent = watching;
    const c = this.map.getContext('2d')!;
    c.setTransform(1,0,0,1,0,0);
    c.drawImage(this.terrain,0,0);
    const k = this.k, half = 200/k;
    c.setTransform(k,0,0,k,200,200);
    c.beginPath(); c.rect(-half,-half,2*half,2*half); c.arc(0,0,zone.radius,0,Math.PI*2);
    c.fillStyle='#895bfa94'; c.fill('evenodd');
    c.strokeStyle='#85ecff'; c.lineWidth=2/k;
    c.beginPath(); c.arc(0,0,zone.radius,0,Math.PI*2); c.stroke();
    c.strokeStyle='#fff'; c.lineWidth=1.5/k; c.setLineDash([4/k,3/k]);
    c.beginPath(); c.arc(0,0,zone.target,0,Math.PI*2); c.stroke(); c.setLineDash([]);
    // Brown squares are everyday chests. Larger gold diamonds are the ones worth crossing the map for.
    c.strokeStyle='#251a14'; c.lineWidth=.9/k;
    this.chests.forEach((p,i)=>{
      if (this.opened[i]) return;
      const r = (p.gold ? 4.6 : 2.4)/k;
      c.fillStyle = p.gold ? '#ffd23a' : '#b57a45';
      c.save(); c.translate(p.x,p.z); c.rotate(p.gold ? .7854 : 0);
      c.fillRect(-r,-r,2*r,2*r); c.strokeRect(-r,-r,2*r,2*r); c.restore();
    });
    for (const drop of this.drops) {
      c.fillStyle = drop.guns.length ? LOOT_TIERS[dropTier(drop)].color : '#55ffe0';
      c.beginPath(); c.arc(drop.pos.x,drop.pos.z,3.2/k,0,Math.PI*2); c.fill(); c.stroke();
    }
    c.translate(x,z); c.rotate(-yaw); c.scale(2/k,2/k);
    c.beginPath(); c.moveTo(0,-10); c.lineTo(7,7); c.lineTo(0,4); c.lineTo(-7,7); c.closePath();
    c.strokeStyle='#181427'; c.lineWidth=3; c.stroke(); c.fillStyle='#ffbc42'; c.fill();
  }
}
