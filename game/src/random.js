/**
 * Deterministic seeded PRNG utilities (Mulberry32).
 */

/** Creates a deterministic PRNG function returning floats in [0, 1). */
export function mulberry32(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Returns a random float in [min, max). */
export function randRange(rng, min, max) {
  return min + rng() * (max - min);
}

/** Returns a random integer in [min, max] inclusive. */
export function randInt(rng, min, max) {
  return Math.floor(min + rng() * (max - min + 1));
}

/** Picks a random element from a non-empty array. */
export function randPick(rng, items) {
  return items[Math.floor(rng() * items.length)];
}
