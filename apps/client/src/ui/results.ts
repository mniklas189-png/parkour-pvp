import type { MatchResult } from '../game/session';
import { settings } from '../engine/settings';
import { h, sparks } from './dom';
import { ICONS } from './icons';
import './results.css';

interface Actions {
  replay?: () => void;
  stay?: () => void;
  leave: () => void;
}

const icon = (svg: string) => h('i', { 'aria-hidden': 'true', innerHTML: svg });

const teamMode = (mode: string) => mode === 'duel' || mode === 'tdm' || mode === 'breach';

export function matchOutcome(r: MatchResult) {
  if (r.mode === 'royale') return r.won ? 'LAST RUNNER STANDING' : `#${r.placement} FINISH`;
  if (r.won) return 'VICTORY';
  return teamMode(r.mode) && r.teamScores[0] === r.teamScores[1] ? 'DRAW' : 'DEFEAT';
}

function standings(r: MatchResult, localId: number, teams: boolean) {
  const firstColumn = r.mode === 'duel' ? 'Rounds' : teams ? 'Team' : '#';
  return h('div', { class: 'end-board', tabindex: 0,
    // Let the browser scroll this table before menu navigation handles arrow keys.
    onkeydown: (event: KeyboardEvent) => {
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') event.stopPropagation();
    },
  },
    h('table', { 'aria-label': 'Final standings' },
      h('thead', null, h('tr', null,
        ...[firstColumn, 'Player', 'Kills', 'Deaths', 'Score'].map(label => h('th', { scope: 'col' }, label)))),
      h('tbody', null, r.roster.map((player, index) => {
        const mine = player.id === localId;
        const ally = player.team === r.myTeam;
        return h('tr', { class: mine ? 'me' : '' },
          h('td', null, teams
            ? h('span', { class: ally ? 'ally' : 'rival' }, r.mode === 'duel' ? r.teamScores[player.team] : ally ? 'Ally' : 'Rival')
            : player.placement ?? index + 1),
          h('th', { scope: 'row' }, h('div', null,
            h('span', { title: player.name }, player.name), mine && h('small', null, 'You'))),
          h('td', null, player.kills), h('td', null, player.deaths), h('td', null, player.score));
      }))));
}

export function resultsScreen(r: MatchResult, mode: { name: string; icon: string }, localId: number, actions: Actions) {
  const teams = teamMode(r.mode);
  const royale = r.mode === 'royale';
  const stat = (label: string, value: string | number) =>
    h('div', null, h('dt', null, label), h('dd', null, value));
  const primary = actions.replay ?? actions.stay;

  return h('div', { class: `screen results-screen${settings.reduceMotion ? ' still' : ''}${r.won ? ' won' : ''}` },
    r.won && !settings.reduceMotion && sparks(),
    h('section', { class: 'end', 'aria-labelledby': 'match-outcome' },
      h('header', null,
        h('div', { class: 'end-mode' }, icon(mode.icon), mode.name, h('span', null, r.mapName)),
        h('h1', { class: royale && r.won ? 'end-res long' : 'end-res', id: 'match-outcome' }, matchOutcome(r)),
        h('div', { class: 'end-score' },
          r.won && icon(ICONS.trophy),
          teams ? [
            h('span', { class: 'ally' }, r.mode === 'duel' ? 'You' : 'Your team'),
            h('b', null, r.teamScores[r.myTeam]), h('em', null, '–'), h('b', null, r.teamScores[1 - r.myTeam]),
            h('span', { class: 'rival' }, r.mode === 'duel' ? 'Rival' : 'Rivals'),
          ] : [
            (!royale || r.won) && h('b', null, '#' + r.placement),
            (!royale || r.won) && h('span', null, 'of ' + r.roster.length),
            h('strong', null, r.won ? r.winnerName : 'Winner · ' + r.winnerName),
          ])),
      h('dl', { class: 'end-stats', 'aria-label': 'Your performance' },
        stat('Kills', r.kills), stat('Deaths', r.deaths),
        stat('Accuracy', Math.round(r.accuracy * 100) + '%'), stat('Headshots', r.headshots),
        r.credits ? h('div', { class: 'cr-earned' }, h('dt', null, 'Credits'), h('dd', null, icon(ICONS.credit), '+' + r.credits)) : null),
      standings(r, localId, teams),
      h('footer', null,
        primary && h('button', { class: 'btn primary', onclick: primary }, icon(ICONS.play), h('span', null, actions.replay ? 'Play again' : 'Stay')),
        h('button', { class: 'btn', onclick: actions.leave }, icon(ICONS.exit), h('span', null, 'Main menu')),
        !actions.replay && h('small', null, royale ? 'Returning to lobby…' : 'Next match starts shortly…'))));
}
