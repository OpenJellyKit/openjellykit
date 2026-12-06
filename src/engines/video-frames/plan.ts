/**
 * The arithmetic of picking frames: which times, how large, how they lie on a sheet. No DOM, so
 * every rule here is unit-tested.
 */

import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { s } from './strings';

/**
 * How far before the stated end the last frame is taken. Seeking to exactly `duration` often
 * shows nothing at all (the end is after the last frame), so stop a frame short at 30 fps.
 */
export const END_MARGIN = 1 / 30;

/** The latest time that reliably shows a frame. */
export function lastFrameTime(duration: number, margin = END_MARGIN): number {
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  return Math.max(0, duration - Math.min(margin, duration / 2));
}

/** `time` within the video: not before 0, not past the last frame; NaN becomes 0. */
export function clampTime(time: number, duration: number): number {
  if (!Number.isFinite(time) || time <= 0) return 0;
  return Math.min(time, lastFrameTime(duration));
}

/** Microsecond precision, so 0.1 + 0.2 lands on 0.3 and times compare equal. */
function tidy(time: number): number {
  return Math.round(time * 1e6) / 1e6;
}

/**
 * `count` times from `start` to `end`, both included, evenly apart. One time is `start`.
 */
export function spreadTimes(start: number, end: number, count: number): number[] {
  const n = Math.max(0, Math.floor(count));
  if (n === 0) return [];
  if (n === 1 || end <= start) return Array.from({ length: n }, () => tidy(start));
  return Array.from({ length: n }, (_, i) => tidy(start + ((end - start) * i) / (n - 1)));
}

/**
 * `count` times at the middle of `count` equal parts of `start` to `end`: a contact sheet's
 * choice, which skips the black first frame and the fade at the end.
 */
export function centredTimes(start: number, end: number, count: number): number[] {
  const n = Math.max(0, Math.floor(count));
  const span = Math.max(0, end - start);
  return Array.from({ length: n }, (_, i) => tidy(start + (span * (i + 0.5)) / n));
}

/**
 * A time every `every` seconds from `start` to `end` (included when it falls on one). Throws a
 * `ToolError` when that would be more than `max` frames, before making the list.
 */
export function intervalTimes(start: number, end: number, every: number, max: number): number[] {
  if (!(every > 0) || !Number.isFinite(every)) return [tidy(start)];
  if (end < start) throw new ToolError(s.emptyRange);
  const count = Math.floor(tidy((end - start) / every)) + 1;
  if (count > max)
    throw new ToolError(s.tooManyFrames(count, max), { detail: s.tooManyFramesDetail });
  return Array.from({ length: count }, (_, i) => tidy(start + i * every));
}

/** Throws the plain "too many frames" `ToolError` when `count` is over `max`. */
export function checkFrameCount(count: number, max: number): void {
  if (count > max)
    throw new ToolError(s.tooManyFrames(count, max), { detail: s.tooManyFramesDetail });
}

/** The part of the video to use, from options in seconds; an end of 0 or less means the end. */
export function clipRange(
  duration: number,
  start: number,
  end: number,
): { start: number; end: number } {
  const last = lastFrameTime(duration);
  const from = clampTime(start, duration);
  const to = end > 0 ? Math.min(end, last) : last;
  if ((end > 0 && end <= start) || to < from) throw new ToolError(s.emptyRange);
  return { start: from, end: to };
}

export type Size = { width: number; height: number };

/** `size` scaled so its width is at most `maxWidth` (never enlarged), each side at least 1. */
export function fitWidth(size: Size, maxWidth: number): Size {
  const scale = Math.min(1, Math.max(1, Math.round(maxWidth)) / Math.max(1, size.width));
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  };
}

/** `size` scaled by `factor` (0 to 1], each side at least 1 pixel. */
export function scaleSize(size: Size, factor: number): Size {
  const f = Math.min(1, Math.max(0, factor)) || 1;
  return {
    width: Math.max(1, Math.round(size.width * f)),
    height: Math.max(1, Math.round(size.height * f)),
  };
}

/** Browsers refuse canvases larger than this on a side, whatever their area. */
export const MAX_CANVAS_SIDE = 16_384;

/** Throws a `ToolError` for a canvas past `maxPixels` or `MAX_CANVAS_SIDE` on a side. */
export function checkCanvasSize(size: Size, maxPixels: number): void {
  const { width, height } = size;
  if (width > MAX_CANVAS_SIDE || height > MAX_CANVAS_SIDE || width * height > maxPixels) {
    throw new ToolError(s.canvasTooLarge(width, height), {
      detail: s.canvasLimit(formatNumber(maxPixels / 1e6, 1)),
    });
  }
}

