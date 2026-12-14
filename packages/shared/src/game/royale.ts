/** All clients derive the storm from the authoritative time remaining. */
export const ROYALE_SECONDS = 285;
/** Players per Battle Royale match: you plus up to 24 bots. */
export const ROYALE_MAX = 25;
export const ROYALE_MAP = 'caldera';
export const ROYALE_COUNTDOWN = 5;
/** Half the width of the standard Battle Royale arena in metres (392 m across). Larger maps set their own. */
export const ROYALE_HALF = 196;

/** Size and length of one arena's match. Bigger arenas run longer so the storm moves at the same pace. */
export interface RoyaleZone { half: number; seconds?: number }
export const zoneOf = (royale?: RoyaleZone): Required<RoyaleZone> =>
  ({ half: royale?.half ?? ROYALE_HALF, seconds: royale?.seconds ?? ROYALE_SECONDS });

// [time before closing, close duration, destination radius, damage per second], for the 392 m arena.
const rings = [[40,50,160,8],[25,45,100,13],[18,38,56,21],[12,28,22,32],[6,20,0,55]] as const;

/**
 * The storm for any arena. Radii scale with the arena, timings with the match length. The first
 * circle reaches past the arena corners so nobody starts in the storm.
 */
export function stormAt(timeLeft: number, zone?: RoyaleZone) {
  const { half, seconds } = zoneOf(zone);
  const size = half / ROYALE_HALF, pace = seconds / ROYALE_SECONDS;
  let elapsed = Math.max(0, seconds - timeLeft), radius = Math.ceil(half * Math.SQRT2) + 2;
  for (const [index, [w, l, t, damage]] of rings.entries()) {
    const wait = w * pace, length = l * pace, target = t * size;
    if (elapsed < wait + length || index === rings.length - 1) {
      const closing = elapsed >= wait;
      const progress = Math.min(1, Math.max(0, (elapsed-wait)/length));
      return { stage: index + 1, radius: radius + (target-radius)*progress, target, damage, closing,
        seconds: Math.max(0, wait + (closing ? length : 0) - elapsed) };
    }
    radius = target;
    elapsed -= wait + length;
  }
  throw new Error('Empty storm schedule');
}
