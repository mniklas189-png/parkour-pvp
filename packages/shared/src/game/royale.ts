/** All clients derive the storm from the authoritative time remaining. */
export const ROYALE_SECONDS = 180;
export const ROYALE_MAX = 12;
export const ROYALE_MAP = 'caldera';
export const ROYALE_COUNTDOWN = 5;

// [time before closing, close duration, destination radius, damage per second]
const rings = [[22,36,72,8],[14,32,40,13],[10,25,18,21],[7,19,5,32],[3,12,0,55]] as const;
export function stormAt(timeLeft: number) {
  let elapsed = Math.max(0, ROYALE_SECONDS - timeLeft), radius = 138;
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
