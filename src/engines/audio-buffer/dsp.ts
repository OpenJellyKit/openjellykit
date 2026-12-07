import { ToolError } from '@/lib/errors';
import { checkBudget } from './budget';
import { s } from './strings';

/** Decoded audio: one Float32Array per channel, all the same length, nominally -1 to 1. */
export type AudioData = { sampleRate: number; channels: Float32Array[] };

export type FadeCurve = 'linear' | 'equal-power' | 's-curve';

export type ChannelMode = 'mono' | 'stereo' | 'swap' | 'left' | 'right';

export const MIN_SPEED = 0.25;
export const MAX_SPEED = 4;
export const MIN_RATE = 3000;
export const MAX_RATE = 384_000;

export const frameCount = (audio: AudioData): number => audio.channels[0]?.length ?? 0;

export const durationOf = (audio: AudioData): number => frameCount(audio) / audio.sampleRate;

/** 6 dB -> 1.995 (a gain factor). */
export const dbToGain = (db: number): number => 10 ** (db / 20);

/** 0.5 -> -6.02 dB. Zero is -Infinity. */
export const gainToDb = (gain: number): number => 20 * Math.log10(gain);

function mapChannels(audio: AudioData, map: (channel: Float32Array) => Float32Array): AudioData {
  return { sampleRate: audio.sampleRate, channels: audio.channels.map(map) };
}

/** The largest absolute sample value in any channel (1 is full scale). Non-finite samples count as silence. */
export function peak(audio: AudioData): number {
  let max = 0;
  for (const channel of audio.channels) {
    for (let index = 0; index < channel.length; index += 1) {
      const raw = channel[index] ?? 0;
      if (!Number.isFinite(raw)) continue;
      const value = Math.abs(raw);
      if (value > max) max = value;
    }
  }
  return max;
}

/** Root mean square over every sample of every channel. Non-finite samples count as silence. */
export function rms(audio: AudioData): number {
  let sum = 0;
  let count = 0;
  for (const channel of audio.channels) {
    for (let index = 0; index < channel.length; index += 1) {
      const value = channel[index] ?? 0;
      if (Number.isFinite(value)) sum += value * value;
    }
    count += channel.length;
  }
  return count === 0 ? 0 : Math.sqrt(sum / count);
}

/** How many finite samples (counting each channel) lie beyond full scale and would clip in fixed-point. */
export function countClipped(audio: AudioData): number {
  let clipped = 0;
  for (const channel of audio.channels) {
    for (let index = 0; index < channel.length; index += 1) {
      const raw = channel[index] ?? 0;
      if (Number.isFinite(raw) && Math.abs(raw) > 1) clipped += 1;
    }
  }
  return clipped;
}

/** Multiplies every sample by the gain that `db` decibels stands for. */
export function applyGain(audio: AudioData, db: number): AudioData {
  const gain = dbToGain(db);
  return mapChannels(audio, (channel) => channel.map((value) => value * gain));
}

function curveAt(curve: FadeCurve, t: number): number {
  if (curve === 'equal-power') return Math.sin((t * Math.PI) / 2);
  if (curve === 's-curve') return (1 - Math.cos(t * Math.PI)) / 2;
  return t;
}

export type FadeOptions = {
  /** Seconds of fade-in from silence at the start. */
  fadeIn: number;
  /** Seconds of fade-out to silence at the end. */
  fadeOut: number;
  curve: FadeCurve;
};

/**
 * Fades in from silence and out to silence. The first sample of a fade-in and
 * the last sample of a fade-out are exactly zero. A fade longer than the audio
 * covers all of it; overlapping fades multiply.
 */
