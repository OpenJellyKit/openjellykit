import { ToolError } from '@/lib/errors';
import { checkBudget } from './budget';
import { frameCount, interpolate, type AudioData } from './dsp';
import { s } from './strings';

export const MIN_TEMPO = 0.25;
export const MAX_TEMPO = 4;
export const MAX_PITCH_SEMITONES = 24;

/**
 * WSOLA (waveform-similarity overlap-add). The output is built from Hann
 * windowed frames laid down every HOP seconds. Each frame is read from the
 * input near where the tempo says it belongs, shifted by up to SEARCH seconds
 * to the place whose waveform best continues the frame before it, so that
 * overlapping frames add in phase instead of cancelling. 20 ms hops keep
 * speech and most music clean; the search spans one period of anything down
 * to 50 Hz.
 */
const HOP_SECONDS = 0.02;
const SEARCH_SECONDS = 0.01;

/** One channel averaged from all of them, for choosing where frames go. */
function guideOf(audio: AudioData): Float32Array {
  const [first] = audio.channels;
  if (!first) return new Float32Array(0);
  if (audio.channels.length === 1) return first;
  const length = first.length;
  const mono = new Float32Array(length);
  const invCount = 1 / audio.channels.length;
  for (const channel of audio.channels) {
    for (let index = 0; index < length; index += 1) {
      mono[index]! += channel[index]! * invCount;
    }
  }
  return mono;
}

/** Every `factor` samples averaged into one: a cheap low-pass and decimation for the coarse search. */
function decimate(source: Float32Array, factor: number): Float32Array {
  if (factor === 1) return source;
  const len = source.length;
  const outLen = Math.ceil(len / factor);
  const out = new Float32Array(outLen);
  const invFactor = 1 / factor;
  for (let cell = 0; cell < outLen; cell += 1) {
    const start = cell * factor;
    const end = Math.min(len, start + factor);
    let sum = 0;
    for (let i = start; i < end; i += 1) {
      sum += source[i]!;
    }
    out[cell] = sum * invFactor;
  }
  return out;
}

/** Prefix sum of squared samples: `prefix[b] - prefix[a]` is the energy in `[a, b)` in O(1). */
function energyPrefixOf(signal: Float32Array): Float64Array {
  const len = signal.length;
  const prefix = new Float64Array(len + 1);
  let sum = 0;
  for (let i = 0; i < len; i += 1) {
    const v = signal[i]!;
    sum += v * v;
    prefix[i + 1] = sum;
  }
  return prefix;
}

/**
 * Similarity of `length` samples at `candidate` to those at `target`,
 * normalised by the candidate's energy (via O(1) prefix-sum lookup) so that
 * loud passages do not win simply by being loud. Reads outside the signal count
 * as silence.
 */
function similarity(
  signal: Float32Array,
  energyPrefix: Float64Array,
  target: number,
  candidate: number,
  length: number,
): number {
  const sigLen = signal.length;
  const cStart = candidate < 0 ? 0 : candidate > sigLen ? sigLen : candidate;
  const cEndRaw = candidate + length;
  const cEnd = cEndRaw < 0 ? 0 : cEndRaw > sigLen ? sigLen : cEndRaw;
  const energy = cEnd > cStart ? energyPrefix[cEnd]! - energyPrefix[cStart]! : 0;
  if (!(energy > 0)) return 0;

  let startIdx = 0;
  if (-target > startIdx) startIdx = -target;
  if (-candidate > startIdx) startIdx = -candidate;
  let endIdx = length;
  const maxT = sigLen - target;
  if (maxT < endIdx) endIdx = maxT;
  const maxC = sigLen - candidate;
  if (maxC < endIdx) endIdx = maxC;

  let dot = 0;
  for (let index = startIdx; index < endIdx; index += 1) {
    dot += signal[target + index]! * signal[candidate + index]!;
  }
  return dot / Math.sqrt(energy);
}

