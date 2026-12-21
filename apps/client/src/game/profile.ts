import { ArtKind, PROFILE_ART } from '@vr/shared';
import { owns } from './shop';

function available(kind: ArtKind, id: unknown): id is string {
  return typeof id === 'string' && PROFILE_ART[kind].some(i => i.id === id) && owns(kind, id);
}

export function selectArt(kind: ArtKind, id: string) {
  if (!available(kind, id)) return false;
  profile[kind] = id;
  saveProfile();
  return true;
}

/** Local player profile & statistics (persisted in localStorage). */
export interface Profile {
  matches: number; wins: number; kills: number; deaths: number; shots: number; hits: number; headshots: number;
  playtime: number; bestStreak: number; weaponKills: Record<string, number>;
  trials: Record<string, { time: number; splits: number[]; date: number }>;
  xp: number;
  portrait: string;
  background: string;
  lobbySlot: 0 | 1;
}

const KEY = 'vr.profile.v1';
const fresh = (): Profile => ({ portrait: 'runner', background: 'afterglow', lobbySlot: 0, matches: 0, wins: 0, kills: 0, deaths: 0, shots: 0, hits: 0, headshots: 0, playtime: 0, bestStreak: 0, weaponKills: {}, trials: {}, xp: 0 });
/** Check a saved profile (from this device or from an account). */
function normalize(data: unknown): Profile {
  const p = fresh();
  if (!data || typeof data !== 'object' || Array.isArray(data)) return p;
  const d = data as Record<string, unknown>;
  for (const k of Object.keys(p) as (keyof Profile)[]) {
    const v = d[k];
    if (k === 'portrait' || k === 'background') { if (available(k, v)) p[k] = v; }
    else if (k === 'lobbySlot') p.lobbySlot = v === 1 ? 1 : 0;
    else if (typeof p[k] === 'number') { if (Number.isFinite(v)) (p as any)[k] = v; }
    else if (v && typeof v === 'object' && !Array.isArray(v)) (p as any)[k] = v;
  }
  return p;
}
function load(): Profile {
  try { const raw = localStorage.getItem(KEY); if (raw) return normalize(JSON.parse(raw)); } catch { /* */ }
  return fresh();
}
export const profile: Profile = load();
const listeners = new Set<() => void>();
export function onProfile(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn); }
if (typeof window !== 'undefined') window.addEventListener('storage', e => {
  if (e.key === KEY) Object.assign(profile, load());
});
export function saveProfile() {
  try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch { /* */ }
  for (const f of listeners) f();
}
/** Swap in another profile (an account's, or the guest one when signing out). Null starts fresh. */
export function replaceProfile(data: unknown) {
  Object.assign(profile, normalize(data));
  saveProfile();
}

export function recordMatch(r: { won: boolean; kills: number; deaths: number; headshots: number; mode: string }, shots: number, hits: number) {
  if (r.mode !== 'royale' && r.mode !== 'ffa' && r.mode !== 'tdm' && r.mode !== 'duel') return;
  profile.matches++;
  if (r.won) profile.wins++;
  profile.kills += r.kills; profile.deaths += r.deaths; profile.shots += shots; profile.hits += hits; profile.headshots += r.headshots;
  profile.xp += r.kills * 100 + (r.won ? 500 : 150);
  saveProfile();
}

export function trialPR(mapId: string) { return profile.trials[mapId]; }
export function recordTrial(mapId: string, time: number, splits: number[]) {
  profile.trials[mapId] = { time, splits: splits.slice(), date: Date.now() };
  saveProfile();
}
export function saveGhost(mapId: string, data: number[]) { try { localStorage.setItem('vr.ghost.' + mapId, JSON.stringify(data)); } catch { /* */ } }
export const GHOST_HZ = 20;
export const GHOST_LIMIT = 900;
export function loadGhost(mapId: string): number[] | null {
  const best = trialPR(mapId);
  if (!best || !Number.isFinite(best.time) || best.time > GHOST_LIMIT) return null;
  try {
    const raw = localStorage.getItem('vr.ghost.' + mapId);
    if (!raw) return null;
    const path = JSON.parse(raw);
    // Ghosts are device-local. Account sync may have supplied a different personal best.
    if (!Array.isArray(path) || path.length % 3 || Math.abs(path.length/3 - best.time*GHOST_HZ) > 1) return null;
    return path.every(Number.isFinite) ? path : null;
  } catch { return null; }
}

export function level(xp: number) { let l = 1, need = 1000, x = xp; while (x >= need) { x -= need; l++; need = Math.round(need * 1.15); } return { level: l, progress: x / need }; }
