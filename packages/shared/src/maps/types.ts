import { BrushDef } from '../physics/brush';

export interface SpawnDef { p: [number, number, number]; yaw: number; team?: 0 | 1 }

/** A Battle Royale chest. Gold chests are rarer and hold better loot. */
export interface ChestDef { x: number; y: number; z: number; gold?: boolean }

/** Breach site: a box standing on p[1], centred on p[0]/p[2]. */
export interface SiteDef { name: string; p: [number, number, number]; s: [number, number, number] }

export interface CheckpointDef { p: [number, number, number]; s: [number, number, number] }

export interface TrialDef {
  start: SpawnDef;
  /** Ordered volumes; the last one is the finish line. */
  checkpoints: CheckpointDef[];
  /** Medal times in seconds. */
  gold: number;
  silver: number;
  bronze: number;
}

export interface TargetDef {
  p: [number, number, number];
  yaw: number;
  /** Optional back-and-forth movement along a local axis (meters / m/s). */
  strafe?: { dist: number; speed: number };
  label?: string;
}

export interface ThemeDef {
  skyTop: string;
  skyHorizon: string;
  skyBottom: string;
  fog: string;
  fogNear: number;
  fogFar: number;
  sun: string;
  sunIntensity: number;
  /** Direction the light comes FROM (normalized by renderer). */
  sunDir: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  exposure: number;
  /** Cloud coverage 0..1 and tint. */
  clouds?: number;
  cloudTint?: string;
  /** Strength of sky-derived image based lighting (default 0.55). */
  envIntensity?: number;
  /** Material palette overrides: material id -> hex color. */
  palette?: Record<string, string>;
}

export interface MapDef {
  id: string;
  name: string;
  tagline: string;
  theme: ThemeDef;
  brushes: BrushDef[];
  spawns: SpawnDef[];
  royale?: {
    chests: ChestDef[];
    landmarks: [string,number,number][];
    /** Half the width of the square arena in metres (the storm and minimap are scaled to it). */
    half: number;
    /** Match length in seconds (default ROYALE_SECONDS). The storm timings stretch to fit. */
    seconds?: number;
  };
  /** 1v1: one fixed spawn per side (otherwise team spawns are used). */
  duelSpawns?: [SpawnDef, SpawnDef];
  /** Breach: attacker and defender spawns (by side, not team) and the sites the Core can be armed in. */
  breach?: { attack: SpawnDef[]; defend: SpawnDef[]; sites: SiteDef[] };
  trial?: TrialDef;
  targets?: TargetDef[];
  killY: number;
  gravityScale?: number;
  /** Modes this map supports. */
  modes: ('royale' | 'ffa' | 'tdm' | 'duel' | 'trial' | 'range' | 'breach')[];
  /** Scenery the client draws over invisible collision trunks: [x, z, height]. */
  decor?: { trees?: [number, number, number][]; cacti?: [number, number, number][] };
  /** Camera path for benchmarks and map previews: [x,y,z, lookX,lookY,lookZ]. */
  menuCam?: [number, number, number, number, number, number][];
}
