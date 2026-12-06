import type { AudioData } from '@/engines/audio-buffer';
import { BLOCK, checkAudio, inRange, outputChannels, ticker, type RunContext } from './core';
import { s } from './strings';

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

/** Applies `shape(sample, frame)` to every sample, in place when asked. */
function mapSamples(
  audio: AudioData,
  inPlace: boolean,
  context: RunContext | undefined,
  shape: (sample: number, frame: number) => number,
): AudioData {
  const length = checkAudio(audio);
  const out = outputChannels(audio, inPlace);
  const tick = ticker(context, length * audio.channels.length);
  let done = 0;
  for (const [c, input] of audio.channels.entries()) {
    const output = out[c] as Float32Array;
    for (let start = 0; start < length; start += BLOCK) {
      tick(done);
      const end = Math.min(length, start + BLOCK);
      for (let i = start; i < end; i += 1) output[i] = shape(input[i] as number, i);
      done += end - start;
    }
  }
  tick(done);
  return { sampleRate: audio.sampleRate, channels: out };
}

/**
 * Ring modulation: each sample times a sine carrier, blended with the
 * original: x · (1 − mix + mix · sin(2π·f·t)). The carrier starts at phase 0
 * on the first frame.
 */
export function runRingMod(
  audio: AudioData,
  params: RingModParams,
  inPlace: boolean,
  context?: RunContext,
): AudioData {
  checkRingMod(params);
  const step = (2 * Math.PI * params.frequency) / audio.sampleRate;
  const { mix } = params;
  return mapSamples(audio, inPlace, context, (x, i) => x * (1 - mix + mix * Math.sin(step * i)));
}

/**
 * Gentle saturation: tanh(drive · x) / tanh(drive). Full scale stays full
 * scale, quiet parts are raised a little and loud ones rounded off rather
 * than clipped. The curve never leaves −1 to 1 for input within it.
 */
export function runSaturate(
  audio: AudioData,
  params: SaturateParams,
  inPlace: boolean,
  context?: RunContext,
): AudioData {
  checkSaturate(params);
  const { drive } = params;
  const scale = 1 / Math.tanh(drive);
  return mapSamples(audio, inPlace, context, (x) => Math.tanh(drive * x) * scale);
}

export function runGain(
  audio: AudioData,
  params: GainParams,
  inPlace: boolean,
  context?: RunContext,
): AudioData {
  checkGain(params);
  const factor = 10 ** (params.db / 20);
  return mapSamples(audio, inPlace, context, (x) => x * factor);
}

/** Ring modulation (see `runRingMod`). Returns new arrays. */
export const ringMod = (audio: AudioData, params: RingModParams, context?: RunContext) =>
  runRingMod(audio, params, false, context);

/** Gentle saturation (see `runSaturate`). Returns new arrays. */
export const saturate = (audio: AudioData, params: SaturateParams, context?: RunContext) =>
  runSaturate(audio, params, false, context);

/** A fixed gain in dB. Returns new arrays. */
export const gain = (audio: AudioData, params: GainParams, context?: RunContext) =>
  runGain(audio, params, false, context);
