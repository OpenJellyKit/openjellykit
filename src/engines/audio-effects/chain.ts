import { changeSpeed, peak, pitchShift, type AudioData } from '@/engines/audio-buffer';
import { throwIfAborted } from '@/lib/errors';
import { biquadCoefficients, runBiquad } from './biquad';
import { checkAudio, frames, type RunContext } from './core';
import { echo } from './echo';
import { runLimit, type LimitReport } from './limiter';
import {
  chainOutputShape,
  checkChain,
  MAX_PITCH,
  MAX_SPEED,
  MAX_STEPS,
  MIN_SPEED,
  type ChainReport,
  type ChainShape,
  type EffectChain,
  type EffectStep,
} from './plan';
import { reverb } from './reverb';
import { rotate } from './rotate';
import { runGain, runRingMod, runSaturate } from './shape';

export {
  chainOutputShape,
  checkChain,
  MAX_PITCH,
  MAX_SPEED,
  MAX_STEPS,
  MIN_SPEED,
  type ChainReport,
  type ChainShape,
  type EffectChain,
  type EffectStep,
};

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
