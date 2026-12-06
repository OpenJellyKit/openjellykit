export type WindowKind = 'hann' | 'hamming' | 'blackman';

export const MIN_WINDOW = 64;
export const MAX_WINDOW = 32_768;
export const MAX_COLUMNS = 8192;
/** The level given to a bin with no energy at all, in dB. */
export const FLOOR_DB = -200;

export const isPowerOfTwo = (value: number): boolean =>
  Number.isInteger(value) && value > 0 && (value & (value - 1)) === 0;

/** The window's coefficients; each tapers a frame to zero at its edges to limit leakage. */
export function windowCoefficients(kind: WindowKind, size: number): Float64Array {
  const out = new Float64Array(size);
  const denominator = Math.max(1, size - 1);
  for (let index = 0; index < size; index += 1) {
    const x = (2 * Math.PI * index) / denominator;
    out[index] =
      kind === 'hann'
        ? 0.5 - 0.5 * Math.cos(x)
        : kind === 'hamming'
          ? 0.54 - 0.46 * Math.cos(x)
          : 0.42 - 0.5 * Math.cos(x) + 0.08 * Math.cos(2 * x);
  }
  return out;
}

const twiddleCache = new Map<number, { cos: Float64Array; sin: Float64Array }>();

function twiddles(size: number) {
  let cached = twiddleCache.get(size);
  if (!cached) {
    const half = size / 2;
    const cos = new Float64Array(half);
    const sin = new Float64Array(half);
    for (let index = 0; index < half; index += 1) {
      cos[index] = Math.cos((2 * Math.PI * index) / size);
      sin[index] = -Math.sin((2 * Math.PI * index) / size);
    }
    cached = { cos, sin };
    twiddleCache.set(size, cached);
  }
  return cached;
}

/**
 * In-place radix-2 fast Fourier transform (forward, unnormalised):
 * X[k] = Σ x[n]·e^(−2πi·kn/N). Both arrays must have the same power-of-two length.
 */
export function fft(re: Float64Array, im: Float64Array): void {
  const size = re.length;
  if (!isPowerOfTwo(size) || im.length !== size) {
    throw new RangeError('fft needs two arrays of the same power-of-two length');
  }
  for (let index = 1, reversed = 0; index < size; index += 1) {
    let bit = size >> 1;
    for (; reversed & bit; bit >>= 1) reversed ^= bit;
    reversed ^= bit;
    if (index < reversed) {
      const swapRe = re[index] ?? 0;
      re[index] = re[reversed] ?? 0;
      re[reversed] = swapRe;
      const swapIm = im[index] ?? 0;
      im[index] = im[reversed] ?? 0;
      im[reversed] = swapIm;
    }
  }
  const { cos, sin } = twiddles(size);
  for (let length = 2; length <= size; length <<= 1) {
    const half = length >> 1;
    const stride = size / length;
    for (let start = 0; start < size; start += length) {
      for (let offset = 0; offset < half; offset += 1) {
        const wr = cos[offset * stride] ?? 1;
        const wi = sin[offset * stride] ?? 0;
        const a = start + offset;
        const b = a + half;
        const br = re[b] ?? 0;
        const bi = im[b] ?? 0;
        const tr = br * wr - bi * wi;
        const ti = br * wi + bi * wr;
        const ar = re[a] ?? 0;
        const ai = im[a] ?? 0;
        re[b] = ar - tr;
        im[b] = ai - ti;
        re[a] = ar + tr;
        im[a] = ai + ti;
      }
    }
  }
}

type FrameAnalyser = {
  /** Writes the power of each bin (0 to size/2) of the frame starting at `start` into `out`. */
  power: (start: number, out: Float64Array) => void;
  /** Turns a power into dB, where a full-scale sine centred on a bin reads 0 dB. */
  toDb: (power: number) => number;
};

function frameAnalyser(samples: Float32Array, size: number, kind: WindowKind): FrameAnalyser {
  const window = windowCoefficients(kind, size);
  let windowSum = 0;
  for (const value of window) windowSum += value;
  // A sine of amplitude A centred on a bin gives |X| = A·Σw/2.
  const reference = (windowSum / 2) ** 2;
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  return {
    power(start, out) {
      for (let index = 0; index < size; index += 1) {
        const position = start + index;
        const sample = position >= 0 && position < samples.length ? (samples[position] ?? 0) : 0;
        re[index] = sample * (window[index] ?? 0);
        im[index] = 0;
      }
      fft(re, im);
      for (let bin = 0; bin <= size / 2; bin += 1) {
        out[bin] = ((re[bin] ?? 0) ** 2 + (im[bin] ?? 0) ** 2) / reference;
      }
    },
    toDb: (power) => (power > 0 ? Math.max(FLOOR_DB, 10 * Math.log10(power)) : FLOOR_DB),
  };
}

export type Spectrogram = {
  columns: number;
  /** Bins per column: windowSize / 2 + 1, from 0 Hz to half the sample rate. */
  bins: number;
  /** Level in dB of bin `b` of column `c` at `c * bins + b`. 0 dB is a full-scale sine. */
  data: Float32Array;
  /** Hz between neighbouring bins. */
  binHz: number;
  /** Seconds of audio each column stands for. */
  secondsPerColumn: number;
};

