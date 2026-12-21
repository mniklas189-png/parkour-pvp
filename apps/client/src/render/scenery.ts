import { orbital } from './environment/orbital';
import { courses } from './environment/courses';
import { regatta } from './environment/regatta';
import type { MapDef } from '@vr/shared';
import { SceneKit } from './environment/kit';
import { fittings, stadium } from './environment/structures';
import { skyline, terminal } from './environment/skyline';
import { gardens } from './environment/garden';
import { orchard } from './environment/leaves';
import { city } from './environment/city';
import { freightYard } from './environment/works';
import { landscape } from './environment/landscape';
import { woodland, outcrops } from './environment/wild';
import { districts } from './environment/districtArt';
import { monuments } from './environment/monuments';
import { circuit, technicalPanels } from './environment/stadium';

/** Non-colliding fixtures, artwork and distant scenery. */
export function scenery(map: MapDef, low: boolean, supplies: readonly number[]) {
  const kit = new SceneKit(map, low);
  if (map.id === 'orbit' || map.id === 'apogee') orbital(kit);
  fittings(kit, supplies);
  if (map.trial?.difficulty) courses(kit);
  if (map.id === 'riptide') regatta(kit);
  if (map.royale) {
    landscape(kit);
    woodland(kit);
    outcrops(kit);
    districts(kit);
    monuments(kit);
  }
  if (map.id === 'industrial' || map.id === 'hoist') freightYard(kit);
  if (['sunfall', 'solstice', 'urban'].includes(map.id)) orchard(kit);
  if (map.id === 'sunfall' || map.id === 'solstice') gardens(kit);
  if (stadium(map.id)) {
    circuit(kit);
    skyline(kit);
  }
  if (map.id === 'urban' || map.id === 'overpass') {
    skyline(kit);
    city(kit);
  }
  if (map.id === 'afterglow') terminal(kit);
  if (map.id === 'orbit' || map.id === 'afterglow') technicalPanels(kit, 32, 22);
  return kit.finish();
}
