import { WeaponId } from '@vr/shared';
import { settings, onSettings } from '../engine/settings';

/**
 * Procedural audio engine. Every sound is synthesized into an AudioBuffer at startup
 * (no audio downloads), then played through pooled voices. World sounds are spatialized
 * with HRTF panners.
 */

type SfxId = string;
const SR = 44100;

function makeRng(seed: number) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1; }

function synth(ctx: BaseAudioContext, seconds: number, fn: (t: number, rnd: () => number, st: any) => number, seed = 1, gain = 1): AudioBuffer {
  const n = Math.max(1, Math.floor(seconds * SR));
  const buf = ctx.createBuffer(1, n, SR);
  const d = buf.getChannelData(0);
  const rnd = makeRng(seed);
  const st: any = { lp: 0, lp2: 0, hp: 0, ph: 0, prev: 0 };
  let peak = 0;
  for (let i = 0; i < n; i++) { const v = fn(i / SR, rnd, st); d[i] = v; peak = Math.max(peak, Math.abs(v)); }
  const norm = peak > 0 ? gain / peak : 1;
  for (let i = 0; i < n; i++) d[i] *= norm;
  // tiny fade-out to avoid clicks
  const f = Math.min(n, 256);
  for (let i = 0; i < f; i++) d[n - 1 - i] *= i / f;
  return buf;
}

const lp = (st: any, k: string, x: number, a: number) => (st[k] = (st[k] ?? 0) + a * (x - (st[k] ?? 0)));
const env = (t: number, a: number, d: number) => (t < a ? t / a : Math.exp(-(t - a) / d));

