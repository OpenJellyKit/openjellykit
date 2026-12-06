import { changeSpeed, peak, pitchShift, type AudioData } from '@/engines/audio-buffer';
import { throwIfAborted, ToolError } from '@/lib/errors';
import { biquadCoefficients, checkFilter, runBiquad, type FilterParams } from './biquad';
import { checkAudio, frames, inRange, type RunContext } from './core';
import { checkEcho, echo, echoTailFrames, type EchoParams } from './echo';
import { checkLimit, runLimit, type LimitParams, type LimitReport } from './limiter';
import { checkReverb, reverb, reverbTailFrames, type ReverbParams } from './reverb';
import { checkRotate, rotate, type RotateParams } from './rotate';
import {
  checkGain,
  checkRingMod,
  checkSaturate,
  runGain,
  runRingMod,
  runSaturate,
  type GainParams,
  type RingModParams,
  type SaturateParams,
} from './shape';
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

/**
 * Two channels from more, the way the browser itself plays such a file in
 * stereo (the Web Audio "speakers" down-mix): 5.1 (L, R, C, LFE, SL, SR) gives
 * L + √½·(C + SL) and R + √½·(C + SR), so the centre channel, where speech
 * usually is, is kept; quad (L, R, SL, SR) gives ½·(L + SL) and ½·(R + SR);
 * any other count keeps its first two. New arrays.
 */
export function downmixToStereo(audio: AudioData): AudioData {
  const [left, right, ...rest] = audio.channels;
  if (!left || !right) return audio;
  const length = left.length;
  const outL = new Float32Array(length);
  const outR = new Float32Array(length);
  const [c2, c3, c4, c5] = rest;
  if (audio.channels.length === 6 && c2 && c4 && c5) {
    for (let i = 0; i < length; i += 1) {
      const centre = c2[i] as number;
      outL[i] = (left[i] as number) + Math.SQRT1_2 * (centre + (c4[i] as number));
      outR[i] = (right[i] as number) + Math.SQRT1_2 * (centre + (c5[i] as number));
    }
  } else if (audio.channels.length === 4 && c2 && c3) {
    for (let i = 0; i < length; i += 1) {
      outL[i] = 0.5 * ((left[i] as number) + (c2[i] as number));
      outR[i] = 0.5 * ((right[i] as number) + (c3[i] as number));
    }
  } else {
    outL.set(left);
    outR.set(right);
  }
  return { sampleRate: audio.sampleRate, channels: [outL, outR] };
}

/**
 * The loudest sample let into a chain (+80 dB over full scale). A float WAV
 * may hold any value; past this one the feedback loops could overflow.
 */
const LOUDEST_INPUT = 1e4;

/**
 * The audio with every NaN or infinite sample made silent and every absurdly
 * loud one clamped to `LOUDEST_INPUT`, so that one broken sample in a float
 * WAV cannot spread through the feedback loops and turn the rest of the result
 * into NaN (written as silence). Copies only when something is wrong, and
 * then every channel, so a step working in place never writes to the input.
 * `owned` says the channels are already copies that may be changed.
 */
function withFiniteSamples(audio: AudioData, owned: boolean): AudioData {
  const fits = (channel: Float32Array) => {
    for (let i = 0; i < channel.length; i += 1) {
      const x = channel[i] as number;
      // NaN fails both comparisons.
      if (!(x >= -LOUDEST_INPUT && x <= LOUDEST_INPUT)) return false;
    }
    return true;
  };
  if (audio.channels.every(fits)) return audio;
  const channels = audio.channels.map((channel) => {
    const clean = owned ? channel : channel.slice();
    for (let i = 0; i < clean.length; i += 1) {
      const x = clean[i] as number;
      if (x >= -LOUDEST_INPUT && x <= LOUDEST_INPUT) continue;
      clean[i] = Number.isFinite(x) ? Math.sign(x) * LOUDEST_INPUT : 0;
    }
    return clean;
  });
  return { sampleRate: audio.sampleRate, channels };
}

