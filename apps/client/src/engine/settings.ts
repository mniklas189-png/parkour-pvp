/**
 * Persistent user settings (localStorage). Everything the settings menu exposes lives here.
 */
export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export type CrosshairStyle = 'cross' | 'dot' | 'circle' | 'chevron';

export interface Keybinds {
  forward: string; back: string; left: string; right: string;
  jump: string; crouch: string; sprint: string; reload: string; swap: string; slot1: string; slot2: string; slot3: string;
  inventory: string; use: string; heal: string; scoreboard: string; pause: string; camera: string; inspect: string; emote: string; chat: string;
}

export interface TouchButtonLayout { x: number; y: number; size: number }

export interface Settings {
  // controls
  sensitivity: number;
  adsSensitivity: number;
  /** Multiplier for magnified optics (sniper scope), relative to zoom-normalized sensitivity. */
  scopeSensitivity: number;
  invertY: boolean;
  rawInput: boolean;
  toggleSprint: boolean;
  autoSprint: boolean;
  toggleCrouch: boolean;
  toggleAds: boolean;
  keys: Keybinds;
  // controller
  padSensitivity: number;
  padDeadzone: number;
  aimAssist: boolean;
  // touch
  touchSensitivity: number;
  touchOpacity: number;
  touchScale: number;
  gyro: boolean;
  gyroSensitivity: number;
  touchLayout: Record<string, TouchButtonLayout>;
  // video
  quality: Quality;
  fov: number;
  renderScale: number;
  dynamicResolution: boolean;
  /** Visible bullet streaks. */
  tracers: 'off' | 'enemy' | 'all';
  targetFps: number;
  fpsCap: number;
  shadows: boolean;
  viewBob: boolean;
  speedFov: boolean;
  showFps: boolean;
  showPing: boolean;
  showSpeed: boolean;
  renderer: 'webgl' | 'webgpu';
  fullscreen: boolean;
  ambientOcclusion: boolean;
  bloom: boolean;
  // audio
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
  hitSoundVolume: number;
  // crosshair
  crosshair: {
    style: CrosshairStyle; color: string; size: number; gap: number; thickness: number; outline: boolean; dot: boolean; dynamic: boolean; opacity: number;
  };
  // gameplay
  playerName: string;
  loadout: [string, string];
  damageNumbers: boolean;
  colorblind: 'off' | 'protan' | 'deutan' | 'tritan';
  teamColors: { friend: string; enemy: string };
  haptics: boolean;
  uiScale: number;
  highContrastHud: boolean;
  soundCues: boolean;
  /** Show chat messages in matches. */
  chat: boolean;
  /** Mask profanity in chat. */
  chatFilter: boolean;
  version: number;
  reduceMotion: boolean;
  tutorialSeen: boolean;
}

export const DEFAULT_KEYS: Keybinds = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD',
  jump: 'Space', crouch: 'KeyC', sprint: 'ShiftLeft', reload: 'KeyR', swap: 'KeyQ', slot1: 'Digit1', slot2: 'Digit2', slot3: 'Digit3',
  inventory: 'KeyI', use: 'KeyF', heal: 'KeyH', scoreboard: 'Tab', pause: 'Escape', camera: 'KeyV', inspect: 'KeyT', emote: 'KeyB', chat: 'Enter',
};

const isTouch = typeof window !== 'undefined' && (('ontouchstart' in window) || navigator.maxTouchPoints > 0) && matchMedia('(pointer: coarse)').matches;

export const DEFAULT_SETTINGS: Settings = {
  sensitivity: 1.0, adsSensitivity: 0.85, scopeSensitivity: 1.0, invertY: false, rawInput: true, toggleSprint: false, autoSprint: true, toggleCrouch: false, toggleAds: false,
  keys: DEFAULT_KEYS,
  padSensitivity: 1.0, padDeadzone: 0.15, aimAssist: true,
  touchSensitivity: 1.0, touchOpacity: 0.55, touchScale: 1.0, gyro: false, gyroSensitivity: 1.0, touchLayout: {},
  quality: isTouch ? 'low' : 'high', fov: 103, renderScale: isTouch ? 0.8 : 1.0, dynamicResolution: true, tracers: 'off', targetFps: isTouch ? 60 : 144, fpsCap: 0,
  shadows: !isTouch, viewBob: true, speedFov: true, showFps: true, showPing: true, showSpeed: true, renderer: 'webgl', fullscreen: false, ambientOcclusion: !isTouch, bloom: !isTouch,
  masterVolume: 0.8, sfxVolume: 0.9, musicVolume: 0.5, hitSoundVolume: 0.8,
  crosshair: { style: 'cross', color: '#f2f0eb', size: 7, gap: 4, thickness: 2, outline: true, dot: false, dynamic: true, opacity: 1 },
  playerName: '', loadout: ['kestrel', 'p9'], damageNumbers: true, colorblind: 'off', reduceMotion: typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches, tutorialSeen: false,
  teamColors: { friend: '#5b9bd5', enemy: '#e0533f' }, version: 2,
  haptics: true, uiScale: 1, highContrastHud: false, soundCues: false, chat: true, chatFilter: true,
};

