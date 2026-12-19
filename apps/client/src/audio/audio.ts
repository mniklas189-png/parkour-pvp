import { WeaponId, WEAPONS } from '@vr/shared';
import { settings, onSettings } from '../engine/settings';

/**
 * Audio engine for recorded sound effects. Every cue is a real recording shipped in
 * public/sfx (sources and licences in public/sfx/CREDITS.md, rebuilt by tools/sfx/build_sfx.py),
 * decoded once after the first user gesture and played through pooled voices.
 * World sounds are spatialized with HRTF panners.
 */

type SfxId = string;

const GUN_IDS: Exclude<WeaponId, 'knife'>[] = ['stratus', 'relay', 'helix', 'quasar', 'kestrel', 'halberd', 'wisp', 'breaker', 'longbow', 'p9', 'rook', 'vandal', 'talon', 'hornet'];
/** A weapon without its own recording borrows one from its class. */
const CLASS_GUN: Record<string, WeaponId> = { AR: 'kestrel', SMG: 'wisp', SHOTGUN: 'breaker', SNIPER: 'longbow', PISTOL: 'p9', LMG: 'vandal', DMR: 'talon', PULSE: 'helix', ARC: 'quasar' };

const SFX_FILES: SfxId[] = [
  ...GUN_IDS.map((id) => `gun_${id}`),
  'pump', 'bolt', 'mag_out', 'mag_in', 'shell', 'switch', 'slash',
  'step_0', 'step_1', 'step_2', 'step_3', 'jump', 'djump', 'land', 'mantle', 'pad', 'slide_start', 'slide_loop', 'wind_loop',
  'hit', 'hit_head', 'kill', 'hurt', 'impact',
  'ui_hover', 'ui_click', 'count_5', 'count_4', 'count_3', 'count_2', 'count_1', 'launch', 'cp', 'spawn',
  'emote_whoosh', 'emote_charge', 'emote_boom', 'emote_pop', 'emote_beat', 'emote_chime', 'emote_shimmer', 'emote_catch',
  'crate_tick', 'crate_unlock', 'reveal_rare', 'reveal_epic', 'reveal_legendary',
];
/** Loop files hold one period plus this much overlap, so looping skips any MP3 encoder padding. */
const LOOP_PAD = 0.25, LOOP_START = 0.1;

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private ui!: GainNode;
  private music!: GainNode;
  private playing = false;

  inMatch(playing: boolean) {
    this.playing = playing;
    this.applyVolumes();
  }
  private bufs = new Map<SfxId, AudioBuffer>();
  private loops = new Map<string, { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode }>();
  private voices = 0;
  ready = false;

  /** Must be called from a user gesture. */
  async unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') await this.ctx.resume(); return; }
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx({ latencyHint: 'interactive' });
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.15;
    this.master = this.ctx.createGain();
    this.sfx = this.ctx.createGain();
    this.ui = this.ctx.createGain();
    this.sfx.connect(this.master); this.ui.connect(this.master);
    this.master.connect(comp); comp.connect(this.ctx.destination);
    this.music = this.ctx.createGain();
    this.music.gain.value = 0;
    this.music.connect(this.master);
    document.addEventListener('visibilitychange', () => this.applyVolumes());
    this.applyVolumes();
    onSettings(() => this.applyVolumes());
    void this.loadFiles();
    this.ready = true;
    void this.startMusic();
  }

  private applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = settings.masterVolume;
    this.sfx.gain.value = settings.sfxVolume;
    this.ui.gain.value = settings.hitSoundVolume;
    const mix = document.hidden ? 0 : this.playing ? .12 : .55;
    this.music.gain.setTargetAtTime(settings.musicVolume * mix, this.ctx.currentTime, .12);
  }

  /** Licensed menu track (public/sfx/music_menu.mp3), looped; quieter during matches. */
  private async startMusic() {
    try {
      const res = await fetch(import.meta.env.BASE_URL + 'sfx/music_menu.mp3');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const buf = await this.ctx!.decodeAudioData(await res.arrayBuffer());
      const src = this.ctx!.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(this.music);
      src.start();
    } catch (err) { console.warn('music failed to load', err); }
  }

  private async loadFiles() {
    await Promise.all(SFX_FILES.map(async (id) => {
      try {
        const res = await fetch(import.meta.env.BASE_URL + 'sfx/' + id + '.mp3');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        if (this.ctx) this.bufs.set(id, await this.ctx.decodeAudioData(await res.arrayBuffer()));
      } catch (err) { console.warn(`sfx ${id} failed to load`, err); }
    }));
  }

  /** Non-spatial one-shot (own weapon, UI). */
  play(id: SfxId, vol = 1, rate = 1, bus: 'sfx' | 'ui' = 'sfx') {
    if (!this.ready || !this.ctx || this.voices > 48) return;
    const buf = this.bufs.get(id);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(bus === 'ui' ? this.ui : this.sfx);
    this.voices++;
    src.onended = () => { this.voices--; g.disconnect(); };
    src.start();
  }

  /** Spatialized one-shot at a world position. */
  play3d(id: SfxId, x: number, y: number, z: number, vol = 1, rate = 1, refDist = 6) {
    if (!this.ready || !this.ctx || this.voices > 48) return;
    const buf = this.bufs.get(id);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const p = this.ctx.createPanner();
    p.panningModel = settings.quality === 'low' ? 'equalpower' : 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = refDist; p.rolloffFactor = 1.1; p.maxDistance = 300;
    p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(p).connect(this.sfx);
    this.voices++;
    src.onended = () => { this.voices--; p.disconnect(); g.disconnect(); };
    src.start();
  }

  gun(id: WeaponId, local: boolean, x = 0, y = 0, z = 0) {
    let key = `gun_${id}`;
    if (!this.bufs.has(key)) {
      const borrow = CLASS_GUN[WEAPONS[id]?.cls];
      if (!borrow) return; // melee or an unknown class: no gunshot
      key = `gun_${borrow}`;
    }
    const rate = 0.95 + Math.random() * 0.1;
    if (local) this.play(key, 0.3, rate);
    else this.play3d(key, x, y, z, 0.55, rate, 10);
  }

  setListener(x: number, y: number, z: number, fx: number, fy: number, fz: number) {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    if (l.positionX) {
      const t = this.ctx.currentTime;
      l.positionX.setValueAtTime(x, t); l.positionY.setValueAtTime(y, t); l.positionZ.setValueAtTime(z, t);
      l.forwardX.setValueAtTime(fx, t); l.forwardY.setValueAtTime(fy, t); l.forwardZ.setValueAtTime(fz, t);
      l.upX.setValueAtTime(0, t); l.upY.setValueAtTime(1, t); l.upZ.setValueAtTime(0, t);
    } else {
      (l as any).setPosition(x, y, z); (l as any).setOrientation(fx, fy, fz, 0, 1, 0);
    }
  }

  /** Continuous loops (slide, wind) with smoothly controlled volume & brightness. */
  loop(id: string, vol: number, brightness = 1) {
    if (!this.ready || !this.ctx) return;
    let l = this.loops.get(id);
    if (!l) {
      const buf = this.bufs.get(id + '_loop');
      if (vol <= 0.001 || !buf) return;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = LOOP_START;
      src.loopEnd = LOOP_START + buf.duration - LOOP_PAD;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.sfx);
      src.start(0, LOOP_START + Math.random() * (buf.duration - LOOP_PAD));
      l = { src, gain, filter };
      this.loops.set(id, l);
    }
    const t = this.ctx.currentTime;
    l.gain.gain.setTargetAtTime(vol, t, 0.06);
    l.filter.frequency.setTargetAtTime(400 + 6000 * brightness, t, 0.1);
  }

  stopLoops() { for (const id of this.loops.keys()) this.loop(id, 0); }
}

export const audio = new AudioEngine();
