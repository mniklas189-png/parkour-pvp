import { MapDef } from './types';
import { RANGE } from './range';
import { URBAN } from './urban';
import { INDUSTRIAL } from './industrial';
import { ARENA } from './arena';

/** Map registry. Add a new map by creating a module and listing it here (see docs/ADDING_CONTENT.md). */
export const MAPS: Record<string, MapDef> = {
  urban: URBAN,
  industrial: INDUSTRIAL,
  arena: ARENA,
  range: RANGE,
};
export const COMBAT_MAPS = (): MapDef[] => Object.values(MAPS).filter((m) => m.modes.includes('ffa'));
export const getMap = (id: string): MapDef => MAPS[id] ?? MAPS.urban;