const KEY = 'vr.settings.v1';
type Listener = (s: Settings, external?: boolean) => void;
const listeners = new Set<Listener>();

function deepMerge<T>(base: T, over: any): T {
  if (!over || typeof over !== 'object') return base;
  const out: any = Array.isArray(base) ? [...(base as any)] : { ...base };
  for (const k of Object.keys(over)) {
    const bv = (base as any)[k];
    out[k] = bv && typeof bv === 'object' && !Array.isArray(bv) ? deepMerge(bv, over[k]) : over[k];
  }
  return out;
}

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return deepMerge(structuredClone(DEFAULT_SETTINGS), JSON.parse(raw));
  } catch { /* ignore */ }
  return structuredClone(DEFAULT_SETTINGS);
}

export const settings: Settings = load();
// --- migrations ---
if ((settings.version ?? 1) < 2) {
  // v2: Ctrl conflicts with browser shortcuts (Ctrl+W closes the tab) -> crouch moves to C; lime accent retired.
  if (settings.keys.crouch === 'ControlLeft' || settings.keys.crouch === 'ControlRight') settings.keys.crouch = 'KeyC';
  if (settings.crosshair.color.toLowerCase() === '#c6ff2e') settings.crosshair.color = '#f2f0eb';
  settings.version = 2;
  try { localStorage.setItem('vr.settings.v1', JSON.stringify(settings)); } catch { /* ignore */ }
}
if (!settings.playerName) {
  settings.playerName = 'Runner' + Math.floor(100 + Math.random() * 900);
  saveSettings();
}

if (typeof window !== 'undefined') window.addEventListener('storage', e => {
  if (e.key !== KEY || !e.newValue) return;
  Object.assign(settings, load());
  listeners.forEach(l => l(settings, true));
});

export function saveSettings() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* ignore */ }
  listeners.forEach((l) => l(settings));
}
export function onSettings(l: Listener) { listeners.add(l); return () => listeners.delete(l); }
export function resetSettings(section?: keyof Settings) {
  if (section) (settings as any)[section] = structuredClone((DEFAULT_SETTINGS as any)[section]);
  else Object.assign(settings, structuredClone(DEFAULT_SETTINGS), { playerName: settings.playerName });
  saveSettings();
}
export const IS_TOUCH = isTouch;

export const QUALITY_PRESETS: Record<Quality, { shadowMap: number; pixelRatio: number; aa: boolean; anisotropy: number; fogScale: number }> = {
  low: { shadowMap: 0, pixelRatio: 1, aa: false, anisotropy: 1, fogScale: 0.7 },
  medium: { shadowMap: 1024, pixelRatio: 1.25, aa: false, anisotropy: 4, fogScale: 0.9 },
  high: { shadowMap: 2048, pixelRatio: 1.5, aa: true, anisotropy: 8, fogScale: 1 },
  ultra: { shadowMap: 4096, pixelRatio: 2, aa: true, anisotropy: 16, fogScale: 1.15 },
};

/** Colorblind-safe team color presets. */
export const TEAM_PRESETS: Record<string, { friend: string; enemy: string }> = {
  default: { friend: '#5b9bd5', enemy: '#e0533f' },
  deutan: { friend: '#4a90e2', enemy: '#f0a030' },
  protan: { friend: '#3f8fd8', enemy: '#e8c040' },
  tritan: { friend: '#38b2a8', enemy: '#e04a6a' },
};

export function keyLabel(code: string) { return code.replace(/^Key|^Digit/, '').replace('ControlLeft', 'L-CTRL').replace('ControlRight', 'R-CTRL').replace('ShiftLeft', 'L-SHIFT').replace('ShiftRight', 'R-SHIFT').replace('AltLeft', 'L-ALT').replace('Space', 'SPACE').toUpperCase(); }

/** A short pulse for touch screens that support vibration. */
export function haptic(ms: number) {
  if (settings.haptics && IS_TOUCH && navigator.vibrate) {
    try { navigator.vibrate(ms); } catch { /* Vibration may be disabled by the browser. */ }
  }
}
