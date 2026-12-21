import { BOOST_STEP, GATE_SPEED, MAX_BOOST, type MapDef, type TrialDef } from '@vr/shared';
import { keyLabel, settings } from '../engine/settings';
import { trialPR } from '../game/profile';
import type { Device } from '../input/input';
import { fmtTime, h } from './dom';
import './trials.css';

export const medals = ['gold', 'silver', 'bronze'] as const;
export function medal(time: number, map: MapDef) {
  const trial = map.trial;
  if (!trial) return '';
  return medals.find(m => time <= trial[m])?.toUpperCase() ?? '—';
}

export function delta(seconds: number) {
  return (seconds > 0 ? '+' : seconds < 0 ? '−' : '±') + Math.abs(seconds).toFixed(3);
}

/** The clock, progress strip and split card all use elapsed simulation time, including on pause. */
export class TrialHud {
  private clock = h('div', { class: 'trial-time mono' });
  private target = h('div', { class: 'tr-goal' });
  private progress = h('div', { class: 'tr-progress' });
  private count = h('b');
  private cue = h('div', { class: 'trial-sub' });
  private keys = h('div', { class: 'tr-keys' });
  private boost = h('b');
  private charge = h('div', { class: 'tr-charge' }, Array.from({length:MAX_BOOST}, () => h('i')));
  private speed = h('div', { class: 'tr-boost' }, this.boost, this.charge);
  private status = h('div', { class: 'tr-status hidden', role: 'status' });
  private best = h('span', { class: 'mono' });
  private board = h('div', { class: 'tr-board hidden' });
  private rows: HTMLElement[] = [];
  readonly root = h('div', { class: 'tr-overlay hidden' },
    h('div', { class: 'hud-trial' },
      h('div', { class: 'tr-bar' },
        h('div', { class: 'tr-total' }, this.count, this.best),
        this.clock, this.target),
      this.progress, this.cue),
    this.speed, this.status, this.keys, this.board);
  private route!: TrialDef;
  private mapId = '';
  private statusUntil = -1;
  private lastGate = -1;
  private lastBoost = -1;
  private lastDevice = '';
  private lastMedal = '';

  setMap(map: MapDef | undefined) {
    this.showBoard(false);
    this.root.classList.toggle('hidden', !map?.trial);
    if (!map?.trial) return;
    this.mapId = map.id;
    this.route = map.trial;
    this.speed.hidden = !this.route.difficulty;
    this.progress.replaceChildren(...this.route.checkpoints.map(() => h('i')));
    this.reset();
  }

  showBoard(visible: boolean) { this.board.classList.toggle('hidden', !visible); }

  reset() {
    this.statusUntil = -1;
    this.status.classList.add('hidden');
    this.lastGate = this.lastBoost = -1;
    this.lastMedal = this.lastDevice = '';
    this.clock.textContent = fmtTime(0);
    const pr = trialPR(this.mapId);
    this.best.textContent = pr ? 'PB ' + fmtTime(pr.time) : 'GATES';
    this.rows = this.route.checkpoints.map((_, i, gates) => {
      const pb = pr?.splits?.[i];
      return h('div', { class: 'tr-row' }, h('span', null, i === gates.length-1 ? 'Finish' : 'Gate ' + (i+1)),
        h('span', { class: 'mono' }, '—'), h('span', { class: 'mono' }, pb === undefined ? '—' : fmtTime(pb)));
    });
    this.board.replaceChildren(
      h('div', { class: 'tr-row tr-label' }, h('span', null, 'Splits'), h('span', null, 'Run'), h('span', null, 'Best')),
      ...this.rows);
  }

  update(time: number, index: number, boost: number, device: Device) {
    const route = this.route;
    const value = fmtTime(time);
    if (this.clock.textContent !== value) this.clock.textContent = value;
    const goal = medals.find(m => time <= route[m]) ?? 'finish';
    if (goal !== this.lastMedal) {
      this.lastMedal = goal;
      this.target.dataset.medal = goal;
      this.target.replaceChildren(h('b', null, goal), h('span', { class: 'mono' }, goal === 'finish' ? 'THE RUN' : fmtTime(route[goal], false)));
    }
    const deviceKey = device + settings.keys.heal + settings.keys.use + settings.keys.scoreboard;
    if (this.lastDevice !== deviceKey) {
      this.lastDevice = deviceKey;
      this.keys.hidden = device === 'touch';
      const keys = device === 'pad' ? ['D-pad ↓', 'R3', 'Back'] :
        [keyLabel(settings.keys.heal), keyLabel(settings.keys.use), keyLabel(settings.keys.scoreboard)];
      this.keys.replaceChildren(h('kbd', null, keys[0]), 'Last gate', h('kbd', null, keys[1]), 'Restart', h('kbd', null, keys[2]), 'Splits');
    }
    const stage = time < 0 ? -2 : index;
    if (this.lastGate !== stage) {
      this.lastGate = stage;
      this.count.textContent = index + ' / ' + route.checkpoints.length;
      Array.from(this.progress.children).forEach((el, i) => { el.className = i < index ? 'passed' : i === index ? 'next' : ''; });
      this.cue.classList.toggle('ready', time < 0);
      this.cue.textContent = time < 0 ? 'Move to start' : route.checkpoints[index]?.cue ?? 'Through the gate';
    }
    if (this.lastBoost !== boost) {
      this.lastBoost = boost;
      this.speed.classList.toggle('full', boost === MAX_BOOST);
      this.boost.textContent = boost ? (boost === MAX_BOOST ? 'Max boost' : 'Boost') + ' +' + Math.round(100 * BOOST_STEP * boost) + '%' : GATE_SPEED + ' m/s to boost';
      Array.from(this.charge.children).forEach((el,i) => el.classList.toggle('on', i < boost));
    }
    if (time >= this.statusUntil) this.status.classList.add('hidden');
  }

  split(index: number, time: number, best: number | undefined, boost: number) {
    const diff = best === undefined ? undefined : time - best;
    const detail = diff !== undefined ? delta(diff) + ' vs PB' : fmtTime(time);
    const style = diff && diff > 0 ? 'behind' : 'ahead';
    const cell = this.rows[index].children[1];
    cell.className = 'mono ' + style;
    cell.textContent = fmtTime(time);
    this.show(time, 'Gate ' + (index + 1), detail, style);
    if (boost && !settings.reduceMotion) this.charge.animate([
      { filter: 'brightness(2.1)', transform: 'scaleY(1.7)' }, { filter: 'none', transform: 'none' },
    ], { duration: 300, easing: 'ease-out' });
  }

  recover(index: number, time: number) {
    this.show(time, 'Back to gate ' + (index+1), 'Clock running', 'back');
  }

  private show(time: number, label: string, value: string, style: string) {
    this.statusUntil = time + 1.65;
    this.status.className = 'tr-status ' + style;
    this.status.replaceChildren(h('b', null, label), h('span', { class: 'mono' }, value));
    if (!settings.reduceMotion) this.status.animate([
      { opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' },
    ], { duration: 160, easing: 'ease-out' });
  }
}
