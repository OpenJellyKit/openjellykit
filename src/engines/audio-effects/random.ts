/**
 * A small seeded generator (Marsaglia's xorshift32), so that anything drawn
 * from it is the same on every run and in every browser for the same seed.
 * Not for anything that must be unpredictable.
 */
export function seededRandom(seed: number): () => number {
  // Zero is the one state xorshift never leaves, so it is mapped to another.
  let state = seed >>> 0 || 0x9e3779b9;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4_294_967_296;
  };
}