interface GunVoice { body: number; decay: number; tail: number; crack: number; thump: number; gain: number }
const GUN: Record<Exclude<WeaponId, 'knife'>, GunVoice> = {
  kestrel: { body: 0.35, decay: 0.06, tail: 0.32, crack: 0.8, thump: 110, gain: 0.85 },
  halberd: { body: 0.32, decay: 0.07, tail: 0.38, crack: 0.9, thump: 95, gain: 0.9 },
  wisp: { body: 0.45, decay: 0.04, tail: 0.2, crack: 0.6, thump: 140, gain: 0.7 },
  breaker: { body: 0.18, decay: 0.14, tail: 0.6, crack: 0.5, thump: 60, gain: 1.0 },
  longbow: { body: 0.15, decay: 0.12, tail: 1.1, crack: 1.0, thump: 55, gain: 1.0 },
  p9: { body: 0.5, decay: 0.045, tail: 0.22, crack: 0.7, thump: 150, gain: 0.7 },
  rook: { body: 0.22, decay: 0.1, tail: 0.55, crack: 0.9, thump: 70, gain: 0.95 },
  vandal: { body: 0.38, decay: 0.075, tail: 0.42, crack: 0.75, thump: 85, gain: 0.92 },
  talon: { body: 0.26, decay: 0.09, tail: 0.75, crack: 0.95, thump: 70, gain: 0.95 },
  hornet: { body: 0.48, decay: 0.038, tail: 0.18, crack: 0.6, thump: 165, gain: 0.68 },
};

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private ui!: GainNode;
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
    this.applyVolumes();
    onSettings(() => this.applyVolumes());
    this.build();
    this.ready = true;
  }

  private applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = settings.masterVolume;
    this.sfx.gain.value = settings.sfxVolume;
    this.ui.gain.value = settings.hitSoundVolume;
  }

  private build() {
    const c = this.ctx!;
    for (const [id, g] of Object.entries(GUN) as [WeaponId, GunVoice][]) {
      for (let v = 0; v < 3; v++) {
        this.bufs.set(`gun_${id}_${v}`, synth(c, g.tail + 0.1, (t, r, st) => {
          const crack = r() * env(t, 0.0005, 0.006) * g.crack;
          const bodyN = lp(st, 'a', r(), g.body) * env(t, 0.001, g.decay) * 2.4;
          st.ph += (g.thump * (1 + 2.5 * Math.exp(-t * 60)) * 2 * Math.PI) / SR;
          const thump = Math.sin(st.ph) * env(t, 0.001, g.decay * 1.3) * 0.9;
          const tail = lp(st, 'b', r(), 0.04) * env(t, 0.01, g.tail * 0.45) * 2.2;
          return crack + bodyN + thump + tail;
        }, 11 + v * 7 + id.length * 13, g.gain));
      }
    }
    this.bufs.set('dry', synth(c, 0.08, (t, r) => (t < 0.004 ? r() : 0) + Math.sin(t * 2 * Math.PI * 1800) * env(t, 0.001, 0.01) * 0.4, 5, 0.4));
    const click = (f: number, d: number, seed: number, g = 0.5) => synth(c, d * 6, (t, r, st) => lp(st, 'a', r(), 0.5) * env(t, 0.0005, d) + Math.sin(t * 2 * Math.PI * f) * env(t, 0.0005, d * 0.6) * 0.5, seed, g);
    this.bufs.set('mag_out', click(900, 0.02, 21, 0.5));
    this.bufs.set('mag_in', click(500, 0.03, 22, 0.6));
    this.bufs.set('rack', synth(c, 0.25, (t, r, st) => (t < 0.08 ? lp(st, 'a', r(), 0.4) * env(t, 0.001, 0.02) : lp(st, 'b', r(), 0.6) * env(t - 0.11, 0.001, 0.025) * (t > 0.11 ? 1 : 0)), 23, 0.6));
    this.bufs.set('shell', click(1400, 0.015, 24, 0.4));
    this.bufs.set('slash', synth(c, 0.31, (t, r, st) => (lp(st, 'a', r(), .14 + t) + .09 * Math.sin(st.ph += 2 * Math.PI * (980 - t * 2800) / SR)) * env(t, .045, .055), 17, .65));
    this.bufs.set('switch', synth(c, 0.18, (t, r, st) => lp(st, 'a', r(), 0.25) * env(t, 0.01, 0.05), 25, 0.35));
    for (let v = 0; v < 4; v++) this.bufs.set(`step_${v}`, synth(c, 0.14, (t, r, st) => lp(st, 'a', r(), 0.18 + v * 0.03) * env(t, 0.002, 0.03) + Math.sin(t * 2 * Math.PI * (70 + v * 8)) * env(t, 0.001, 0.025) * 0.6, 30 + v, 0.45));
    this.bufs.set('jump', synth(c, 0.25, (t, r, st) => lp(st, 'a', r(), 0.08 + t * 0.3) * env(t, 0.02, 0.07), 40, 0.35));
    this.bufs.set('djump', synth(c, 0.35, (t, r, st) => lp(st, 'a', r(), 0.25) * env(t, 0.005, 0.09) + Math.sin(st.ph += (2 * Math.PI * (180 + t * 600)) / SR) * env(t, 0.002, 0.06) * 0.4, 41, 0.5));
    this.bufs.set('land', synth(c, 0.3, (t, r, st) => lp(st, 'a', r(), 0.1) * env(t, 0.002, 0.05) + Math.sin(st.ph += (2 * Math.PI * (60 - t * 60)) / SR) * env(t, 0.001, 0.07), 42, 0.7));
    this.bufs.set('mantle', synth(c, 0.3, (t, r, st) => lp(st, 'a', r(), 0.2) * env(t, 0.03, 0.08), 43, 0.4));
    this.bufs.set('pad', synth(c, 0.7, (t, r, st) => Math.sin(st.ph += (2 * Math.PI * (120 + t * 900)) / SR) * env(t, 0.005, 0.25) * 0.6 + lp(st, 'a', r(), 0.3) * env(t, 0.005, 0.2) * 0.5, 44, 0.7));
    this.bufs.set('slide_loop', synth(c, 2, (t, r, st) => lp(st, 'a', r(), 0.12) + lp(st, 'b', r(), 0.5) * 0.2, 45, 0.6));
    this.bufs.set('wind_loop', synth(c, 3, (t, r, st) => lp(st, 'a', lp(st, 'c', r(), 0.05), 0.5) * (1 + 0.3 * Math.sin(t * 2.1)), 46, 0.8));
    this.bufs.set('hit', synth(c, 0.08, (t) => Math.sin(t * 2 * Math.PI * 2400) * env(t, 0.0005, 0.018), 50, 0.6));
    this.bufs.set('hit_head', synth(c, 0.25, (t) => (Math.sin(t * 2 * Math.PI * 3300) + Math.sin(t * 2 * Math.PI * 4950) * 0.5) * env(t, 0.0005, 0.06), 51, 0.6));
    this.bufs.set('kill', synth(c, 0.45, (t) => Math.sin(t * 2 * Math.PI * (t < 0.08 ? 880 : 1320)) * env(t % 0.08 + (t < 0.08 ? 0 : 0.0), 0.002, t < 0.08 ? 0.05 : 0.12) * (t < 0.08 ? 0.8 : 1), 52, 0.6));
    this.bufs.set('hurt', synth(c, 0.25, (t, r, st) => lp(st, 'a', r(), 0.06) * env(t, 0.002, 0.06) + Math.sin(t * 2 * Math.PI * 55) * env(t, 0.002, 0.08), 53, 0.7));
    this.bufs.set('impact', synth(c, 0.12, (t, r, st) => lp(st, 'a', r(), 0.6) * env(t, 0.0005, 0.015), 54, 0.4));
    this.bufs.set('ui_hover', synth(c, 0.04, (t) => Math.sin(t * 2 * Math.PI * 1800) * env(t, 0.001, 0.008), 60, 0.15));
    this.bufs.set('ui_click', synth(c, 0.08, (t) => Math.sin(t * 2 * Math.PI * (1200 - t * 4000)) * env(t, 0.001, 0.02), 61, 0.3));
    this.bufs.set('cp', synth(c, 0.5, (t) => (Math.sin(t * 2 * Math.PI * 1046) * (t < 0.1 ? 1 : 0) + Math.sin(t * 2 * Math.PI * 1568) * (t >= 0.1 ? 1 : 0)) * env(t % 0.1, 0.002, 0.08), 62, 0.5));
    this.bufs.set('spawn', synth(c, 0.6, (t, r, st) => Math.sin(st.ph += (2 * Math.PI * (300 + t * 500)) / SR) * env(t, 0.05, 0.2) * 0.5, 63, 0.4));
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
    const v = Math.floor(Math.random() * 3);
    const rate = 0.96 + Math.random() * 0.08;
    if (local) this.play(`gun_${id}_${v}`, 0.55, rate);
    else this.play3d(`gun_${id}_${v}`, x, y, z, 0.9, rate, 10);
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
      if (vol <= 0.001) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.bufs.get(id + '_loop')!;
      src.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.sfx);
      src.start();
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
