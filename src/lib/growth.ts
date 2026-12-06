/**
 * Proves in a test that code scales linearly, without depending on how fast the machine is.
 *
 * A test that compares one wall-clock measurement with a fixed number of milliseconds fails on a
 * slow or busy machine even when the code is fine, and passes a quadratic implementation on a
 * fast one. What a visitor feels is how the time grows with the input, so that is what this
 * measures: the time per run on `factor` times the input against the time per run on the input.
 * Linear code takes about `factor` times as long; quadratic code takes `factor²` times as long.
 *
 * The two sizes are far apart (16 times by default) so that the verdict has room on both sides.
 * Linear code is not exactly linear on a real machine: an input that fits the processor's cache
 * is read faster than one that does not, and a small CI machine can make the larger run three or
 * four times slower per character than the smaller one for that reason alone. With a factor of 4
 * that is indistinguishable from quadratic growth (16). With a factor of 16 the limit is about
 * 102 (factor^(5/3), as 10 was for a factor of 4): linear code may be six times slower per
 * character on the larger input and still pass, and quadratic code (256) fails by two and a half
 * times the limit. The larger input is also kept small (at most `max`), so both runs are usually
 * in the same memory regime to begin with.
 *
 * Noise only ever slows a run down, so each size is timed several times and the fastest kept; the
 * smaller size is grown only until one run is measurable, then timed in batches long enough to
 * measure (so slow code is measured on small inputs, and quick code in batches); the larger size
 * is timed in batches as many times smaller, so both timings take about as long for linear code;
 * the two sizes take turns, so a busy stretch slows both; and sampling goes on for a few rounds
 * before slow growth is reported. Test-only: nothing in a page imports it.
 */

/**
 * The time a test that measures growth may take before Vitest stops it. Growth is measured in
 * processor time, so a busy machine does not change the verdict, only how long the wall clock
 * runs while it is reached: this is a guard against a hang, not a speed limit.
 */
export const GROWTH_TIMEOUT = 120_000;

export type GrowthOptions = {
  /** The input size calibration starts from (the smaller input is never smaller). */
  start: number;
  /**
   * The largest input measured: the larger input is at most this (unless `start × factor` is
   * more), so the smaller one is at most `max / factor`. Keep it to a size the code really meets.
   */
  max: number;
  /** How many times larger the larger input is. Default 16. */
  factor?: number;
  /** The larger input may take at most this many times as long per run. Default factor^(5/3). */
  limit?: number;
  /** Timings are batched until one batch of the smaller input takes at least this. Default 8. */
  minMs?: number;
  /** Timings of each size per round. Default 3. */
  samples?: number;
  /** Rounds before slow growth is reported; it passes once the ratio is under the limit. Default 3. */
  attempts?: number;
};

export type Growth = {
  /** Whether the ratio is under the limit. */
  ok: boolean;
  /** The fastest time per run of the larger input over the fastest of the smaller one. */
  ratio: number;
  /** For the assertion message: sizes, times per batch, batches and ratio. */
  detail: string;
};

/**
 * The smaller input grows until one run of it takes this long (or reaches its ceiling): well
 * above the clock's resolution, and short enough that slow code is measured on small inputs.
 */
const SIZE_MS = 1;

/**
 * Milliseconds of processor time this process has used, where the runtime reports it. On a busy
 * machine a longer run is more likely to be paused for other work than a shorter one, which would
 * inflate a ratio of wall-clock times; time spent paused is not processor time.
 */
function now(): number {
  if (typeof process !== 'undefined' && typeof process.cpuUsage === 'function') {
    const { user, system } = process.cpuUsage();
    return (user + system) / 1000;
  }
  return performance.now();
}

function timed(run: () => unknown, reps: number): number {
  const started = now();
  for (let rep = 0; rep < reps; rep += 1) run();
  return now() - started;
}

/** Measures how the time `run` takes grows when the input `make` builds grows `factor` times. */
export function measureGrowth<T>(
  make: (size: number) => T,
  run: (input: T) => unknown,
  options: GrowthOptions,
): Growth {
  const factor = options.factor ?? 16;
  const limit = options.limit ?? Math.round(factor ** (5 / 3) * 100) / 100;
  const minMs = options.minMs ?? 8;
  const samples = options.samples ?? 3;
  const attempts = options.attempts ?? 3;
  const quick = (input: T, reps: number) =>
    Math.min(
      timed(() => run(input), reps),
      timed(() => run(input), reps),
    );

  const first = Math.max(1, Math.floor(options.start));
  const ceiling = Math.max(first, Math.floor(options.max / factor));
  let size = first;
  let small = make(size);
  run(small);
  while (size < ceiling && quick(small, 1) < Math.min(SIZE_MS, minMs)) {
    size = Math.min(ceiling, size * 2);
    small = make(size);
  }
  let reps = 1;
  while (reps < 1 << 16 && quick(small, reps) < minMs) reps *= 2;
  // A batch this many times smaller of the larger input takes about as long, for linear code.
  const largeReps = Math.max(1, Math.round(reps / factor));

  const large = make(size * factor);
  run(large);
  // The fastest of every sample so far stands for each size, so further rounds only bring both
  // closer to their undisturbed times: a retry cannot pass slow code by a lucky pair of samples.
  let smallMs = Infinity;
  let largeMs = Infinity;
  let ratio = Infinity;
  for (let attempt = 0; attempt < attempts && !(ratio < limit); attempt += 1) {
    for (let sample = 0; sample < samples; sample += 1) {
      smallMs = Math.min(
        smallMs,
        timed(() => run(small), reps),
      );
      largeMs = Math.min(
        largeMs,
        timed(() => run(large), largeReps),
      );
    }
    ratio = largeMs / largeReps / Math.max(smallMs / reps, Number.EPSILON);
  }
  // eslint-disable-next-line toolbox/no-hardcoded-strings -- a test failure message, never on a page
  const detail = `size ${size} took ${smallMs.toFixed(2)} ms (×${reps}), size ${size * factor} took ${largeMs.toFixed(2)} ms (×${largeReps}): ${ratio.toFixed(1)} times as long per run, limit ${limit}`;
  return { ok: ratio < limit, ratio, detail };
}
