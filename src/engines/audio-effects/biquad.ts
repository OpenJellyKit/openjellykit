import type { AudioData } from '@/engines/audio-buffer';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { BLOCK, checkAudio, inRange, outputChannels, ticker, TINY, type RunContext } from './core';
import { s } from './strings';

export type FilterType = 'lowpass' | 'highpass' | 'bandpass' | 'lowshelf' | 'highshelf' | 'peaking';

export const FILTER_TYPES: readonly FilterType[] = [
  'lowpass',
  'highpass',
  'bandpass',
  'lowshelf',
  'highshelf',
  'peaking',
];

export type FilterParams = {
  type: FilterType;
  /** Corner (pass filters, shelves) or centre (band-pass, peaking) frequency in Hz. */
  frequency: number;
  /** Q. Defaults to 1/√2: the flattest pass band, and a shelf with a slope of 1. */
  q?: number;
  /** Gain in dB of the shelves and the peaking filter; ignored by the others. */
  gainDb?: number;
};

/** Second-order section, normalised so that a0 is 1. */
export type Biquad = { b0: number; b1: number; b2: number; a1: number; a2: number };

export const MIN_FILTER_HZ = 10;
/** The highest corner allowed, as a fraction of the sample rate (just under Nyquist). */
export const MAX_FILTER_FRACTION = 0.49;
export const MIN_Q = 0.1;
export const MAX_Q = 24;
export const MAX_FILTER_GAIN_DB = 36;
export const BUTTERWORTH_Q = Math.SQRT1_2;

export const maxFilterFrequency = (sampleRate: number): number =>
  Math.floor(sampleRate * MAX_FILTER_FRACTION);

/** Checks the parameters against the rate, throwing the message a person reads. */
export function checkFilter(params: FilterParams, sampleRate: number): void {
  if (!FILTER_TYPES.includes(params.type)) throw new ToolError(s.badFilterType);
  const high = maxFilterFrequency(sampleRate);
  inRange(
    params.frequency,
    MIN_FILTER_HZ,
    high,
    s.badFrequency(formatNumber(MIN_FILTER_HZ), formatNumber(high)),
  );
  inRange(params.q ?? BUTTERWORTH_Q, MIN_Q, MAX_Q, s.badQ);
  inRange(params.gainDb ?? 0, -MAX_FILTER_GAIN_DB, MAX_FILTER_GAIN_DB, s.badFilterGain);
}

/**
 * Coefficients from the audio-EQ formulas (bilinear transform of the analogue
 * prototypes, with the frequency pre-warped so the corner lands exactly where
 * asked). Shelves use the Q form: at Q = 1/√2 the slope is 1, the steepest
 * without overshoot. The band-pass has 0 dB at its centre.
 */
export function biquadCoefficients(params: FilterParams, sampleRate: number): Biquad {
  checkFilter(params, sampleRate);
  const q = params.q ?? BUTTERWORTH_Q;
  const w0 = (2 * Math.PI * params.frequency) / sampleRate;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const A = 10 ** ((params.gainDb ?? 0) / 40);
  const root = 2 * Math.sqrt(A) * alpha;
  let b0: number;
  let b1: number;
  let b2: number;
  let a0: number;
  let a1: number;
  let a2: number;
  switch (params.type) {
    case 'lowpass':
      b0 = (1 - cos) / 2;
      b1 = 1 - cos;
      b2 = b0;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    case 'highpass':
      b0 = (1 + cos) / 2;
      b1 = -(1 + cos);
      b2 = b0;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    case 'bandpass':
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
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
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

/** The gain in dB of a section at `frequency`, from its transfer function on the unit circle. */
export function magnitudeDb(biquad: Biquad, frequency: number, sampleRate: number): number {
  const w = (2 * Math.PI * frequency) / sampleRate;
  const c1 = Math.cos(w);
  const s1 = Math.sin(w);
  const c2 = Math.cos(2 * w);
  const s2 = Math.sin(2 * w);
  const nr = biquad.b0 + biquad.b1 * c1 + biquad.b2 * c2;
  const ni = -(biquad.b1 * s1 + biquad.b2 * s2);
  const dr = 1 + biquad.a1 * c1 + biquad.a2 * c2;
  const di = -(biquad.a1 * s1 + biquad.a2 * s2);
  return 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di));
}

/** True when both poles lie inside the unit circle (the stability triangle). */
export function isStable({ a1, a2 }: Biquad): boolean {
  return Math.abs(a2) < 1 && Math.abs(a1) < 1 + a2;
}

/** Runs one section over every channel (transposed direct form II, in double precision). */
export function runBiquad(
  audio: AudioData,
  biquad: Biquad,
  inPlace: boolean,
  context?: RunContext,
): AudioData {
  const length = checkAudio(audio);
  const out = outputChannels(audio, inPlace);
  const { b0, b1, b2, a1, a2 } = biquad;
  const tick = ticker(context, length * audio.channels.length);
  let done = 0;
  for (const [c, input] of audio.channels.entries()) {
    const output = out[c] as Float32Array;
    let z1 = 0;
    let z2 = 0;
    for (let start = 0; start < length; start += BLOCK) {
      tick(done);
      const end = Math.min(length, start + BLOCK);
      for (let i = start; i < end; i += 1) {
        const x = input[i] as number;
        const y = b0 * x + z1;
        z1 = b1 * x - a1 * y + z2;
        z2 = b2 * x - a2 * y;
        output[i] = y;
      }
      if (Math.abs(z1) < TINY) z1 = 0;
      if (Math.abs(z2) < TINY) z2 = 0;
      done += end - start;
    }
  }
  tick(done);
  return { sampleRate: audio.sampleRate, channels: out };
}

/** The audio through one filter section. Returns new arrays. */
export function filter(audio: AudioData, params: FilterParams, context?: RunContext): AudioData {
  checkAudio(audio);
  return runBiquad(audio, biquadCoefficients(params, audio.sampleRate), false, context);
}
