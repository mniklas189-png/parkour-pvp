import { SUNSCAR, TIMBERFALL } from './frontier';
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
  afterglow: AFTERGLOW,
  sunfall: SUNFALL,
  riptide: RIPTIDE,
  orbit: ORBIT,
  caldera: CALDERA,
  sunscar: SUNSCAR,
  timberfall: TIMBERFALL,
  range: RANGE,
};
export const COMBAT_MAPS = (): MapDef[] => Object.values(MAPS).filter((m) => m.modes.includes('ffa'));
export const DUEL_MAPS = (): MapDef[] => Object.values(MAPS).filter((m) => m.modes.includes('duel'));
export const getMap = (id: string): MapDef => MAPS[id] ?? MAPS.urban;
