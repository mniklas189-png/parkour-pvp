// Each glyph shares the same runner silhouette and a distinct pose.
const poses: Record<string, [string, string, string]> = {
  wave: ['M15 27L7 21 5 10M25 27L31 35 33 42', 'M18 45L13 60M22 45L27 60', 'M11 5Q15 9 12 14M3 19Q0 16 1 11'],
  salute: ['M15 27L5 20 14 14M25 27L28 35 28 43', 'M18 45L17 60M22 45L23 60', 'M6 8H16'],
  cheer: ['M15 27L7 18 5 6M25 27L33 18 35 6', 'M18 45L11 60M22 45L29 60', 'M14 4L12 1M20 3V0M26 4L28 1'],
  dance: ['M15 27L6 32 2 24M25 27L34 20 37 10', 'M18 45L10 51 4 47M22 45L28 60', 'M32 36V29L39 27V34M32 36H29M39 34H36'],
  point: ['M15 27L11 35 10 43M25 27L31 25 39 23', 'M18 45L14 60M22 45L28 60', 'M36 19L38 15M36 29L40 31'],
  clap: ['M15 27L8 35 18 29M25 27L33 35 22 29', 'M18 45L13 60M22 45L27 60', 'M6 25L2 22M34 25L38 22M9 21L7 15M31 21L33 15'],
};

export function emoteIcon(id: string) {
  const [arms, legs, accent] = poses[id];
  return `<svg viewBox="-4 -2 48 68" aria-hidden="true" fill="currentColor">
    <g stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" fill="none">
      <path d="${arms}" stroke-width="5"/><path d="${legs}" stroke-width="6"/>
      <path d="${accent}" stroke-width="2.3" class="gesture"/>
    </g>
    <path d="M12 14Q12 6 20 6T28 14L25 20H15ZM10 27L14 22H26L30 27L26 39V46H14V39Z"/>
    <path d="M13 13H27L25 16H15ZM14 38H26V40H14Z" fill="#12172c"/>
  </svg>`;
}