/** The start in [from, to] most similar to `target`; ties go to the one nearest `prefer`. */
function bestStart(
  signal: Float32Array,
  energyPrefix: Float64Array,
  target: number,
  from: number,
  to: number,
  length: number,
  prefer: number,
): number {
  let best = prefer;
  let bestScore = -Infinity;
  for (let candidate = from; candidate <= to; candidate += 1) {
    const score = similarity(signal, energyPrefix, target, candidate, length);
    if (
      score > bestScore + 1e-9 ||
      (Math.abs(score - bestScore) <= 1e-9 &&
        Math.abs(candidate - prefer) < Math.abs(best - prefer))
    ) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Plays the audio `tempo` times as fast without changing its pitch: the
 * duration divides by the tempo (2 is twice as fast, half as long). The sample
 * rate and the channel count are kept, and every channel is cut at the same
 * places so that the stereo image holds.
 */
export function timeStretch(audio: AudioData, tempo: number): AudioData {
  if (!(tempo >= MIN_TEMPO && tempo <= MAX_TEMPO)) throw new ToolError(s.badTempo);
  const length = frameCount(audio);
  if (tempo === 1 || length === 0) {
    return { sampleRate: audio.sampleRate, channels: audio.channels.map((c) => c.slice()) };
  }
  const outLength = Math.round(length / tempo);
  checkBudget(outLength * audio.channels.length);

  const rate = audio.sampleRate;
  const hop = Math.max(8, Math.round(rate * HOP_SECONDS));
  const size = hop * 2;
  const search = Math.max(1, Math.round(rate * SEARCH_SECONDS));
  const factor = Math.max(1, Math.round(rate / 12_000));
  const window = Float32Array.from(
    { length: size },
    (_, index) => 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / size),
  );

  const guide = guideOf(audio);
  const guideEnergy = energyPrefixOf(guide);
  const coarse = decimate(guide, factor);
  const coarseEnergy = factor === 1 ? guideEnergy : energyPrefixOf(coarse);
  const coarseLength = Math.max(1, Math.floor(hop / factor));
  const numChannels = audio.channels.length;
  const out = audio.channels.map(() => new Float32Array(outLength));
  const weight = new Float32Array(outLength);

  let previous: number | null = null;
  // The first frame starts one hop before zero so that every output sample is
  // covered by two frames whose windows sum to one.
  for (let position = -hop; position < outLength; position += hop) {
    const nominal = Math.round((position + hop) * tempo - hop);
    let start = nominal;
    if (previous !== null) {
      // The previous frame's natural continuation: what would follow it with no cut.
      const target = previous + hop;
      const roughly =
        factor *
        bestStart(
          coarse,
          coarseEnergy,
          Math.round(target / factor),
          Math.floor((nominal - search) / factor),
          Math.ceil((nominal + search) / factor),
          coarseLength,
          Math.round(nominal / factor),
        );
      start = bestStart(
        guide,
        guideEnergy,
        target,
        Math.max(nominal - search, roughly - factor + 1),
        Math.min(nominal + search, roughly + factor - 1),
        hop,
        roughly,
      );
    }

    const idxStart = position < 0 ? -position : 0;
    const idxEnd = position + size > outLength ? outLength - position : size;
    for (let index = idxStart; index < idxEnd; index += 1) {
      weight[position + index]! += window[index]!;
    }
    const srcIdxStart = -start > idxStart ? -start : idxStart;
    const srcIdxEnd = length - start < idxEnd ? length - start : idxEnd;
    if (srcIdxStart < srcIdxEnd) {
      // Channel-outer, sample-inner loop so memory writes stride contiguously.
      for (let ch = 0; ch < numChannels; ch += 1) {
        const source = audio.channels[ch]!;
        const target = out[ch]!;
        for (let index = srcIdxStart; index < srcIdxEnd; index += 1) {
          target[position + index]! += window[index]! * source[start + index]!;
        }
      }
    }
    previous = start;
  }

  for (let ch = 0; ch < numChannels; ch += 1) {
    const channel = out[ch]!;
    for (let index = 0; index < outLength; index += 1) {
      const w = weight[index]!;
      channel[index] = w > 1e-6 ? channel[index]! / w : 0;
    }
  }
  return { sampleRate: rate, channels: out };
}

/** 12 semitones -> 2 (one octave up). */
export const semitonesToRatio = (semitones: number): number => 2 ** (semitones / 12);

/**
 * Moves every pitch by `semitones` (fractions allowed: 0.5 is 50 cents)
 * without changing the duration: the audio is time-stretched by the pitch
 * ratio, then read back at that ratio with the band-limited resampler, so the
 * length comes out exactly as it went in.
 */
export function pitchShift(audio: AudioData, semitones: number): AudioData {
  if (!(Math.abs(semitones) <= MAX_PITCH_SEMITONES)) throw new ToolError(s.badPitch);
  const length = frameCount(audio);
  if (semitones === 0 || length === 0) {
    return { sampleRate: audio.sampleRate, channels: audio.channels.map((c) => c.slice()) };
  }
  const stretched = timeStretch(audio, 1 / semitonesToRatio(semitones));
  const step = frameCount(stretched) / length;
  return {
    sampleRate: audio.sampleRate,
    channels: stretched.channels.map((channel) => interpolate(channel, step, length)),
  };
}
