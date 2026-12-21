import { BrushDef } from '../physics/brush';

export interface SpawnDef { p: [number, number, number]; yaw: number; team?: 0 | 1 }

/** A Battle Royale chest. Gold chests are rarer and hold better loot. */
export interface ChestDef { x: number; y: number; z: number; gold?: boolean }

export interface CheckpointDef {
  p: [number, number, number];
  s: [number, number, number];
  /** A movement cue on the approach to this gate. */
  cue?: string;
  /** Override the heading toward the next gate, e.g. to line up with a launch pad. */
  exitYaw?: number;
}

/** A curtain of horizontal beams. Heights are measured from the track surface. */
export interface LaserGrid {
  x: number; y: number; z: number; width: number;
  bottom: number; top: number;
}

export interface TrialDef {
  lasers?: LaserGrid[];
  /** Flight hoops perpendicular to the -Z launch lane. */
  hoops?: { x: number; y: number; z: number; radius: number }[];
  start: SpawnDef;
  /** Only dedicated tracks grant gate boosts. Classic routes preserve their original physics. */
  difficulty?: 'Easy' | 'Medium' | 'Hard' | 'Expert';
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
  /** Enclosed duel court half-extents for boundary signage. */
  court?: [number, number];
  /** 1v1: one fixed spawn per side (otherwise team spawns are used). */
  duelSpawns?: [SpawnDef, SpawnDef];
  trial?: TrialDef;
  targets?: TargetDef[];
  killY: number;
  gravityScale?: number;
  /** Modes this map supports. */
  modes: ('royale' | 'ffa' | 'tdm' | 'duel' | 'trial' | 'range')[];
  /** Scenery the client draws over invisible collision trunks: [x, z, height]. */
  decor?: { trees?: [number, number, number][]; cacti?: [number, number, number][] };
  /** Camera path for benchmarks and map previews: [x,y,z, lookX,lookY,lookZ]. */
  menuCam?: [number, number, number, number, number, number][];
}
