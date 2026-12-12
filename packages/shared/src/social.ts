/**
 * Emotes & chat (shared so the server validates exactly what clients send).
 */
import { BTN } from './movement/types';

export interface EmoteDef { id: string; name: string; /** seconds */ dur: number; price?: number; blurb?: string }
/** Full-body emotes. Append only. Index is the wire id, independent of custom wheel order. */
export const EMOTES: EmoteDef[] = [
  { id: 'backflip', name: 'Backflip', dur: 1.9 },
  { id: 'powerup', name: 'Power Up', dur: 3.0 },
  { id: 'robot', name: 'Robot', dur: 5.0 },
  { id: 'juggle', name: 'Juggle', dur: 3.4 },
  { id: 'zen', name: 'Levitate', dur: 5.0 },
  { id: 'spin', name: 'Cyclone', dur: 2.7 },
  { id: 'hype', name: 'Hype', dur: 2.8 },
  { id: 'throne', name: 'Throne', dur: 5.5 },
  { id: 'loser', name: 'Loser Dance', dur: 4.5, price: 450, blurb: 'Flash a neon L and kick to the beat. Save it for the rematch.' },
  { id: 'shuffle', name: 'Jet Shuffle', dur: 4.5, price: 350, blurb: 'Slide through a running man, then switch feet in midair.' },
  { id: 'disco', name: 'Disco Nova', dur: 5, price: 500, blurb: 'Point to the sky and spin through a shower of stardust.' },
  { id: 'dab', name: 'Double Dab', dur: 3.5, price: 250, blurb: 'Hit a pose, bounce back and snap to the other side.' },
];
export const EMOTE_COOLDOWN = 1.2;
/** Any of these buttons (or moving) ends an emote, on the client and on the server alike. */
export const EMOTE_CANCEL = BTN.FIRE | BTN.ADS | BTN.JUMP | BTN.CROUCH | BTN.RELOAD | BTN.SWAP | BTN.SLOT1 | BTN.SLOT2 | BTN.MELEE | BTN.USE;
export const emoteCancelled = (cmd: { fwd: number; right: number; buttons: number }) => cmd.fwd !== 0 || cmd.right !== 0 || (cmd.buttons & EMOTE_CANCEL) !== 0;
export const CHAT_MAX = 120;

// Light profanity filter (slurs and the most common swear words, EN + DE). Matches inside words
// written with simple leetspeak/separators, e.g. "f.u.c.k" or "sh1t".
const BAD = ['fuck', 'shit', 'bitch', 'cunt', 'nigger', 'nigga', 'faggot', 'fag', 'retard', 'whore', 'slut', 'dick', 'pussy',
  'hurensohn', 'wichser', 'fotze', 'schlampe', 'missgeburt', 'spast', 'arschloch', 'nutte'];
const WHOLE_ONLY = new Set(['fag', 'dick', 'spast', 'nutte']);
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' };
function maskBad(text: string): string {
  // map each char to a normalised letter (or '' for separators), remembering source indices
  const norm: string[] = [], idx: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i].toLowerCase();
    const n = LEET[c] ?? c;
    if (/[a-zäöüß]/.test(n)) { norm.push(n); idx.push(i); }
    else if (/[\s]/.test(c)) { norm.push(' '); idx.push(i); }
  }
  const joined = norm.join('');
  const hit = new Uint8Array(text.length);
  for (const w of BAD) {
    let k = joined.indexOf(w);
    while (k >= 0) {
      // words match at the start of a word ("fucking", "shitty"), not inside one ("scunthorpe");
      // short ambiguous ones only as a whole word ("dickens" stays)
      const before = joined[k - 1], after = joined[k + w.length];
      const start = !before || before === ' ';
      const whole = start && (!after || after === ' ');
      if (WHOLE_ONLY.has(w) ? whole : start) for (let j = k; j < k + w.length; j++) hit[idx[j]] = 1;
      k = joined.indexOf(w, k + 1);
    }
  }
  let out = '';
  for (let i = 0; i < text.length; i++) out += hit[i] && text[i] !== ' ' ? '*' : text[i];
  return out;
}

/** Clean an untrusted chat line: no control characters, collapsed whitespace, length cap, filter. */
export function sanitizeChat(raw: unknown, filter = true): string {
  if (typeof raw !== 'string') return '';
  let s = raw.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
  if (s.length > CHAT_MAX) s = s.slice(0, CHAT_MAX);
  return filter ? maskBad(s) : s;
}
