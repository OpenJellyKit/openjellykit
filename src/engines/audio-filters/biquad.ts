import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type FilterKind = 'peaking' | 'lowshelf' | 'highshelf' | 'highpass' | 'lowpass';

/** One filter, as plain data so that it can be sent to a worker. */
export type FilterBand = {
  kind: FilterKind;
  /** Centre (peaking), corner (shelves) or cut-off (passes) frequency in Hz. */
  frequency: number;
  /** Boost or cut in dB. Used by peaking and shelf filters; ignored by the passes. */
  gainDb?: number;
  /** Bandwidth of a peak, steepness of a shelf or resonance of a pass. Default 1/√2. */
  q?: number;
};

/** Normalised biquad coefficients (a0 = 1). */
export type Biquad = { b0: number; b1: number; b2: number; a1: number; a2: number };

export const MIN_FREQUENCY = 10;
export const MAX_FREQUENCY = 40_000;
export const MAX_GAIN_DB = 24;
export const MIN_Q = 0.1;
export const MAX_Q = 24;
export const DEFAULT_Q = Math.SQRT1_2;
/** The Q of the two sections of a fourth-order Butterworth pass (24 dB per octave). */
export const BUTTERWORTH_4_Q: readonly [number, number] = [0.541_196_1, 1.306_563];

/** Where a frequency is treated as at or above the Nyquist limit. */
const NYQUIST_SHARE = 0.49;

const show = (value: number): string => (Number.isFinite(value) ? String(value) : '?');

/** Throws the engine's message when a band's values are out of range. */
export function checkBand(band: FilterBand): void {
  const { frequency, gainDb = 0, q = DEFAULT_Q } = band;
  if (!Number.isFinite(frequency) || frequency < MIN_FREQUENCY || frequency > MAX_FREQUENCY) {
    throw new ToolError(
      s.badFrequency(show(frequency), String(MIN_FREQUENCY), String(MAX_FREQUENCY)),
    );
  }
  if (!Number.isFinite(gainDb) || Math.abs(gainDb) > MAX_GAIN_DB) {
    throw new ToolError(s.badGain(show(gainDb), String(MAX_GAIN_DB)));
  }
  if (!Number.isFinite(q) || q < MIN_Q || q > MAX_Q) {
    throw new ToolError(s.badQ(show(q), String(MIN_Q), String(MAX_Q)));
  }
}

/**
 * The coefficients of one band at a sample rate (formulas of the widely used
 * "audio EQ cookbook"), or null when the band would leave the sound as it is:
 * a peak or shelf of 0 dB, or a peak, high shelf or low pass at or above the
 * Nyquist limit. A high pass or low shelf above that limit is pulled just
 * below it, where it still acts on everything the file can hold.
 */
export function designBiquad(band: FilterBand, sampleRate: number): Biquad | null {
  checkBand(band);
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) throw new ToolError(s.badRate);
  const { kind, gainDb = 0, q = DEFAULT_Q } = band;
  const limit = sampleRate * NYQUIST_SHARE;
  const aboveLimit = band.frequency >= limit;
  if ((kind === 'peaking' || kind === 'lowshelf' || kind === 'highshelf') && gainDb === 0) {
    return null;
  }
  if (aboveLimit && (kind === 'peaking' || kind === 'highshelf' || kind === 'lowpass')) {
    return null;
  }
  const frequency = Math.min(band.frequency, limit);
  const w0 = (2 * Math.PI * frequency) / sampleRate;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const A = 10 ** (gainDb / 40);
  const root = 2 * Math.sqrt(A) * alpha;

  let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
  switch (kind) {
    case 'peaking':
      b0 = 1 + alpha * A;
      b1 = -2 * cos;
      b2 = 1 - alpha * A;
      a0 = 1 + alpha / A;
      a1 = -2 * cos;
      a2 = 1 - alpha / A;
      break;
    case 'lowshelf':
      b0 = A * (A + 1 - (A - 1) * cos + root);
      b1 = 2 * A * (A - 1 - (A + 1) * cos);
      b2 = A * (A + 1 - (A - 1) * cos - root);
      a0 = A + 1 + (A - 1) * cos + root;
      a1 = -2 * (A - 1 + (A + 1) * cos);
      a2 = A + 1 + (A - 1) * cos - root;
      break;
    case 'highshelf':
      b0 = A * (A + 1 + (A - 1) * cos + root);
      b1 = -2 * A * (A - 1 + (A + 1) * cos);
      b2 = A * (A + 1 + (A - 1) * cos - root);
      a0 = A + 1 - (A - 1) * cos + root;
      a1 = 2 * (A - 1 - (A + 1) * cos);
      a2 = A + 1 - (A - 1) * cos - root;
      break;
    case 'lowpass':
      b0 = (1 - cos) / 2;
      b1 = 1 - cos;
      b2 = (1 - cos) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    case 'highpass':
      b0 = (1 + cos) / 2;
      b1 = -(1 + cos);
      b2 = (1 + cos) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

/** The designed filters of a list of bands, leaving out those that do nothing. */
export function designBands(bands: readonly FilterBand[], sampleRate: number): Biquad[] {
  const filters: Biquad[] = [];
  for (const band of bands) {
    const filter = designBiquad(band, sampleRate);
    if (filter) filters.push(filter);
  }
  return filters;
}

/**
 * Runs one channel through the filters in turn (transposed direct form II,
 * computed in double precision). A NaN or infinite sample counts as silence.
 * Returns a new array; the input is not changed.
 */
export function filterChannel(input: Float32Array, filters: readonly Biquad[]): Float32Array {
  const output = new Float32Array(input);
  for (const { b0, b1, b2, a1, a2 } of filters) {
    let z1 = 0;
    let z2 = 0;
    for (let index = 0; index < output.length; index += 1) {
      const value = output[index] ?? 0;
      // A NaN or infinite sample would stay in the feedback and wipe out the rest of the channel.
      const x = Number.isFinite(value) ? value : 0;
      const y = b0 * x + z1;
      z1 = b1 * x - a1 * y + z2;
      z2 = b2 * x - a2 * y;
      output[index] = y;
    }
  }
  return output;
}

/** Filters every channel with the same bands. */
export function filterChannels(
  channels: readonly Float32Array[],
  bands: readonly FilterBand[],
  sampleRate: number,
): Float32Array[] {
  const filters = designBands(bands, sampleRate);
  return channels.map((channel) => filterChannel(channel, filters));
}

/** The combined gain of the filters at a frequency, in dB (-Infinity where they cancel it). */
export function magnitudeDb(
  filters: readonly Biquad[],
  frequency: number,
  sampleRate: number,
): number {
  const w = (2 * Math.PI * frequency) / sampleRate;
  const c1 = Math.cos(w);
  const s1 = Math.sin(w);
  const c2 = Math.cos(2 * w);
  const s2 = Math.sin(2 * w);
  let total = 0;
  for (const { b0, b1, b2, a1, a2 } of filters) {
    // H(e^jw) with z^-1 = cos w - j sin w.
    const nr = b0 + b1 * c1 + b2 * c2;
    const ni = -(b1 * s1 + b2 * s2);
    const dr = 1 + a1 * c1 + a2 * c2;
    const di = -(a1 * s1 + a2 * s2);
    total += 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di));
  }
  return total;
}
