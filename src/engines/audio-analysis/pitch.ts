import { MAX_WINDOW, fft, fftTwiddles } from './spectrum';

/** A detected fundamental: its frequency in hertz and how periodic the sound was, from 0 to 1. */
export type Pitch = { frequency: number; confidence: number };

export type PitchOptions = {
  /** Lowest fundamental looked for, in hertz. Default 30 (below a bass's low E). */
  minHz?: number;
  /** Highest fundamental looked for, in hertz. Default 2000. */
  maxHz?: number;
  /**
   * How far from perfectly periodic a dip may be and still be taken as the
   * period, as YIN's normalised difference (0 is a pure repetition). The first
   * dip under it wins, which is what keeps a strong second harmonic from being
   * read as the note an octave up. Default 0.15.
   */
  threshold?: number;
  /** A frame quieter than this, as RMS in dBFS, is silence. Default -60. */
  silenceDb?: number;
  /** When no dip is under `threshold`, the deepest one is still taken if its confidence reaches this. Default 0.6. */
  minConfidence?: number;
};

export const PITCH_DEFAULTS = {
  minHz: 30,
  maxHz: 2000,
  threshold: 0.15,
  silenceDb: -60,
  minConfidence: 0.6,
} as const;

/**
 * The power-of-two frame length to analyse for pitches down to `minHz`: it
 * holds the longest period at least twice, as the detector needs. 4096 at
 * 48 kHz for 30 Hz.
 */
export function pitchFrameSize(sampleRate: number, minHz: number = PITCH_DEFAULTS.minHz): number {
  const needed = 2 * Math.ceil(sampleRate / minHz);
  let size = 64;
  while (size < needed && size < MAX_WINDOW) size *= 2;
  return size;
}

/** A semitone as a frequency ratio: how far past each end of the range the search looks. */
const SEMITONE = 2 ** (1 / 12);
/** How far either side of the chosen dip its lowest point is looked for, as a share of the period. */
const DIP_REACH = 0.12;
/**
 * A pitch measured this close outside the range (a quarter of a semitone) is
 * still reported: a note at either end can read a few cents beyond it.
 */
const EDGE_TOLERANCE = 2 ** (0.25 / 12);
/**
 * In a noisy frame, a dip whose normalised difference is within this factor
 * of the deepest one counts as just as deep.
 */
const NEAR_DEEPEST = 1.2;

type Scratch = {
  re: Float64Array;
  im: Float64Array;
  prodRe: Float64Array;
  prodIm: Float64Array;
  invRe: Float64Array;
  invIm: Float64Array;
  squares: Float64Array;
  difference: Float64Array;
  normalised: Float64Array;
};

// A tuner calls this many times a second; reusing all work buffers keeps the
// garbage collector out of the way.
const scratchCache = new Map<number, Scratch>();

function scratchFor(size: number): Scratch {
  let scratch = scratchCache.get(size);
  if (!scratch) {
    const half = size >> 1;
    scratch = {
      re: new Float64Array(size),
      im: new Float64Array(size),
      prodRe: new Float64Array(half + 1),
      prodIm: new Float64Array(half + 1),
      invRe: new Float64Array(half),
      invIm: new Float64Array(half),
      squares: new Float64Array(size + 1),
      difference: new Float64Array(size),
      normalised: new Float64Array(size),
    };
    scratchCache.set(size, scratch);
  }
  return scratch;
}

function nextPowerOfTwo(value: number): number {
  let size = 1;
  while (size < value) size *= 2;
  return size;
}

/**
 * The fundamental frequency of one frame of sound, by the YIN method
 * (de Cheveigné and Kawahara, 2002): the difference between the frame and
 * itself shifted by each candidate period, normalised by its running mean,
 * and the first shift where that falls under `threshold`. The lag products are
 * computed with an FFT, so a frame of 8192 samples costs a millisecond or so.
 *
 * Range and accuracy, as the tests measure them: with the defaults, 30 Hz to
 * 2 kHz at 44.1 and 48 kHz, on frames of 4096 samples (`pitchFrameSize` at
 * those rates) and 8192. Over that range, at both ends included, a pure tone
 * reads within 0.25 cents, a tone with harmonics within 1.5 cents (also when
 * its second harmonic is stronger than its fundamental: it reads the
 * fundamental, never the octave above), and in white noise 20 dB down a tone
 * with harmonics within 8 cents and a pure tone within 10. A pitch is
 * reported up to a quarter of a semitone outside `minHz`–`maxHz`, so a note
 * at an end is not lost to a few cents' error.
 * Noisier frames still read the fundamental, never an octave off, but less
 * exactly: within 30 cents at 10 dB, 60 cents at 3 dB, null at 0 dB.
 * `confidence` is one minus the normalised difference at the period found.
 *
 * Returns null for silence (RMS under `silenceDb`), for noise alone, for a
 * pitch outside the range (never the nearest end in its place) and for sound
 * with no clear period. A frame must hold two periods of the lowest pitch to
 * find it; a shorter one raises the lowest pitch it can report.
 */