export function fade(audio: AudioData, { fadeIn, fadeOut, curve }: FadeOptions): AudioData {
  const length = frameCount(audio);
  const inFrames = Math.min(length, Math.max(0, Math.round(fadeIn * audio.sampleRate)));
  const outFrames = Math.min(length, Math.max(0, Math.round(fadeOut * audio.sampleRate)));
  return mapChannels(audio, (source) => {
    const channel = source.slice();
    for (let index = 0; index < inFrames; index += 1) {
      channel[index] = (channel[index] ?? 0) * curveAt(curve, index / inFrames);
    }
    for (let index = length - outFrames; index < length; index += 1) {
      channel[index] = (channel[index] ?? 0) * curveAt(curve, (length - 1 - index) / outFrames);
    }
    return channel;
  });
}

/**
 * Scales the audio so that its peak lands on `targetDb` dBFS (0 is full
 * scale). Returns the gain that was applied, in dB.
 */
export function normalize(
  audio: AudioData,
  targetDb: number,
): { audio: AudioData; gainDb: number } {
  const top = peak(audio);
  if (top === 0) throw new ToolError(s.silent);
  const gainDb = targetDb - gainToDb(top);
  return { audio: applyGain(audio, gainDb), gainDb };
}

/** Every channel back to front. */
export function reverse(audio: AudioData): AudioData {
  return mapChannels(audio, (channel) => channel.slice().reverse());
}

/** One channel holding the average of all of them. */
export function toMono(audio: AudioData): AudioData {
  const length = frameCount(audio);
  const count = audio.channels.length;
  const mono = new Float32Array(length);
  for (const channel of audio.channels) {
    for (let index = 0; index < length; index += 1) {
      mono[index] = (mono[index] ?? 0) + (channel[index] ?? 0) / count;
    }
  }
  return { sampleRate: audio.sampleRate, channels: [mono] };
}

/**
 * Two channels: a mono file is copied to both sides, a stereo file is kept as
 * it is, and a file with more channels keeps its first two (front left and
 * right in the usual layouts).
 */
export function toStereo(audio: AudioData): AudioData {
  const [left, right] = audio.channels;
  if (!left) return audio;
  return { sampleRate: audio.sampleRate, channels: [left.slice(), (right ?? left).slice()] };
}

const MINUS_3DB = Math.SQRT1_2;

/**
 * Two channels from more. Quad and 5.1 are mixed with Web Audio speaker downmix weights
 * (L, R, C, LFE, SL, SR; LFE omitted), scaled by the sum of weights so peaks cannot clip.
 * 7.1 adds the second surround pair with the same weight. Other layouts keep their first
 * two channels (front left and right).
 */
export function downmixToStereo(audio: AudioData): AudioData {
  if (audio.channels.length <= 2) return toStereo(audio);
  const length = frameCount(audio);
  const l = audio.channels[0]!;
  const r = audio.channels[1]!;
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  if (audio.channels.length === 4) {
    const sl = audio.channels[2]!;
    const sr = audio.channels[3]!;
    for (let i = 0; i < length; i += 1) {
      left[i] = 0.5 * ((l[i] ?? 0) + (sl[i] ?? 0));
      right[i] = 0.5 * ((r[i] ?? 0) + (sr[i] ?? 0));
    }
  } else if (audio.channels.length === 6 || audio.channels.length === 8) {
    const silent = new Float32Array(length);
    const c = audio.channels[2] ?? silent;
    const sl = audio.channels[4] ?? silent;
    const sr = audio.channels[5] ?? silent;
    const bl = audio.channels[6] ?? silent;
    const br = audio.channels[7] ?? silent;
    const norm = 1 / (1 + MINUS_3DB * (audio.channels.length === 8 ? 3 : 2));
    for (let i = 0; i < length; i += 1) {
      left[i] = ((l[i] ?? 0) + MINUS_3DB * ((c[i] ?? 0) + (sl[i] ?? 0) + (bl[i] ?? 0))) * norm;
      right[i] = ((r[i] ?? 0) + MINUS_3DB * ((c[i] ?? 0) + (sr[i] ?? 0) + (br[i] ?? 0))) * norm;
    }
  } else {
    left.set(l);
    right.set(r);
  }
  return { sampleRate: audio.sampleRate, channels: [left, right] };
}

