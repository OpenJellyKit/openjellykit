/**
 * Parameter types, limits, validation and tail-length math for every effect in
 * `@/engines/audio-effects`. Kept free of DSP loops so pages that plan or
 * validate a chain before sending it to the worker do not bundle the audio math.
 */
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { inRange, MAX_TAIL_SECONDS } from './core';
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

export type EchoParams = {
  /** Seconds between the sound and its first echo, and between echoes. */
  time: number;
  /** Level of each echo relative to the one before, 0 to 0.95. */
  feedback: number;
  /** 0 is the dry sound only, 1 the echoes only: dry × (1 − mix) + echoes × mix. */
  mix: number;
};

export const MIN_DELAY_SECONDS = 0.001;
export const MAX_DELAY_SECONDS = 2;
export const MAX_FEEDBACK = 0.95;

/** Echoes are rendered until they fall below this fraction of the first one (−60 dB). */
const ECHO_FLOOR = 0.001;

export function checkEcho(params: EchoParams): void {
  inRange(params.time, MIN_DELAY_SECONDS, MAX_DELAY_SECONDS, s.badDelayTime);
  inRange(params.feedback, 0, MAX_FEEDBACK, s.badFeedback);
  inRange(params.mix, 0, 1, s.badMix);
}

/** The delay in whole samples (at least one). */
export const delayFrames = (time: number, sampleRate: number): number =>
  Math.max(1, Math.round(time * sampleRate));

export function naturalEchoTail(params: EchoParams, sampleRate: number): number {
  checkEcho(params);
  if (params.mix === 0) return 0;
  const delay = delayFrames(params.time, sampleRate);
  const repeats =
    params.feedback > 0 ? 1 + Math.ceil(Math.log(ECHO_FLOOR) / Math.log(params.feedback)) : 1;
  return repeats * delay;
}

/**
 * How much longer the result is than the input, in frames: until the echoes
 * are 60 dB below the first one, at most `MAX_TAIL_SECONDS`. With no feedback
 * that is a single delay.
 */
export function echoTailFrames(params: EchoParams, sampleRate: number): number {
  return Math.min(naturalEchoTail(params, sampleRate), Math.round(MAX_TAIL_SECONDS * sampleRate));
}

export type LimitParams = {
  /** The highest level a sample may reach, in dBFS (0 is full scale). */
  ceilingDb: number;
  /** Seconds for the gain to recover after a peak. Default 0.15. */
  release?: number;
  /** Seconds the gain starts falling before a peak. Default 0.005. */
  lookahead?: number;
};

/** What the limiter did, as facts. */
export type LimitReport = {
  /** True when any sample was turned down. */
  acted: boolean;
  /** The deepest gain reduction, in dB (0 when it did not act). */
  maxReductionDb: number;
  /** How long, in seconds, the gain was below 1. */
  reducedSeconds: number;
};

export const DEFAULT_RELEASE = 0.15;
export const DEFAULT_LOOKAHEAD = 0.005;

export function checkLimit(params: LimitParams): void {
  inRange(params.ceilingDb, -20, 0, s.badCeiling);
  inRange(params.release ?? DEFAULT_RELEASE, 0.01, 2, s.badRelease);
  inRange(params.lookahead ?? DEFAULT_LOOKAHEAD, 0.0005, 0.02, s.badLookahead);
}

export type ReverbParams = {
  /** 0 to 1: a small room to a large hall. Sets the spacing of the reflections. */
  size: number;
  /** Seconds for the reverberation to fall by 60 dB (RT60) at low frequencies. */
  decay: number;
  /** 0 to 1: how much faster high frequencies die away than low ones. */
  damping: number;
  /** 0 is the dry sound only, 1 the reverberation only: dry × (1 − mix) + wet × mix. */
  mix: number;
  /** Seconds before the reverberation starts, 0 to 0.25. Default 0. */
  preDelay?: number;
  /** Varies the delay lengths slightly; the same seed always gives the same result. Default 1. */
  seed?: number;
};

export const MIN_DECAY = 0.1;
export const MAX_DECAY = 20;
export const MAX_PRE_DELAY = 0.25;

export function checkReverb(params: ReverbParams): void {
  inRange(params.size, 0, 1, s.badSize);
  inRange(params.decay, MIN_DECAY, MAX_DECAY, s.badDecay);
  inRange(params.damping, 0, 1, s.badDamping);
  inRange(params.mix, 0, 1, s.badMix);
  inRange(params.preDelay ?? 0, 0, MAX_PRE_DELAY, s.badPreDelay);
  const seed = params.seed ?? 1;
  if (!(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff)) {
    throw new ToolError(s.badSeed);
  }
}

/**
 * How much longer the result is than the input, in frames: the pre-delay plus
 * the reverb time, at most `MAX_TAIL_SECONDS` in all. None when the mix is 0.
 */
export function reverbTailFrames(params: ReverbParams, sampleRate: number): number {
  checkReverb(params);
  if (params.mix === 0) return 0;
  const seconds = Math.min(MAX_TAIL_SECONDS, params.decay + (params.preDelay ?? 0));
  return Math.round(seconds * sampleRate);
}

export type RotateDirection = 'clockwise' | 'counterclockwise';

export type RotateParams = {
  /** Seconds for one full turn around the listener. */
  period: number;
  /** Seen from above: clockwise goes front, right, behind, left. */
  direction: RotateDirection;
};

export const MIN_PERIOD = 1;
export const MAX_PERIOD = 120;

export function checkRotate(params: RotateParams): void {
  inRange(params.period, MIN_PERIOD, MAX_PERIOD, s.badPeriod);
  if (params.direction !== 'clockwise' && params.direction !== 'counterclockwise') {
    throw new ToolError(s.badDirection);
  }
}

export type RingModParams = {
  /** The carrier's frequency in Hz. Low (30 to 100 Hz) for a robot voice, higher for a bell-like one. */
  frequency: number;
  /** 0 leaves the sound alone, 1 is the plain product with the carrier. */
  mix: number;
};

export type SaturateParams = {
  /** 1 is nearly clean; higher values round off loud parts more. */
  drive: number;
};

export type GainParams = { db: number };

export const MIN_CARRIER_HZ = 1;
export const MAX_CARRIER_HZ = 5000;
export const MAX_DRIVE = 30;
export const MIN_GAIN_DB = -60;
export const MAX_GAIN_DB = 36;

export function checkRingMod(params: RingModParams): void {
  inRange(params.frequency, MIN_CARRIER_HZ, MAX_CARRIER_HZ, s.badCarrier);
  inRange(params.mix, 0, 1, s.badMix);
}

export function checkSaturate(params: SaturateParams): void {
  inRange(params.drive, 1, MAX_DRIVE, s.badDrive);
}

export function checkGain(params: GainParams): void {
  inRange(params.db, MIN_GAIN_DB, MAX_GAIN_DB, s.badGain);
}