export function detectPitch(
  samples: Float32Array,
  sampleRate: number,
  options: PitchOptions = {},
): Pitch | null {
  const { minHz, maxHz, threshold, silenceDb, minConfidence } = { ...PITCH_DEFAULTS, ...options };
  if (!(sampleRate > 0) || !Number.isFinite(sampleRate)) {
    throw new RangeError('detectPitch needs a positive sample rate');
  }
  if (!(minHz > 0) || !(maxHz > minHz) || !Number.isFinite(maxHz)) {
    throw new RangeError('detectPitch needs 0 < minHz < maxHz');
  }
  const length = samples.length;
  if (length > MAX_WINDOW) {
    throw new RangeError(`detectPitch takes frames of at most ${MAX_WINDOW} samples`);
  }

  let mean = 0;
  for (let index = 0; index < length; index += 1) mean += samples[index] ?? 0;
  mean = length > 0 ? mean / length : 0;
  let energy = 0;
  for (let index = 0; index < length; index += 1) {
    const value = (samples[index] ?? 0) - mean;
    energy += value * value;
  }
  const rms = length > 0 ? Math.sqrt(energy / length) : 0;
  if (!(rms > 0) || 20 * Math.log10(rms) < silenceDb) return null;

  // The search reaches a semitone past each end of the range, so that a pitch
  // at an end sits inside a dip that can be seen whole; what lies outside the
  // range is dropped at the end.
  const tauMin = Math.max(2, Math.floor(sampleRate / (maxHz * SEMITONE)));
  const tauMax = Math.min(Math.ceil((sampleRate * SEMITONE) / minHz), Math.floor(length / 2));
  if (tauMax - tauMin < 2) return null;
  const width = length - tauMax;

  // r(τ) = Σ_{j<width} x[j]·x[j+τ], as the real inverse transform of conj(A)·B,
  // where A is the first `width` samples and B the whole frame. No lag wraps
  // round, because j + τ < length ≤ size. Both real inputs are packed into one
  // complex N-point forward FFT (a + i·b), and the conjugate-symmetric product
  // is inverted with one N/2-point packed real IFFT.
  const size = nextPowerOfTwo(length);
  const half = size >> 1;
  const { re, im, prodRe, prodIm, invRe, invIm, squares, difference, normalised } =
    scratchFor(size);
  squares[0] = 0;
  let runningSq = 0;
  for (let index = 0; index < width; index += 1) {
    const value = (samples[index] ?? 0) - mean;
    re[index] = value;
    im[index] = value;
    runningSq += value * value;
    squares[index + 1] = runningSq;
  }
  for (let index = width; index < length; index += 1) {
    const value = (samples[index] ?? 0) - mean;
    re[index] = 0;
    im[index] = value;
    runningSq += value * value;
    squares[index + 1] = runningSq;
  }
  if (length < size) {
    re.fill(0, length);
    im.fill(0, length);
  }

  fft(re, im);

  // Unpack A and B from C = A + i·B and form X[k] = conj(A[k])·B[k] for k = 0..N/2.
  prodRe[0] = re[0]! * im[0]!;
  prodIm[0] = 0;
  prodRe[half] = re[half]! * im[half]!;
  prodIm[half] = 0;
  for (let bin = 1; bin < half; bin += 1) {
    const mirror = size - bin;
    const rk = re[bin]!;
    const ik = im[bin]!;
    const rm = re[mirror]!;
    const imM = im[mirror]!;
    const ar = 0.5 * (rk + rm);
    const ai = 0.5 * (ik - imM);
    const br = 0.5 * (ik + imM);
    const bi = 0.5 * (rm - rk);
    prodRe[bin] = ar * br + ai * bi;
    prodIm[bin] = ar * bi - ai * br;
  }

  // Pack Hermitian X[0..N/2] into Z[0..N/2-1] of z[m] = r[2m] + i·r[2m+1],
  // conjugated so a forward N/2-point FFT computes the inverse.
  const { cos, sin } = fftTwiddles(size);
  for (let bin = 0; bin < half; bin += 1) {
    const mirror = half - bin;
    const x1r = prodRe[bin]!;
    const x1i = prodIm[bin]!;
    const x2r = prodRe[mirror]!;
    const x2i = -prodIm[mirror]!;
    const er = 0.5 * (x1r + x2r);
    const ei = 0.5 * (x1i + x2i);
    const dr = 0.5 * (x1r - x2r);
    const di = 0.5 * (x1i - x2i);
    // Multiply D by W_N^{-bin} = cos[bin] - i·sin[bin] (sin holds -sin(2π·bin/N)).
    const c = cos[bin]!;
    const s = sin[bin]!;
    const or = dr * c + di * s;
    const oi = di * c - dr * s;
    invRe[bin] = er - oi;
    invIm[bin] = -(ei + or);
  }
  fft(invRe, invIm);

  // Running sums of squares give Σ x[j+τ]² over the window for every τ.
  const head = squares[width]!;
  const invScale = 1 / half;
  difference[0] = 0;
  for (let tau = 1; tau <= tauMax; tau += 1) {
    const shifted = squares[tau + width]! - squares[tau]!;
    const product = (tau & 1) === 0 ? invRe[tau >> 1]! * invScale : -invIm[tau >> 1]! * invScale;
    const diff = head + shifted - 2 * product;
    difference[tau] = diff > 0 ? diff : 0;
  }

  // Cumulative mean normalised difference: 1 where nothing repeats, near 0 at a period.
  normalised[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= tauMax; tau += 1) {
    const diff = difference[tau]!;
    running += diff;
    normalised[tau] = running > 0 ? (diff * tau) / running : 1;
  }
  const at = (tau: number) => normalised[tau] ?? 1;

  // The search starts below the shortest allowed period, so that a sound
  // pitched above maxHz is refused rather than read at one of its subharmonics.
  const isDip = (tau: number) => at(tau) <= at(tau - 1) && at(tau) <= at(tau + 1);
  let best = -1;
  for (let tau = 2; tau < tauMax; tau += 1) {
    if (at(tau) < threshold) {
      while (tau + 1 < tauMax && at(tau + 1) < at(tau)) tau += 1;
      best = tau;
      break;
    }
  }
  // Every multiple of the period dips about as deep as the period itself.
  // When noise lifts the curve, the period's own dip can sit just above the
  // threshold while a multiple's falls under it, or no dip falls under it and
  // the deepest is as likely to be a multiple as the period. So the period is
  // the first dip nearly as deep as the one found.
  let reference = best >= 0 ? at(best) : Infinity;
  if (best < 0) {
    for (let tau = 2; tau < tauMax; tau += 1) {
      if (isDip(tau) && at(tau) < reference) reference = at(tau);
    }
    if (!(1 - reference >= minConfidence)) return null;
  }
  const searchEnd = best >= 0 ? best : tauMax;
  for (let tau = 2; tau < searchEnd; tau += 1) {
    if (isDip(tau) && at(tau) <= reference * NEAR_DEEPEST) {
      best = tau;
      break;
    }
  }
  if (best < tauMin) return null;

  // The normalised curve chose the dip; its lowest point is taken from the
  // raw difference. Noise lifts the whole curve, and the normalised one then
  // leans towards shorter periods (it is scaled by τ), which reads sharp.
  const reach = Math.max(2, Math.round(best * DIP_REACH));
  const low = Math.max(tauMin, best - reach);
  const high = Math.min(tauMax - 1, best + reach);
  let lag = best;
  for (let tau = low; tau <= high; tau += 1) {
    if ((difference[tau] ?? Infinity) < (difference[lag] ?? Infinity)) lag = tau;
  }
  // Still falling at the edge of the search: the period lies beyond it.
  if (lag === low && (difference[low - 1] ?? Infinity) < (difference[low] ?? 0)) return null;
  if (lag === high && (difference[high + 1] ?? Infinity) < (difference[high] ?? 0)) return null;

  // Parabola through the raw difference around the dip, for a period finer than a sample.
  const before = difference[lag - 1] ?? 0;
  const middle = difference[lag] ?? 0;
  const after = difference[lag + 1] ?? 0;
  const curve = before - 2 * middle + after;
  let shift = curve > 0 ? (before - after) / (2 * curve) : 0;
  if (!Number.isFinite(shift) || Math.abs(shift) > 1) shift = 0;
  const frequency = sampleRate / (lag + shift);
  if (frequency < minHz / EDGE_TOLERANCE || frequency > maxHz * EDGE_TOLERANCE) return null;
  return {
    frequency,
    confidence: Math.min(1, Math.max(0, 1 - at(lag))),
  };
}
