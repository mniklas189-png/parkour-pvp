/**
 * Emotes & chat (shared so the server validates exactly what clients send).
 */
export interface EmoteDef { id: string; name: string; /** seconds; looping emotes repeat until cancelled */ dur: number; loop?: boolean }
export const EMOTES: EmoteDef[] = [
  { id: 'wave', name: 'Wave', dur: 2.4 },
  { id: 'salute', name: 'Salute', dur: 2.2 },
  { id: 'cheer', name: 'Cheer', dur: 2.6 },
  { id: 'dance', name: 'Dance', dur: 6, loop: true },
  { id: 'point', name: 'Point', dur: 2.0 },
  { id: 'clap', name: 'Clap', dur: 2.4 },
];
export const EMOTE_COOLDOWN = 1.2;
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
