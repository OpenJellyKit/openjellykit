import type { AudioData } from '@/engines/audio-buffer';
import { ToolError } from '@/lib/errors';
import {
  BLOCK,
  checkAudio,
  fadeTail,
  inRange,
  MAX_TAIL_SECONDS,
  ticker,
  TINY,
  type RunContext,
} from './core';
import { seededRandom } from './random';
import { s } from './strings';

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

/** Delay lines of the network, in milliseconds at size 0.5 (scale 1.25). */
const BASE_MS = [19.3, 22.9, 26.5, 29.9, 33.7, 37.1, 41.3, 45.7];
const LINES = BASE_MS.length;
/** ±7% variation of each line, drawn from the seed. */
const JITTER = 0.14;
const NORM = 1 / Math.sqrt(LINES);
/** The strongest damping pole (damping 1). */
const MAX_POLE = 0.85;
/**
 * Scales the wet output so that, measured over the whole tail, a unit impulse
 * gives about as much energy as it had going in (checked in the tests for
 * decays from a fraction of a second to many seconds).
 */
const WET_CALIBRATION = 1;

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

/** The lengths of the eight delay lines in frames: distinct, in increasing order. */
export function lineLengths(params: ReverbParams, sampleRate: number): number[] {
  const random = seededRandom(params.seed ?? 1);
  const scale = 0.5 + 1.5 * params.size;
  const lengths = BASE_MS.map((ms) =>
    Math.max(1, Math.round(((ms * scale * sampleRate) / 1000) * (1 + JITTER * (random() - 0.5)))),
  ).sort((a, b) => a - b);
  for (let i = 1; i < lengths.length; i += 1) {
    const before = lengths[i - 1] as number;
    if ((lengths[i] as number) <= before) lengths[i] = before + 1;
  }
  return lengths;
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

/**
 * A feedback delay network: eight delay lines whose outputs are mixed by an
 * 8 × 8 Hadamard matrix (orthogonal, so the loop itself loses nothing) and fed
 * back. Each line is attenuated by 10^(−3·length / (decay·rate)), which makes
 * every path through the network fall 60 dB in `decay` seconds whatever its
 * length. A one-pole low-pass in each line (damping) lets high frequencies die
 * sooner; it has unit gain at 0 Hz, so the decay time holds for low ones.
 *
 * Left input feeds lines 1 to 4 and right input lines 5 to 8; mono feeds all.
 * Left and right outputs read the lines through two different, orthogonal
 * sign patterns, so the two sides are decorrelated. Mono input comes out
 * stereo. The tail is rendered past the end (see `reverbTailFrames`) and its
 * last part fades out. Returns new arrays.
 */
export function reverb(audio: AudioData, params: ReverbParams, context?: RunContext): AudioData {
  const length = checkAudio(audio);
  checkReverb(params);
  if (audio.channels.length > 2) throw new ToolError(s.tooManyChannels);
  const rate = audio.sampleRate;
  const tail = reverbTailFrames(params, rate);
  const total = length + tail;
  const left = audio.channels[0] as Float32Array;
  const right = (audio.channels[1] ?? left) as Float32Array;
  const stereoIn = audio.channels.length === 2;
  const outL = new Float32Array(total);
  const outR = new Float32Array(total);

  const lengths = lineLengths(params, rate);
  const offsets = new Int32Array(LINES);
  let size = 0;
  for (let i = 0; i < LINES; i += 1) {
    offsets[i] = size;
    size += lengths[i] as number;
  }
  const lines = new Float32Array(size);
  const at = new Int32Array(LINES);
  const ends = Int32Array.from(lengths);
  const loss = Float64Array.from(lengths, (n) => 10 ** ((-3 * n) / (params.decay * rate)));
  const pole = MAX_POLE * params.damping;
  const lowpass = new Float64Array(LINES);
  const v = new Float64Array(LINES);
  const out = new Float64Array(LINES);
  const pre = Math.round((params.preDelay ?? 0) * rate);
  const dry = 1 - params.mix;
  // Energy in the loop shrinks by the mean squared loss on each pass, so the whole tail holds
  // about 4 / (1 − mean loss²) for a unit impulse (4: what the input feeds in, below).
  const meanLoss2 = loss.reduce((sum, g) => sum + g * g, 0) / LINES;
  const wetGain = params.mix * 0.5 * Math.sqrt(1 - meanLoss2) * WET_CALIBRATION;
  // Mono input goes into every line at 1/√2, so it carries as much energy as stereo does.
  const feedL = stereoIn ? 1 : Math.SQRT1_2;
  const tick = ticker(context, total);

  for (let start = 0; start < total; start += BLOCK) {
    tick(start);
    const end = Math.min(total, start + BLOCK);
    for (let n = start; n < end; n += 1) {
      const source = n - pre;
      const inL = source >= 0 && source < length ? (left[source] as number) : 0;
      const inR = source >= 0 && source < length ? (right[source] as number) : 0;
      let wetL = 0;
      let wetR = 0;
      for (let i = 0; i < LINES; i += 1) {
        const o = lines[(offsets[i] as number) + (at[i] as number)] as number;
        out[i] = o;
        // Output taps: left reads +−+−+−+−, right reads ++−−++−−.
        wetL += i & 1 ? -o : o;
        wetR += i & 2 ? -o : o;
        const damped = (1 - pole) * o + pole * (lowpass[i] as number);
        lowpass[i] = damped;
        v[i] = (loss[i] as number) * damped;
      }
      // Fast Walsh–Hadamard transform of the eight values, then scaled to keep it orthogonal.
      for (let h = 1; h < LINES; h <<= 1) {
        for (let i = 0; i < LINES; i += h << 1) {
          for (let j = i; j < i + h; j += 1) {
            const a = v[j] as number;
            const b = v[j + h] as number;
            v[j] = a + b;
            v[j + h] = a - b;
          }
        }
      }
      for (let i = 0; i < LINES; i += 1) {
        const feed = stereoIn ? (i < LINES / 2 ? inL : inR) : inL * feedL;
        let next = (v[i] as number) * NORM + feed;
        if (next < TINY && next > -TINY) next = 0;
        const position = at[i] as number;
        lines[(offsets[i] as number) + position] = next;
        at[i] = position + 1 === ends[i] ? 0 : position + 1;
      }
      const dryL = n < length ? (left[n] as number) : 0;
      const dryR = n < length ? (right[n] as number) : 0;
      outL[n] = dry * dryL + wetGain * wetL;
      outR[n] = dry * dryR + wetGain * wetR;
    }
    for (let i = 0; i < LINES; i += 1) {
      if (Math.abs(lowpass[i] as number) < TINY) lowpass[i] = 0;
    }
  }
  if (tail > 0) {
    const fade = Math.min(tail, Math.round(Math.min(1, tail / rate / 4) * rate));
    fadeTail(outL, total - fade, fade);
    fadeTail(outR, total - fade, fade);
  }
  tick(total);
  return { sampleRate: rate, channels: [outL, outR] };
}