/** Rough relative cost per frame and channel, to share progress fairly between steps. */
const COST: Record<EffectStep['effect'], number> = {
  filter: 1,
  echo: 1.5,
  reverb: 6,
  ringMod: 2,
  saturate: 2,
  gain: 0.5,
  limit: 2,
  rotate: 4,
  speed: 8,
  pitch: 40,
};

/** Runs one step. `owned` says the input is an intermediate result that may be overwritten. */
function runStep(
  audio: AudioData,
  step: EffectStep,
  owned: boolean,
  context: RunContext,
): { audio: AudioData; limiter?: LimitReport } {
  switch (step.effect) {
    case 'filter':
      return {
        audio: runBiquad(audio, biquadCoefficients(step.params, audio.sampleRate), owned, context),
      };
    case 'echo':
      return { audio: echo(audio, step.params, context) };
    case 'reverb':
      return { audio: reverb(audio, step.params, context) };
    case 'ringMod':
      return { audio: runRingMod(audio, step.params, owned, context) };
    case 'saturate':
      return { audio: runSaturate(audio, step.params, owned, context) };
    case 'gain':
      return { audio: runGain(audio, step.params, owned, context) };
    case 'limit': {
      const result = runLimit(audio, step.params, owned, context);
      return { audio: result.audio, limiter: result.report };
    }
    case 'rotate':
      return { audio: rotate(audio, step.params, context) };
    case 'speed':
      // One call with no blocks: in a worker, cancelling ends the worker instead.
      return { audio: changeSpeed(audio, step.params.factor) };
    case 'pitch':
      return { audio: pitchShift(audio, step.params.semitones) };
  }
}

/**
 * Runs the steps in order and returns the result with facts about it. The
 * input is left as it is; each step's result replaces the one before, which
 * is overwritten in place where the effect allows, so at most the input and
 * two results are held at once. Input with more than two channels is mixed
 * down to two (`downmixToStereo`), and NaN, infinite or absurdly loud samples
 * are made safe first (`withFiniteSamples`). Progress covers the whole chain;
 * the signal is looked at between blocks (the speed and pitch steps run as
 * one piece).
 */
export function runChain(
  audio: AudioData,
  chain: EffectChain,
  context: RunContext = {},
): { audio: AudioData; report: ChainReport } {
  checkAudio(audio);
  checkChain(chain, audio.sampleRate);
  const inputPeak = peak(audio);

  // Estimate each step's share of the work from the shape it will see.
  let shape: ChainShape = { frames: frames(audio), channels: Math.min(2, audio.channels.length) };
  const weights = chain.map((step) => {
    const weight = COST[step.effect] * Math.max(1, shape.frames) * shape.channels;
    shape = chainOutputShape(shape, audio.sampleRate, [step]);
    return weight;
  });
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;

  const mixed = audio.channels.length > 2 ? downmixToStereo(audio) : audio;
  let current = withFiniteSamples(mixed, mixed !== audio);
  let owned = current !== audio;
  let limiter: LimitReport | undefined;
  let before = 0;
  for (const [index, step] of chain.entries()) {
    const weight = weights[index] ?? 0;
    throwIfAborted(context.signal);
    const result = runStep(current, step, owned, {
      signal: context.signal,
      onProgress: context.onProgress
        ? (fraction) => context.onProgress?.((before + weight * fraction) / total)
        : undefined,
    });
    if (result.limiter) limiter = result.limiter;
    current = result.audio;
    owned = true;
    before += weight;
    context.onProgress?.(before / total);
  }
  if (!owned)
    current = { sampleRate: audio.sampleRate, channels: audio.channels.map((c) => c.slice()) };
  const length = frames(current);
  return {
    audio: current,
    report: {
      sampleRate: current.sampleRate,
      channels: current.channels.length,
      frames: length,
      seconds: length / current.sampleRate,
      inputPeak,
      outputPeak: peak(current),
      limiter,
    },
  };
}
