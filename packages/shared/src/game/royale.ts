/** All clients derive the storm from the authoritative time remaining. */
export const ROYALE_SECONDS = 285;
export const ROYALE_MAX = 12;
export const ROYALE_MAP = 'caldera';
export const ROYALE_COUNTDOWN = 5;
/** Half the width of every Battle Royale arena in metres (392 m across). */
export const ROYALE_HALF = 196;

// The first circle reaches past the arena corners so nobody starts in the storm.
const START_RADIUS = Math.ceil(ROYALE_HALF * Math.SQRT2) + 2;
// [time before closing, close duration, destination radius, damage per second]
const rings = [[40,50,160,8],[25,45,100,13],[18,38,56,21],[12,28,22,32],[6,20,0,55]] as const;
export function stormAt(timeLeft: number) {
  let elapsed = Math.max(0, ROYALE_SECONDS - timeLeft), radius = START_RADIUS;
  for (const [index, [wait, length, target, damage]] of rings.entries()) {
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
