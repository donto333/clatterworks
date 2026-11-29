// A small seeded random source (mulberry32). Effects draw from it, so a staged scene replays
// exactly the same puff of dust for the same seed.

export function createRandom(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  /** A number from `low` up to `high`. */
  next.range = (low, high) => low + (high - low) * next();
  /** One item of a list. */
  next.pick = (items) => items[Math.floor(next() * items.length)];
  return next;
}