/** Throws a `ToolError` when `count` frames of `size` held at once exceed `maxPixels` in all. */
export function checkFrameMemory(count: number, size: Size, maxPixels: number): void {
  if (count * size.width * size.height > maxPixels) {
    throw new ToolError(s.tooMuchMemory(count, size.width, size.height), {
      detail: s.tooMuchMemoryDetail,
    });
  }
}

export type GridOptions = {
  count: number;
  columns: number;
  /** Width of each picture. */
  cellWidth: number;
  /** Width over height of the video. */
  aspect: number;
  /** Space between pictures. */
  gap: number;
  /** Space around the whole sheet. */
  padding: number;
  /** Room under each picture for its label; 0 for none. */
  labelHeight: number;
  /** Room above the pictures for a header; 0 for none. */
  headerHeight: number;
};

export type GridCell = { x: number; y: number; width: number; height: number; labelY: number };

export type GridLayout = Size & {
  columns: number;
  rows: number;
  cells: GridCell[];
  /** Where the header goes, or null. */
  header: { x: number; y: number; width: number; height: number } | null;
};

/** Positions of every picture and label on a contact sheet. Columns are 1 to `count`. */
export function gridLayout(options: GridOptions): GridLayout {
  const count = Math.max(1, Math.floor(options.count));
  const columns = Math.min(count, Math.max(1, Math.floor(options.columns)));
  const rows = Math.ceil(count / columns);
  const cellWidth = Math.max(1, Math.round(options.cellWidth));
  const aspect = options.aspect > 0 && Number.isFinite(options.aspect) ? options.aspect : 16 / 9;
  const cellHeight = Math.max(1, Math.round(cellWidth / aspect));
  const gap = Math.max(0, Math.round(options.gap));
  const padding = Math.max(0, Math.round(options.padding));
  const labelHeight = Math.max(0, Math.round(options.labelHeight));
  const headerHeight = Math.max(0, Math.round(options.headerHeight));
  const width = padding * 2 + columns * cellWidth + (columns - 1) * gap;
  const top = padding + (headerHeight > 0 ? headerHeight + gap : 0);
  const rowHeight = cellHeight + labelHeight;
  const height = top + rows * rowHeight + (rows - 1) * gap + padding;
  const cells = Array.from({ length: count }, (_, i) => {
    const x = padding + (i % columns) * (cellWidth + gap);
    const y = top + Math.floor(i / columns) * (rowHeight + gap);
    return { x, y, width: cellWidth, height: cellHeight, labelY: y + cellHeight };
  });
  return {
    width,
    height,
    columns,
    rows,
    cells,
    header:
      headerHeight > 0
        ? { x: padding, y: padding, width: width - padding * 2, height: headerHeight }
        : null,
  };
}

/**
 * A time as people read it: `m:ss`, or `h:mm:ss` from an hour, with `decimals` digits of the
 * second (0 to 3). Negative and NaN become 0.
 */
export function formatTimecode(seconds: number, decimals = 0): string {
  const places = Math.min(3, Math.max(0, Math.floor(decimals)));
  const unit = 10 ** places;
  const total = Math.round((Number.isFinite(seconds) && seconds > 0 ? seconds : 0) * unit);
  const whole = Math.floor(total / unit);
  const fraction = total % unit;
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const sec = whole % 60;
  const ss = String(sec).padStart(2, '0');
  const tail = places > 0 ? `.${String(fraction).padStart(places, '0')}` : '';
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}${tail}` : `${m}:${ss}${tail}`;
}

/** A time for a file name, sortable and free of colons: `00h01m02.250s`. */
export function timecodeForName(seconds: number): string {
  const total = Math.round((Number.isFinite(seconds) && seconds > 0 ? seconds : 0) * 1000);
  const ms = total % 1000;
  const whole = Math.floor(total / 1000);
  const pad = (n: number, width = 2) => String(n).padStart(width, '0');
  return `${pad(Math.floor(whole / 3600))}h${pad(Math.floor((whole % 3600) / 60))}m${pad(whole % 60)}.${pad(ms, 3)}s`;
}

/**
 * The longest start of `text` that fits `maxWidth` by `measure`, with an ellipsis when cut.
 * Cuts between whole characters (code points), never inside one.
 */
export function fitText(text: string, maxWidth: number, measure: (text: string) => number): string {
  if (measure(text) <= maxWidth) return text;
  const chars = [...text];
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (measure(`${chars.slice(0, mid).join('')}…`) <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return low === 0 ? '…' : `${chars.slice(0, low).join('')}…`;
}
