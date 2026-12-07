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

type FftPlan = {
  cos: Float64Array;
  sin: Float64Array;
  rev: Uint32Array;
};

const planCache = new Map<number, FftPlan>();

export function fftTwiddles(size: number): { cos: Float64Array; sin: Float64Array } {
  return fftPlan(size);
}

function fftPlan(size: number): FftPlan {
  let cached = planCache.get(size);
  if (!cached) {
    const half = size >> 1;
    const cos = new Float64Array(half);
    const sin = new Float64Array(half);
    const step = (2 * Math.PI) / size;
    for (let index = 0; index < half; index += 1) {
      const angle = step * index;
      cos[index] = Math.cos(angle);
      sin[index] = -Math.sin(angle);
    }
    const rev = new Uint32Array(size);
    for (let index = 1, reversed = 0; index < size; index += 1) {
      let bit = half;
      for (; reversed & bit; bit >>= 1) reversed ^= bit;
      reversed ^= bit;
      rev[index] = reversed;
    }
    cached = { cos, sin, rev };
    planCache.set(size, cached);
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
  if (size <= 1) return;
  const { cos, sin, rev } = fftPlan(size);
  for (let index = 0; index < size; index += 1) {
    const reversed = rev[index]!;
    if (index < reversed) {
      const swapRe = re[index]!;
      re[index] = re[reversed]!;
      re[reversed] = swapRe;
      const swapIm = im[index]!;
      im[index] = im[reversed]!;
      im[reversed] = swapIm;
    }
  }
  for (let length = 2; length <= size; length <<= 1) {
    const half = length >> 1;
    const stride = size / length;
    for (let start = 0; start < size; start += length) {
      for (let offset = 0, tw = 0; offset < half; offset += 1, tw += stride) {
        const wr = cos[tw]!;
        const wi = sin[tw]!;
        const a = start + offset;
        const b = a + half;
        const br = re[b]!;
        const bi = im[b]!;
        const tr = br * wr - bi * wi;
        const ti = br * wi + bi * wr;
        const ar = re[a]!;
        const ai = im[a]!;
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
  for (let i = 0; i < size; i += 1) windowSum += window[i]!;
  // A sine of amplitude A centred on a bin gives |X| = A·Σw/2.
  const invRef = 1 / (windowSum / 2) ** 2;
  const half = size >> 1;
  const quarter = half >> 1;
  const { cos, sin } = fftPlan(size);
  // N/2-point packed real-to-complex FFT: even samples in `re`, odd samples in `im`.
  const re = new Float64Array(half);
  const im = new Float64Array(half);
  const sampleLen = samples.length;

  return {
    power(start, out) {
      if (start >= 0 && start + size <= sampleLen) {
        for (let k = 0; k < half; k += 1) {
          const i2 = k << 1;
          re[k] = samples[start + i2]! * window[i2]!;
          im[k] = samples[start + i2 + 1]! * window[i2 + 1]!;
        }
      } else {
        for (let k = 0; k < half; k += 1) {
          const i2 = k << 1;
          const p0 = start + i2;
          const p1 = p0 + 1;
          re[k] = p0 >= 0 && p0 < sampleLen ? samples[p0]! * window[i2]! : 0;
          im[k] = p1 >= 0 && p1 < sampleLen ? samples[p1]! * window[i2 + 1]! : 0;
        }
      }
      fft(re, im);

      // Unpack real-input spectrum X[0..N/2] from the N/2-point complex DFT Z.
      const dc = re[0]! + im[0]!;
      const nyq = re[0]! - im[0]!;
      out[0] = dc * dc * invRef;
      out[half] = nyq * nyq * invRef;
      const qr = re[quarter]!;
      const qi = im[quarter]!;
      out[quarter] = (qr * qr + qi * qi) * invRef;

      for (let k = 1; k < quarter; k += 1) {
        const mk = half - k;
        const ar = re[k]!;
        const ai = im[k]!;
        const br = re[mk]!;
        const bi = im[mk]!;
        const er = 0.5 * (ar + br);
        const ei = 0.5 * (ai - bi);
        const or = 0.5 * (ai + bi);
        const oi = 0.5 * (br - ar);
        const wr = cos[k]!;
        const wi = sin[k]!;
        const tr = wr * or - wi * oi;
        const ti = wr * oi + wi * or;
        const xr = er + tr;
        const xi = ei + ti;
        out[k] = (xr * xr + xi * xi) * invRef;
        const yr = er - tr;
        const yi = ti - ei;
        out[mk] = (yr * yr + yi * yi) * invRef;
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
