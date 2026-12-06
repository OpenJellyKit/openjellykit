import { MAX_DELAY_MS, MIN_DELAY_MS, type GifOptions } from '@/engines/gif-encode';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Options } from './options';
import { s } from './strings';

export type Size = { width: number; height: number };

/** Frames are held as raw pixels until encoded; past this many in all, memory runs short. */
export const MAX_TOTAL_PIXELS = 120_000_000;

/** The GIF's size: the first image's shape, its longest side at most `maxSide`, never enlarged. */
export function outputSize(first: Size, maxSide: number): Size {
  const longest = Math.max(first.width, first.height, 1);
  const scale = Math.min(1, Math.max(1, Math.round(maxSide)) / longest);
  return {
    width: Math.max(1, Math.round(first.width * scale)),
    height: Math.max(1, Math.round(first.height * scale)),
  };
}

/**
 * The delay of each of `count` frames: the listed milliseconds in order, then `fallback`.
 * Extra numbers are ignored. Throws a `ToolError` naming an entry that is not a number in range.
 */
export function frameDelays(list: string, count: number, fallback: number): number[] {
  const parts = list
    .split(/[\s,;]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  return Array.from({ length: count }, (_, index) => {
    const part = parts[index];
    if (part === undefined) return clampDelay(fallback);
    if (!/^\d+(\.\d+)?$/.test(part)) throw new ToolError(s.notANumber(part));
    const value = Number(part);
    if (!(value >= MIN_DELAY_MS && value <= MAX_DELAY_MS)) {
      throw new ToolError(
        s.delayOutOfRange(part, formatNumber(MIN_DELAY_MS), formatNumber(MAX_DELAY_MS)),
      );
    }
    return Math.round(value);
  });
}

function clampDelay(value: number): number {
  return Math.min(MAX_DELAY_MS, Math.max(MIN_DELAY_MS, Math.round(value)));
}

/** Throws a `ToolError` when the frames would not fit in memory as raw pixels. */
export function checkMemory(frames: number, size: Size): void {
  if (frames * size.width * size.height > MAX_TOTAL_PIXELS) {
    throw new ToolError(s.tooMuch(frames, size.width, size.height));
  }
}

/** The encoder's options from the tool's. */
export function gifOptions(options: Options, size: Size): GifOptions {
  return {
    width: size.width,
    height: size.height,
    colors: Number(options.colors),
    dither: options.dither,
    palette: options.palette,
    plays: Math.max(0, Math.round(options.plays)),
  };
}
