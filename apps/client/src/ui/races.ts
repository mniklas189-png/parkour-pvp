import { RACE_CAPACITY, type RaceFormat } from '@vr/shared';
import type { GameSession } from '../game/session';
import { fmtTime, h } from './dom';
import { medal } from './trialHud';

export function raceLabel(format: RaceFormat) {
  return format === '1v1' ? '1v1 race' : 'Multiplayer race';
}

export function raceRoom(s: GameSession, cover: string, copy: (invite: boolean) => void, leave: () => void) {
  const { localId, map, cfg, isPublic, roomCode } = s.t;
  const format = cfg.race!, snap = s.latest;
  const roster = [...s.roster.values()];
  const ended = snap?.phase === 'ended', result = s.trialResult;
  const waiting = !ended && !result;
  const ready = s.roster.get(localId)?.ready;
  const rows = snap?.race?.rows ?? [];
  const me = rows.find(row => row.id === localId);
  const gates = map.trial!.checkpoints.length;
  const action = ready ? 'Cancel ready' : waiting ? 'Ready up' : 'Race again';
  const rank = me?.place ?? 1;
  const tied = rows.some(row => row.id !== localId && row.place === rank);
  const place = (tied ? 'Joint ' : '') + rank + (['th','st','nd','rd'][rank] ?? 'th') + ' place';
  return h('div', { class: 'screen br-lobby race-room', style: cover },
    h('div', { class: 'br-panel' },
      h('div', { class: 'br-host' },
        h('div', { class: 'mono' }, raceLabel(format).toUpperCase(), '  /  ', isPublic ? 'PUBLIC' : 'PRIVATE'),
        h('h2', null, waiting ? map.name : result ? place : 'Time’s up'),
        waiting ? h('div', { class: 'race-invite' },
          h('span', null, 'Room code'), h('strong', { class: 'br-code' }, roomCode),
          h('div', { class: 'row' },
            h('button', { class: 'btn small', onclick: () => copy(false) }, 'Copy code'),
            h('button', { class: 'btn small', onclick: () => copy(true) }, 'Copy invite')))
          : h('div', { class: 'race-final mono' }, result ? fmtTime(result.time) : (me?.splits.length ?? 0) + ' / ' + gates + ' gates',
            result && h('small', null, medal(result.time, map), '  ·  +', result.credits, ' CR')),
        h('p', null, waiting
          ? (isPublic ? 'Finding runners. ' : 'Invite friends with the code. ') +
            (format === '1v1' ? 'The countdown starts when both runners are ready.' : 'Ready up once your group is here. All runners must be ready to start (2–8).')
          : ended ? 'Ready up to race again on ' + map.name + '.' : 'Waiting for the other runners · ' + Math.ceil(snap!.timeLeft) + 's left'),
        h('div', { class: 'row' },
          (waiting || ended) && h('button', { class: 'btn primary race-ready', onclick: () => s.t.setReady?.(!ready) }, action),
          h('button', { class: 'btn race-exit', onclick: leave }, waiting ? 'Leave' : 'Courses'))),
      h('div', { class: 'br-roster' },
        h('div', { class: 'mono' }, waiting ? roster.length + ' / ' + RACE_CAPACITY[format] + ' RUNNERS' : map.name.toUpperCase() + '   /   ' + (ended ? 'RESULTS' : 'LIVE')),
        waiting ? roster.map(p => h('div', { class: 'br-member' + (p.id === localId ? ' me' : '') },
          h('i', null, p.name[0]?.toUpperCase()), h('b', null, p.name, p.id === localId ? ' (you)' : ''),
          h('span', { class: 'mono' + (p.ready ? ' checked' : '') }, p.ready ? 'READY' : 'WAITING')))
        : rows.map(p => {
          const finish = p.splits[gates - 1];
          const status = p.left ? 'LEFT' : s.roster.get(p.id)?.ready ? 'READY' : '';
          return h('div', { class: 'br-member' + (p.id === localId ? ' me' : '') },
            h('i', null, finish !== undefined || !ended ? p.place : '–'),
            h('b', null, p.name, p.id === localId ? ' (you)' : ''),
            h('span', { class: 'mono checked' }, status),
            h('span', { class: 'mono' }, finish !== undefined ? fmtTime(finish) : ended ? 'DNF' : p.splits.length + '/' + gates));
        }))));
}