/**
 * A short-time Fourier transform, sampled at `columns` evenly spaced moments
 * (each frame centred on its moment, padded with silence past either end),
 * so the cost depends on the picture's width, not on the length of the audio.
 */
export function spectrogram(
  samples: Float32Array,
  sampleRate: number,
  {
    windowSize,
    columns,
    window = 'hann',
  }: { windowSize: number; columns: number; window?: WindowKind },
): Spectrogram {
  if (!isPowerOfTwo(windowSize) || windowSize < MIN_WINDOW || windowSize > MAX_WINDOW) {
    throw new RangeError('The window size must be a power of two from 64 to 32,768');
  }
  const count = Math.max(1, Math.min(MAX_COLUMNS, Math.floor(columns)));
  const bins = windowSize / 2 + 1;
  const data = new Float32Array(count * bins);
  const analyser = frameAnalyser(samples, windowSize, window);
  const power = new Float64Array(bins);
  for (let column = 0; column < count; column += 1) {
    const centre = Math.round(((column + 0.5) * samples.length) / count);
    analyser.power(centre - windowSize / 2, power);
    for (let bin = 0; bin < bins; bin += 1) {
      data[column * bins + bin] = analyser.toDb(power[bin] ?? 0);
    }
  }
  return {
    columns: count,
    bins,
    data,
    binHz: sampleRate / windowSize,
    secondsPerColumn: samples.length / sampleRate / count,
  };
}

/**
 * The average power spectrum of the whole sound, in dB (Welch's method: the
 * mean of overlapping windowed frames, at most `maxFrames` of them spread
 * evenly so that a long file stays quick).
 */
export function averageSpectrum(
  samples: Float32Array,
  sampleRate: number,
  {
    windowSize,
    window = 'hann',
    maxFrames = 2048,
  }: { windowSize: number; window?: WindowKind; maxFrames?: number },
): { db: Float32Array; binHz: number } {
  if (!isPowerOfTwo(windowSize) || windowSize < MIN_WINDOW || windowSize > MAX_WINDOW) {
    throw new RangeError('The window size must be a power of two from 64 to 32,768');
  }
  const bins = windowSize / 2 + 1;
  const analyser = frameAnalyser(samples, windowSize, window);
  const hop = windowSize / 2;
  const available = Math.max(1, Math.floor((samples.length - windowSize) / hop) + 1);
  const frames = Math.max(1, Math.min(maxFrames, available));
  const total = new Float64Array(bins);
  const power = new Float64Array(bins);
  for (let frame = 0; frame < frames; frame += 1) {
    const start =
      frames === 1
        ? 0
        : Math.round((frame * Math.max(0, samples.length - windowSize)) / (frames - 1));
    analyser.power(start, power);
    for (let bin = 0; bin < bins; bin += 1) total[bin] = (total[bin] ?? 0) + (power[bin] ?? 0);
  }
  const db = new Float32Array(bins);
  for (let bin = 0; bin < bins; bin += 1) db[bin] = analyser.toDb((total[bin] ?? 0) / frames);
  return { db, binHz: sampleRate / windowSize };
}

/**
 * The strongest frequency in a spectrum at or above `minHz`, refined between
 * bins by fitting a parabola through the peak and its neighbours. Null when
 * the strongest bin is below `silenceDb` (nothing to name).
 */
export function dominantFrequency(
  spectrumDb: Float32Array,
  binHz: number,
  { minHz = 20, silenceDb = -100 }: { minHz?: number; silenceDb?: number } = {},
): { frequency: number; levelDb: number } | null {
  const first = Math.max(1, Math.ceil(minHz / binHz));
  let best = -1;
  for (let bin = first; bin < spectrumDb.length - 1; bin += 1) {
    if (best < 0 || (spectrumDb[bin] ?? FLOOR_DB) > (spectrumDb[best] ?? FLOOR_DB)) best = bin;
  }
  if (best < 0) return null;
  const centre = spectrumDb[best] ?? FLOOR_DB;
  if (centre < silenceDb) return null;
  const left = spectrumDb[best - 1] ?? centre;
  const right = spectrumDb[best + 1] ?? centre;
  const curvature = left - 2 * centre + right;
  const shift = curvature < 0 ? (0.5 * (left - right)) / curvature : 0;
  return {
    frequency: (best + shift) * binHz,
    levelDb: centre - 0.25 * (left - right) * shift,
  };
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export type Note = {
  /** Letter with a sharp where needed: "A", "C#". */
  name: (typeof NOTE_NAMES)[number];
  /** Scientific pitch notation: middle C is C4. */
  octave: number;
  /** How far the frequency is from the note, -50 to +50 cents. */
  cents: number;
  /** MIDI note number: A4 is 69. */
  midi: number;
};

/** The nearest equal-tempered note to a frequency, with A4 at `a4` Hz. Null for 0 or less. */
export function noteOf(frequency: number, a4 = 440): Note | null {
  if (!(frequency > 0) || !Number.isFinite(frequency)) return null;
  const exact = 69 + 12 * Math.log2(frequency / a4);
  const midi = Math.round(exact);
  const name = NOTE_NAMES[((midi % 12) + 12) % 12] ?? 'C';
  return { name, octave: Math.floor(midi / 12) - 1, cents: Math.round((exact - midi) * 100), midi };
}