/** Left and right exchanged. Needs exactly two channels. */
export function swapChannels(audio: AudioData): AudioData {
  const [left, right] = audio.channels;
  if (!left || !right || audio.channels.length !== 2) throw new ToolError(s.needsStereo);
  return { sampleRate: audio.sampleRate, channels: [right.slice(), left.slice()] };
}

/** A single channel, counted from 0 (left). */
export function extractChannel(audio: AudioData, index: number): AudioData {
  const channel = audio.channels[index];
  if (!channel) {
    if (audio.channels.length === 1) throw new ToolError(s.needsStereo);
    throw new ToolError(s.noSuchChannel(index + 1, audio.channels.length));
  }
  return { sampleRate: audio.sampleRate, channels: [channel.slice()] };
}

export function remixChannels(audio: AudioData, mode: ChannelMode): AudioData {
  switch (mode) {
    case 'mono':
      return toMono(audio);
    case 'stereo':
      return toStereo(audio);
    case 'swap':
      return swapChannels(audio);
    case 'left':
      return extractChannel(audio, 0);
    case 'right':
      return extractChannel(audio, 1);
  }
}

/**
 * The part between `start` and `end` seconds (end null: to the end), cut at
 * the nearest samples.
 */
export function trim(audio: AudioData, start: number, end: number | null): AudioData {
  const length = frameCount(audio);
  const detail = s.lengthIs(durationOf(audio).toFixed(3));
  const from = Math.max(0, Math.round(start * audio.sampleRate));
  const to = end === null ? length : Math.min(length, Math.round(end * audio.sampleRate));
  if (end !== null && end <= start) throw new ToolError(s.endBeforeStart);
  if (from >= length) throw new ToolError(s.startPastEnd, { detail });
  return mapChannels(audio, (channel) => channel.slice(from, to));
}

/**
 * Joins clips end to end. They must share a sample rate; a clip with fewer
 * channels has its last channel repeated to match the widest.
 */
export function concat(clips: readonly AudioData[]): AudioData {
  const first = clips[0];
  if (!first) throw new ToolError(s.nothingToJoin);
  if (clips.some((clip) => clip.sampleRate !== first.sampleRate)) {
    throw new ToolError(s.differentRates);
  }
  const width = Math.max(...clips.map((clip) => clip.channels.length));
  const total = clips.reduce((sum, clip) => sum + frameCount(clip), 0);
  const channels = Array.from({ length: width }, () => new Float32Array(total));
  let offset = 0;
  for (const clip of clips) {
    channels.forEach((target, index) => {
      const source = clip.channels[Math.min(index, clip.channels.length - 1)];
      if (source) target.set(source, offset);
    });
    offset += frameCount(clip);
  }
  return { sampleRate: first.sampleRate, channels };
}

// Windowed-sinc interpolation. The kernel reaches ZEROS zero crossings each
// side, tabulated both as a fine 1D kernel (for edges and extreme ratios) and
// as a normalized polyphase bank so interior samples run a pure dot product
// with zero trigonometry, zero boundary clamping, and zero per-sample division.
const ZEROS = 12;
const TABLE_STEPS = 512;
const UNITY_PHASES = 256;
const DOWN_PHASES = 128;
const MAX_POLYPHASE_TAPS = 256;
const POLYPHASE_CACHE_LIMIT = 8;

let kernelTable: Float32Array | null = null;

function kernel(): Float32Array {
  if (kernelTable) return kernelTable;
  const table = new Float32Array(ZEROS * TABLE_STEPS + 2);
  for (let index = 0; index < table.length; index += 1) {
    const x = index / TABLE_STEPS;
    if (x > ZEROS) continue;
    const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
    // Blackman window over [-ZEROS, ZEROS].
    const w =
      0.42 + 0.5 * Math.cos((Math.PI * x) / ZEROS) + 0.08 * Math.cos((2 * Math.PI * x) / ZEROS);
    table[index] = sinc * w;
  }
  kernelTable = table;
  return table;
}

type PolyphaseBank = {
  phases: number;
  halfTaps: number;
  taps: number;
  weights: Float32Array;
};

