// SEEDED RANDOMNESS: the same numbers on every phone from the same seed. The
// daily race uses it for everything that should be the same road for everyone
// (the race itself, its traffic rows, its ramps); the rest of the game rolls
// Math.random as before.
//
// hashSeed      FNV-1a: a string to a 32-bit seed.
// seededRandom  mulberry32: a seed to a stream of numbers in [0, 1) that can
//               stand in for Math.random.
export function hashSeed(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
