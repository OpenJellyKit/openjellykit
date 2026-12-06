import type { AudioData } from '@/engines/audio-buffer';
import { throwIfAborted, ToolError } from '@/lib/errors';
import { s } from './strings';

/** Frames processed between two looks at the abort signal and two progress reports. */
export const BLOCK = 32_768;

/** The most an echo or a reverb adds after the end of the input, in seconds. */
export const MAX_TAIL_SECONDS = 12;

export const MIN_RATE = 3000;
export const MAX_RATE = 384_000;

/** How a long effect reports and stops: checked between blocks of `BLOCK` frames. */
export type RunContext = {
  signal?: AbortSignal;
  /** Called with the fraction done, 0 to 1, at most once per block. */
  onProgress?: (fraction: number) => void;
};

/**
 * A function to call between blocks: it throws an AbortError once the signal
 * has fired and reports `done / total` as progress.
 */
export function ticker(context: RunContext | undefined, total: number): (done: number) => void {
  const signal = context?.signal;
  const report = context?.onProgress;
  return (done) => {
    throwIfAborted(signal);
    report?.(total > 0 ? Math.min(1, done / total) : 1);
  };
}

/** Throws the given message unless `value` is a number from `min` to `max` (NaN is refused). */
export function inRange(value: unknown, min: number, max: number, message: string): number {
  if (typeof value !== 'number' || !(value >= min && value <= max)) throw new ToolError(message);
  return value;
}

/** Refuses audio with no channels, channels of different lengths or an impossible rate. */
export function checkAudio(audio: AudioData): number {
  inRange(audio.sampleRate, MIN_RATE, MAX_RATE, s.badRate);
  const first = audio.channels[0];
  if (!first || audio.channels.some((channel) => channel.length !== first.length)) {
    throw new ToolError(s.badAudio);
  }
  return first.length;
}

export const frames = (audio: AudioData): number => audio.channels[0]?.length ?? 0;

/** Channels for a result: the input's own arrays when working in place, else new ones. */
export function outputChannels(
  audio: AudioData,
  inPlace: boolean,
  length?: number,
): Float32Array[] {
  if (inPlace && (length === undefined || length === frames(audio))) return audio.channels;
  const size = length ?? frames(audio);
  return audio.channels.map(() => new Float32Array(size));
}

/** Values this small are set to zero in feedback loops, so a fading tail never slows to denormals. */
export const TINY = 1e-20;

/**
 * A raised-cosine fade to silence over the last `count` frames of `channel`,
 * starting at `from`. Used where a tail is cut at its bound.
 */
export function fadeTail(channel: Float32Array, from: number, count: number): void {
  for (let i = 0; i < count; i += 1) {
    const index = from + i;
    if (index >= channel.length) break;
    channel[index] = (channel[index] ?? 0) * (0.5 + 0.5 * Math.cos((Math.PI * (i + 1)) / count));
  }
}