let unityBank: PolyphaseBank | null = null;
const downBankCache = new Map<number, PolyphaseBank>();

function buildPolyphaseBank(cutoff: number, phases: number): PolyphaseBank {
  const table = kernel();
  const halfTaps = cutoff === 1 ? ZEROS : Math.ceil(ZEROS / cutoff);
  const taps = halfTaps * 2;
  const weights = new Float32Array((phases + 1) * taps);
  const scale = cutoff * TABLE_STEPS;
  const maxPos = ZEROS * TABLE_STEPS;

  for (let p = 0; p <= phases; p += 1) {
    const frac = p / phases;
    const base = p * taps;
    let sum = 0;
    for (let t = 0; t < taps; t += 1) {
      const dist = Math.abs(t - halfTaps + 1 - frac);
      const pos = dist * scale;
      let w = 0;
      if (pos < maxPos) {
        const cell = pos | 0;
        const alpha = pos - cell;
        w = table[cell]! * (1 - alpha) + table[cell + 1]! * alpha;
      }
      weights[base + t] = w;
      sum += w;
    }
    if (sum > 1e-6) {
      const inv = 1 / sum;
      for (let t = 0; t < taps; t += 1) {
        weights[base + t]! *= inv;
      }
    }
  }
  return { phases, halfTaps, taps, weights };
}

function polyphaseBankFor(cutoff: number): PolyphaseBank | null {
  if (cutoff === 1) {
    unityBank ??= buildPolyphaseBank(1, UNITY_PHASES);
    return unityBank;
  }
  const halfTaps = Math.ceil(ZEROS / cutoff);
  if (halfTaps * 2 > MAX_POLYPHASE_TAPS) return null;
  const key = Math.round(cutoff * 1e6);
  let cached = downBankCache.get(key);
  if (!cached) {
    if (downBankCache.size >= POLYPHASE_CACHE_LIMIT) {
      const oldest = downBankCache.keys().next().value;
      if (oldest !== undefined) downBankCache.delete(oldest);
    }
    cached = buildPolyphaseBank(cutoff, DOWN_PHASES);
    downBankCache.set(key, cached);
  }
  return cached;
}

function interpolateBoundarySample(
  source: Float32Array,
  table: Float32Array,
  x: number,
  reach: number,
  scale: number,
  last: number,
): number {
  const lo = Math.max(0, Math.ceil(x - reach));
  const hi = Math.min(last, Math.floor(x + reach));
  let sum = 0;
  let weights = 0;
  for (let j = lo; j <= hi; j += 1) {
    const position = Math.abs(x - j) * scale;
    const cell = position | 0;
    const fraction = position - cell;
    const weight = (table[cell] ?? 0) * (1 - fraction) + (table[cell + 1] ?? 0) * fraction;
    sum += source[j]! * weight;
    weights += weight;
  }
  // Dividing by the weights keeps a constant signal constant, at the edges too.
  return weights > 1e-6 ? sum / weights : 0;
}

/**
 * Reads `source` at positions 0, step, 2·step… producing `length` samples.
 * When step > 1 (reading faster) the kernel is widened so that it also
 * filters out what the new rate cannot hold, instead of letting it alias.
 */
