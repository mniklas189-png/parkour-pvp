import { TRACKS } from './tracks';
import { PULSE, HOIST, SOLSTICE, OVERPASS } from './duels';
import { SUNSCAR, TIMBERFALL, SUNDIAL, JUNCTION } from './frontier';
import { CALDERA } from './caldera';
export { PINES } from './caldera';
import { ORBIT } from './orbit';
import { RIPTIDE } from './riptide';
import { AFTERGLOW } from './afterglow';
import { SUNFALL } from './sunfall';
import { MapDef } from './types';
import { RANGE } from './range';
import { URBAN } from './urban';
import { INDUSTRIAL } from './industrial';
import { ARENA } from './arena';
import { CRUCIBLE } from './crucible';

/** Map registry. Add a new map by creating a module and listing it here (see docs/ADDING_CONTENT.md). */
export const MAPS: Record<string, MapDef> = {
  urban: URBAN,
  industrial: INDUSTRIAL,
  arena: ARENA,
  crucible: CRUCIBLE,
  pulse: PULSE,
  hoist: HOIST,
  solstice: SOLSTICE,
  overpass: OVERPASS,
  afterglow: AFTERGLOW,
  sunfall: SUNFALL,
  riptide: RIPTIDE,
  orbit: ORBIT,
  caldera: CALDERA,
  sunscar: SUNSCAR,
  timberfall: TIMBERFALL,
  sundial: SUNDIAL,
  junction: JUNCTION,
  range: RANGE,
  ...Object.fromEntries(TRACKS.map(m => [m.id, m])),
};
export const COMBAT_MAPS = (): MapDef[] => Object.values(MAPS).filter((m) => m.modes.includes('ffa'));
export const DUEL_MAPS = (): MapDef[] => Object.values(MAPS).filter((m) => m.modes.includes('duel'));
export const getMap = (id: string): MapDef => MAPS[id] ?? MAPS.urban;
