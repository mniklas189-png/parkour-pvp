/** Local player profile & statistics (persisted in localStorage). */
export interface Profile {
  matches: number; wins: number; kills: number; deaths: number; shots: number; hits: number; headshots: number;
  playtime: number; bestStreak: number; weaponKills: Record<string, number>;
  trials: Record<string, { time: number; splits: number[]; date: number }>;
  xp: number;
}

const KEY = 'vr.profile.v1';
function load(): Profile {
  const base: Profile = { matches: 0, wins: 0, kills: 0, deaths: 0, shots: 0, hits: 0, headshots: 0, playtime: 0, bestStreak: 0, weaponKills: {}, trials: {}, xp: 0 };
  try { const raw = localStorage.getItem(KEY); if (raw) return { ...base, ...JSON.parse(raw) }; } catch { /* */ }
  return base;
}
export const profile: Profile = load();
if (typeof window !== 'undefined') window.addEventListener('storage', e => {
  if (e.key === KEY) Object.assign(profile, load());
});
export function saveProfile() { try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch { /* */ } }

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
export function loadGhost(mapId: string): number[] | null { try { const r = localStorage.getItem('vr.ghost.' + mapId); return r ? JSON.parse(r) : null; } catch { return null; } }

export function level(xp: number) { let l = 1, need = 1000, x = xp; while (x >= need) { x -= need; l++; need = Math.round(need * 1.15); } return { level: l, progress: x / need }; }
