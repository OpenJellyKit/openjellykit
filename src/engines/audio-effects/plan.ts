/**
 * Chain types, validation and output-shape planning. Separate from `chain.ts`
 * so tool pages that plan and budget chains before sending them to the worker
 * do not bundle `runChain` or any of the audio DSP processors.
 */
import { ToolError } from '@/lib/errors';
import { inRange } from './core';
import {
  checkEcho,
  checkFilter,
  checkGain,
  checkLimit,
  checkReverb,
  checkRingMod,
  checkRotate,
  checkSaturate,
  echoTailFrames,
  reverbTailFrames,
  type EchoParams,
  type FilterParams,
  type GainParams,
  type LimitParams,
  type LimitReport,
  type ReverbParams,
  type RingModParams,
  type RotateParams,
  type SaturateParams,
} from './params';
import { s } from './strings';

/** One step of an effect chain, as plain data that can be sent to a worker or saved. */
export type EffectStep =
  | { effect: 'filter'; params: FilterParams }
  | { effect: 'echo'; params: EchoParams }
  | { effect: 'reverb'; params: ReverbParams }
  | { effect: 'ringMod'; params: RingModParams }
  | { effect: 'saturate'; params: SaturateParams }
  | { effect: 'gain'; params: GainParams }
  | { effect: 'limit'; params: LimitParams }
  | { effect: 'rotate'; params: RotateParams }
  /** Tape-style speed change from `@/engines/audio-buffer`: pitch moves with the speed. */
  | { effect: 'speed'; params: { factor: number } }
  /** Pitch shift from `@/engines/audio-buffer` that keeps the length. */
  | { effect: 'pitch'; params: { semitones: number } };

export type EffectChain = readonly EffectStep[];

export const MAX_STEPS = 32;
export const MIN_SPEED = 0.25;
export const MAX_SPEED = 4;
export const MAX_PITCH = 24;

/** Facts about a run of a chain. */
export type ChainReport = {
  sampleRate: number;
  channels: number;
  frames: number;
  seconds: number;
  /** Peaks as gain factors (1 is full scale). */
  inputPeak: number;
  outputPeak: number;
  /** What the last limit step did, when the chain has one. */
  limiter?: LimitReport;
};

/** Checks every step against the sample rate, so a chain fails before any work starts. */
export function checkChain(chain: EffectChain, sampleRate: number): void {
  if (!Array.isArray(chain) || chain.length > MAX_STEPS) throw new ToolError(s.tooLongChain);
  for (const step of chain) {
    const params: unknown = step?.params;
    if (typeof params !== 'object' || params === null) throw new ToolError(s.badEffect);
    switch (step.effect) {
      case 'filter':
        checkFilter(step.params, sampleRate);
        break;
      case 'echo':
        checkEcho(step.params);
        break;
      case 'reverb':
        checkReverb(step.params);
        break;
      case 'ringMod':
        checkRingMod(step.params);
        break;
      case 'saturate':
        checkSaturate(step.params);
        break;
      case 'gain':
        checkGain(step.params);
        break;
      case 'limit':
        checkLimit(step.params);
        break;
      case 'rotate':
        checkRotate(step.params);
        break;
      case 'speed':
        inRange(step.params.factor, MIN_SPEED, MAX_SPEED, s.badSpeed);
        break;
      case 'pitch':
        inRange(step.params.semitones, -MAX_PITCH, MAX_PITCH, s.badPitch);
        break;
      default:
        throw new ToolError(s.badEffect);
    }
  }
}

export type ChainShape = { frames: number; channels: number };

/**
 * The length and channel count a chain will produce from input of this
 * shape, without running it: for a size estimate before rendering. Input with
 * more than two channels is first mixed down to two (`downmixToStereo`).
 */
export function chainOutputShape(
  input: ChainShape,
  sampleRate: number,
  chain: EffectChain,
): ChainShape {
  checkChain(chain, sampleRate);
  let length = input.frames;
  let channels = Math.min(2, input.channels);
  for (const step of chain) {
    switch (step.effect) {
      case 'speed':
        length = step.params.factor === 1 ? length : Math.floor(length / step.params.factor);
        break;
      case 'echo':
        length += echoTailFrames(step.params, sampleRate);
        break;
      case 'reverb':
        length += reverbTailFrames(step.params, sampleRate);
        channels = 2;
        break;
      case 'rotate':
        channels = 2;
        break;
      default:
        break;
    }
  }
  return { frames: length, channels };
}
