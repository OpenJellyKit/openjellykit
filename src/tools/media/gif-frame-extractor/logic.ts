import { shownDelayMs, shownDurationMs, type GifFile } from '@/engines/gif-decode';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Frames are composed whole; past this many pixels in all, the work takes too long. */
export const MAX_WORK_PIXELS = 400_000_000;
/** The most frames read from one file. */
export const MAX_FRAMES = 5000;

/** The frames to save, 0-based and inclusive. Throws a `ToolError` for a range that is empty. */
export function pickRange(options: Options, frameCount: number): { from: number; to: number } {
  if (options.range === 'all') return { from: 0, to: frameCount - 1 };
  const from = Math.max(1, Math.round(options.from));
  const to = Math.max(1, Math.round(options.to));
  if (to < from) throw new ToolError(s.badRange(from, to));
  if (from > frameCount) throw new ToolError(s.pastEnd(from, frameCount));
  return { from: from - 1, to: Math.min(to, frameCount) - 1 };
}

/**
 * Throws a `ToolError` when composing up to frame `to` would take too long. Whole pictures need
 * every frame before the range too; raw frames only their own pixels.
 */
export function checkWork(gif: GifFile, range: { from: number; to: number }, raw: boolean): void {
  const frames = raw ? range.to - range.from + 1 : range.to + 1;
  const pixels = raw
    ? gif.frames
        .slice(range.from, range.to + 1)
        .reduce((sum, frame) => sum + frame.width * frame.height, 0)
    : frames * gif.width * gif.height;
  if (pixels > MAX_WORK_PIXELS) throw new ToolError(s.tooMuchWork(frames, gif.width, gif.height));
}

/** A one-line summary of a GIF: frames, one play's length as browsers show it, and plays. */
export function summarize(gif: GifFile): string {
  if (gif.capped) return s.summaryCapped(gif.frames.length);
  if (gif.truncated) return s.summaryDamaged(gif.frames.length);
  return s.summary(gif.frames.length, shownDurationMs(gif) / 1000, gif.plays);
}

function pad(index: number, total: number): string {
  return String(index + 1).padStart(Math.max(3, String(total).length), '0');
}

/** `cat/frame-007-120ms.png`: a folder per GIF, sortable numbers, the frame's delay as stored. */
export function frameName(fileName: string, index: number, total: number, delayMs: number): string {
  return code`${folderName(fileName)}/frame-${pad(index, total)}-${delayMs}ms.png`;
}

/** The timing list, beside the frames. */
export function csvName(fileName: string): string {
  return code`${folderName(fileName)}/frames.csv`;
}

/** The folder a GIF's frames go in: its name without the extension. */
export function folderName(fileName: string): string {
  return baseName(fileName).replace(/[\\/]/g, '_') || code`gif`;
}

/**
 * A CSV of the frames saved: number, delay as stored and as browsers show it, placement and
 * disposal. Written as data, not prose, so it opens in any spreadsheet.
 */
export function timingCsv(gif: GifFile, range: { from: number; to: number }): string {
  const lines = [code`frame,delay_ms,shown_ms,left,top,width,height,disposal,transparent`];
  let shownTotal = 0;
  for (let i = range.from; i <= range.to; i += 1) {
    const frame = gif.frames[i];
    if (!frame) break;
    shownTotal += shownDelayMs(frame.delayMs);
    lines.push(
      [
        i + 1,
        frame.delayMs,
        shownDelayMs(frame.delayMs),
        frame.left,
        frame.top,
        frame.width,
        frame.height,
        frame.disposal,
        frame.transparentIndex === null ? code`no` : code`yes`,
      ].join(','),
    );
  }
  lines.push(code`total,,${shownTotal},,,,,,`);
  return `${lines.join('\n')}\n`;
}
