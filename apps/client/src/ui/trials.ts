import { BOOST_STEP, GATE_SPEED, MAPS, MAX_BOOST, type MapDef } from '@vr/shared';
import { audio } from '../audio/audio';
import { keyLabel, settings } from '../engine/settings';
import type { Device } from '../input/input';
import { trialPR } from '../game/profile';
import type { TrialResult } from '../game/session';
import { h, fmtTime } from './dom';
import { ICONS } from './icons';
import { delta, medal, medals } from './trialHud';

const courses = Object.values(MAPS).filter(m => m.trial);
const tracks = courses.filter(m => m.trial!.difficulty);
const newTracks = new Set(['cloudbreak', 'foundry', 'deadlock']);
const classic = courses.filter(m => !m.trial!.difficulty);
const cover = (map: MapDef) => h('img', { alt: '', src: import.meta.env.BASE_URL + 'maps/' + map.id + '.webp' });
const icon = (svg: string) => h('i', { 'aria-hidden': 'true', innerHTML: svg });

export function coursePicker(start: (id: string) => void, online = false) {
  function card(map: MapDef) {
    const route = map.trial!, pb = trialPR(map.id);
    const rank = pb ? medal(pb.time, map) : 'GOLD';
    const onclick = () => { audio.play('ui_click', 1, 1, 'ui'); start(map.id); };
    return h('button', { class: 'tr-card', 'data-course': map.id, 'data-level': route.difficulty, onclick },
      h('span', { class: 'tr-photo' }, cover(map),
        route.difficulty && h('span', { class: 'tr-difficulty' }, route.difficulty),
        !pb && newTracks.has(map.id) && h('span', {class:'tr-new'}, 'New'),
        h('span', { class: 'tr-name' }, map.name)),
      h('span', { class: 'tr-card-body' },
        route.difficulty && h('span', { class: 'tr-desc' }, map.tagline),
        h('span', { class: 'tr-stamp', 'data-medal': rank === '—' ? 'finish' : rank.toLowerCase() },
          icon(rank === '—' ? ICONS.timer : ICONS.trophy),
          h('b', null, pb ? (rank === '—' ? 'PB' : rank + '  ·  PB') : 'Gold'),
          h('span', { class: 'mono' }, fmtTime(pb?.time ?? route.gold, !!pb)),
          h('span', { class: 'tr-gates' }, route.checkpoints.length + ' gates'))));
  }
  return h('div', { class: 'tr-picker' },
    h('div', { class: 'tr-intro' }, h('h2', null, 'Speed courses'),
      h('p', null, 'Hit each gate at ' + GATE_SPEED + ' m/s for +' + BOOST_STEP * 100 + '% speed. Chain ' + MAX_BOOST + ' for +' + MAX_BOOST * BOOST_STEP * 100 + '%.')),
    h('div', { class: 'tr-courses' }, tracks.map(card)),
    h('div', { class: 'tr-intro' }, h('h2', null, 'Classic routes'), h('p', null, online ? 'Standard movement without gate boosts.' : 'Race your best ghost with standard movement.')),
    h('div', { class: 'tr-classic' }, classic.map(card)));
}

export function trialFinish(map: MapDef, result: TrialResult, device: Device, retry: () => void, start: (id: string) => void, browse: () => void) {
  const { previous, record, time, credits, peakSpeed, recoveries } = result;
  const route = map.trial!;
  const set = route.difficulty ? tracks : classic;
  const next = set[(set.indexOf(map)+1) % set.length];
  const rank = medal(time, map);
  const target = [...medals].reverse().find(m => route[m] < time);
  const goal = target ? 'Cut ' + (time - route[target]).toFixed(3) + 's for ' + target :
    time === route.gold ? 'Gold target matched' : 'Gold beaten by ' + (route.gold - time).toFixed(3) + 's';
  const diff = previous ? time - previous.time : 0;
  const comparison = !previous ? 'First finish' : !diff ? 'Matched your best' :
    Math.abs(diff).toFixed(3) + (diff < 0 ? 's faster than your best' : 's behind your best');
  const action = (label: string, fn: () => void, primary = false, hint?: string) =>
    h('button', { class: 'btn' + (primary ? ' primary' : ''), onclick: () => { audio.play('ui_click', 1, 1, 'ui'); fn(); } },
      label, hint && h('small', null, hint));
  const splitRows = result.splits.map((split, i) => {
    const pb = previous?.splits?.[i];
    const change = pb === undefined ? undefined : split - pb;
    return h('div', { class: 'tr-row' + (i === result.splits.length-1 ? ' final' : '') },
      h('span', null, i === result.splits.length-1 ? 'Finish' : 'Gate ' + (i+1)),
      h('span', { class: 'mono' }, fmtTime(split)),
      h('span', { class: 'mono ' + (change === undefined || !change ? '' : change < 0 ? 'ahead' : 'behind') },
        change === undefined ? (split - (result.splits[i-1] ?? 0)).toFixed(3) + 's' : delta(change)));
  });
  return h('div', { class: 'screen tr-end' + (settings.reduceMotion ? ' still' : '') },
    h('div', { class: 'tr-sheet', 'data-medal': rank === '—' ? 'finish' : rank.toLowerCase() },
      h('div', { class: 'tr-finish-head' },
        h('h2', null, map.name), h('span', null, 'Time Trials'), h('b', null, icon(ICONS.credit), '+' + credits + ' CR')),
      h('div', { class: 'tr-summary' },
        h('div', { class: 'tr-result' },
          h('div', { class: 'tr-rank' }, icon(rank === '—' ? ICONS.timer : ICONS.trophy), rank === '—' ? 'Course clear' : rank),
          h('div', { class: 'tr-time mono' }, fmtTime(time)),
          h('div', { class: 'tr-comparison' }, record && h('b', null, 'New record'), comparison),
          h('div', { class: 'tr-goals' }, medals.map(m => h('div', { 'data-medal': m, class: time <= route[m] ? 'earned' : '' },
            h('b', null, m), h('span', { class: 'mono' }, fmtTime(route[m], false))))),
          h('p', null, goal)),
        h('div', { class: 'tr-splits' },
          h('div', { class: 'tr-row tr-label' }, h('span', null, 'Splits'), h('span', null, 'Time'), h('span', null, previous ? 'vs best' : 'Section')),
          splitRows,
          h('div', { class: 'tr-foot' }, h('span', null, 'Peak ', h('b', null, peakSpeed.toFixed(1) + ' m/s')),
            h('span', null, 'Recoveries ', h('b', null, recoveries))))),
      h('div', { class: 'tr-actions' },
        action('Run again', retry, true, device === 'kbm' ? keyLabel(settings.keys.use) : ''),
        action('Next course', () => start(next.id), false, next.name),
        action('Courses', browse))));
}