export function interpolate(source: Float32Array, step: number, length: number): Float32Array {
  const out = new Float32Array(length);
  if (length === 0 || source.length === 0) return out;

  const table = kernel();
  const cutoff = Math.min(1, 1 / step);
  const reach = ZEROS / cutoff;
  const scale = cutoff * TABLE_STEPS;
  const last = source.length - 1;
  const bank = polyphaseBankFor(cutoff);

  if (bank) {
    const { phases, halfTaps, taps, weights } = bank;
    // Closed-form interior range where [i - halfTaps + 1, i + halfTaps] stays in [0, last].
    let kStart = Math.min(length, Math.max(0, Math.ceil((halfTaps - 1) / step)));
    while (kStart > 0 && Math.floor((kStart - 1) * step) >= halfTaps - 1) kStart -= 1;
    while (kStart < length && Math.floor(kStart * step) < halfTaps - 1) kStart += 1;

    let kEnd = Math.min(length, Math.floor((last - halfTaps + 1) / step) + 1);
    while (kEnd > kStart && Math.floor((kEnd - 1) * step) + halfTaps > last) kEnd -= 1;
    while (kEnd < length && Math.floor(kEnd * step) + halfTaps <= last) kEnd += 1;
    if (kEnd < kStart) kEnd = kStart;

    for (let k = 0; k < kStart; k += 1) {
      out[k] = interpolateBoundarySample(source, table, k * step, reach, scale, last);
    }
    for (let k = kStart; k < kEnd; k += 1) {
      const x = k * step;
      const i = Math.floor(x);
      const phase = ((x - i) * phases + 0.5) | 0;
      const kBase = phase * taps;
      const sBase = i - halfTaps + 1;
      let sum = 0;
      for (let t = 0; t < taps; t += 1) {
        sum += source[sBase + t]! * weights[kBase + t]!;
      }
      out[k] = sum;
    }
    for (let k = kEnd; k < length; k += 1) {
      out[k] = interpolateBoundarySample(source, table, k * step, reach, scale, last);
    }
    return out;
  }

  // Fallback for extreme downsampling ratios (> 10×): still split interior from edges.
  const halfTaps = Math.ceil(reach);
  let kStart = Math.min(length, Math.max(0, Math.ceil(halfTaps / step)));
  while (kStart < length && Math.ceil(kStart * step - reach) < 0) kStart += 1;
  let kEnd = Math.min(length, Math.floor((last - halfTaps) / step) + 1);
  while (kEnd > kStart && Math.floor((kEnd - 1) * step + reach) > last) kEnd -= 1;
  if (kEnd < kStart) kEnd = kStart;

  for (let k = 0; k < kStart; k += 1) {
    out[k] = interpolateBoundarySample(source, table, k * step, reach, scale, last);
  }
  for (let k = kStart; k < kEnd; k += 1) {
    const x = k * step;
    const lo = Math.ceil(x - reach);
    const hi = Math.floor(x + reach);
    let sum = 0;
    let weights = 0;
    for (let j = lo; j <= hi; j += 1) {
      const position = Math.abs(x - j) * scale;
      const cell = position | 0;
      const fraction = position - cell;
      const weight = table[cell]! * (1 - fraction) + table[cell + 1]! * fraction;
      sum += source[j]! * weight;
      weights += weight;
    }
    out[k] = weights > 1e-6 ? sum / weights : 0;
  }
  for (let k = kEnd; k < length; k += 1) {
    out[k] = interpolateBoundarySample(source, table, k * step, reach, scale, last);
  }
  return out;
}

/** The same audio at another sample rate, band-limited so nothing aliases. */
export function resample(audio: AudioData, sampleRate: number): AudioData {
  if (!(sampleRate >= MIN_RATE && sampleRate <= MAX_RATE)) throw new ToolError(s.badRate);
  if (sampleRate === audio.sampleRate) return mapChannels(audio, (channel) => channel.slice());
  const step = audio.sampleRate / sampleRate;
  const length = Math.round(frameCount(audio) / step);
  checkBudget(length * audio.channels.length);
  return {
    sampleRate,
    channels: audio.channels.map((channel) => interpolate(channel, step, length)),
  };
}

/**
 * Plays the audio `factor` times faster, like a tape: the duration divides by
 * the factor and every pitch multiplies by it. The sample rate is kept.
 */
export function changeSpeed(audio: AudioData, factor: number): AudioData {
  if (!(factor >= MIN_SPEED && factor <= MAX_SPEED)) throw new ToolError(s.badSpeed);
  if (factor === 1) return mapChannels(audio, (channel) => channel.slice());
  const length = Math.floor(frameCount(audio) / factor);
  checkBudget(length * audio.channels.length);
  return mapChannels(audio, (channel) => interpolate(channel, factor, length));
}
