export interface SeededPrng {
  next(): number;
  nextInt(maxExclusive: number): number;
  shuffle<T>(items: readonly T[]): T[];
}

/**
 * Deterministic Mulberry32 PRNG. Produces identical sequences across browser
 * Web Workers and Node.js AWS Lambda runtimes for any integer seed.
 */
export function createPrng(seed: number): SeededPrng {
  let state = (Math.trunc(seed) >>> 0) || 0x9e3779b9;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const nextInt = (maxExclusive: number): number => {
    if (maxExclusive <= 1) {
      return 0;
    }
    return Math.floor(next() * maxExclusive);
  };

  const shuffle = <T>(items: readonly T[]): T[] => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = nextInt(i + 1);
      const tmp = copy[i];
      const swap = copy[j];
      if (tmp !== undefined && swap !== undefined) {
        copy[i] = swap;
        copy[j] = tmp;
      }
    }
    return copy;
  };

  return { next, nextInt, shuffle };
}
