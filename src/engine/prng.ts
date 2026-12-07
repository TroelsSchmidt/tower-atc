/**
 * Deterministic seeded PRNG used by the Simulation Engine so a Session can be
 * reproduced exactly from its `(config, seed)` (see issue #1, "Implementation
 * Decisions" and "generateSession is deterministic"). `Math.random()` must
 * never be used anywhere in the engine.
 *
 * mulberry32: a small, well-known, fast 32-bit PRNG. Not cryptographically
 * secure, which is fine — determinism, not unpredictability, is the goal.
 */

export type Random = () => number;

/** Returns a `Random` function producing numbers in `[0, 1)`, seeded by `seed`. */
export function mulberry32(seed: number): Random {
  let state = seed >>> 0;
  return function random(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Picks an integer in `[0, exclusiveMax)` using `random`. */
export function randomInt(random: Random, exclusiveMax: number): number {
  return Math.floor(random() * exclusiveMax);
}

/** Picks a uniformly random element of a non-empty array using `random`. */
export function pick<T>(random: Random, items: readonly T[]): T {
  if (items.length === 0) {
    throw new Error("Cannot pick from an empty array");
  }
  return items[randomInt(random, items.length)];
}
