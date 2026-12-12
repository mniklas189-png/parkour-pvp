// Each glyph shares the same runner silhouette and a distinct pose: [arms, legs, accent, figure rotation].
const poses: Record<string, [string, string, string, number?]> = {
  loser: ['M15 27L4 24 13 12M25 27L33 38 24 40', 'M18 45L5 49 1 43M22 45L27 60', 'M9 0V9H16M35 9L40 6M35 14H42'],
  shuffle: ['M15 27L5 34 1 23M25 27L33 35 40 29', 'M18 45L7 53 18 58M22 45L36 59', 'M23 60H3M-1 48H5M-4 42H10', -10],
  disco: ['M15 27L7 37 15 41M25 27L33 15 40 5', 'M18 45L7 60M22 45L31 52 28 60', 'M5 3V15M0 9H10M34 32V40M30 36H38', 9],
  dab: ['M15 27L4 27 16 19M25 27L42 11', 'M18 45L8 52 5 60M22 45L36 60', 'M24 7L27 0M30 11L35 6M-2 17L4 20', -12],
  backflip: ['M15 27L9 35 13 42M25 27L31 35 27 42', 'M18 45L11 37 12 48M22 45L29 37 28 48', 'M3 52A19 19 0 1 1 37 52M37 52L38 45M37 52L31 50', -150],
  powerup: ['M15 27L8 16 3 6M25 27L32 16 37 6', 'M18 45L10 60M22 45L30 60', 'M20 1V-2M6 8L3 5M34 8L37 5M1 23H-3M39 23H43'],
  robot: ['M25 27L34 27 34 17M15 27L6 27 6 37', 'M18 45L17 60M22 45L23 60', 'M37 44L41 41M37 50L42 50M3 44L-1 41'],
  juggle: ['M25 27L31 20 33 12M15 27L9 35 8 43', 'M18 45L15 60M22 45L25 60', 'M33 3L39 -1M29 9Q35 13 41 6'],
  zen: ['M15 27L9 38 13 45M25 27L31 38 27 45', 'M18 45L8 50 24 54M22 45L32 50 16 54', 'M5 62Q20 57 35 62Q20 66 5 62M2 30V32M38 30V32M5 16V18M35 16V18'],
  spin: ['M15 27L6 26-1 25M25 27L34 26 41 25', 'M18 45L19 60M22 45L29 51 21 54', 'M0 34Q20 42 40 34M5 40Q20 46 35 40'],
  hype: ['M15 27L9 19 10 9M25 27L31 19 30 9', 'M18 45L12 52 15 58M22 45L28 52 25 58', 'M4 4L6 1M34 1L36 4M1 14L4 15M37 15L39 12M19 -1L21 1'],
  throne: ['M15 27L9 18 17 12M25 27L31 18 23 12', 'M18 45L7 46 7 58M22 45L11 48 12 58', 'M31 10V46H3M5 46V60M29 46V60'],
};

export function emoteIcon(id: string) {
  const [arms, legs, accent, rot] = poses[id];
  const fig = `<g stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" fill="none">
      <path d="${arms}" stroke-width="5"/><path d="${legs}" stroke-width="6"/>
    </g>
    <path d="M12 14Q12 6 20 6T28 14L25 20H15ZM10 27L14 22H26L30 27L26 39V46H14V39Z"/>
    <path d="M13 13H27L25 16H15ZM14 38H26V40H14Z" fill="#12172c"/>`;
  return `<svg viewBox="-4 -2 48 68" aria-hidden="true" fill="currentColor">
    <path d="${accent}" class="gesture" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    ${rot ? `<g transform="rotate(${rot} 20 33) scale(.86) translate(3 5)">${fig}</g>` : fig}
  </svg>`;
}
