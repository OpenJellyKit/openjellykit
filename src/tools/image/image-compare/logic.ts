import type { DiffStats } from '@/engines/image-diff';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import { s } from './strings';

type Size = { width: number; height: number };

/**
 * The difference map holds both pictures and the map in memory at four bytes a pixel: 25
 * megapixels is 300 MB, about what a phone browser can spare.
 */
export const DIFF_MAX_PIXELS = 25_000_000;

/** Tolerance as a percentage of full brightness, in the 0 to 255 levels the engine counts. */
export function toleranceLevels(percent: number): number {
  return Math.min(255, Math.max(0, Math.round((percent / 100) * 255)));
}

export function checkDiffSize(size: Size): void {
  if (size.width * size.height > DIFF_MAX_PIXELS) {
    throw new ToolError(s.tooLargeToDiff(formatNumber(DIFF_MAX_PIXELS / 1e6, 0)));
  }
}

/** "12.5%", "under 0.01%" for a change too small to round to a hundredth, "0%" for none. */
export function shareText(part: number, total: number): string {
  if (part === 0 || total === 0) return s.percentValue('0');
  const percent = (part / total) * 100;
  if (percent < 0.01) return s.underHundredth;
  return s.percentValue(formatNumber(percent, 2));
}

/** Notes on how the second picture was fitted to the first, or none when sizes match. */
export function sizeNotes(first: Size, second: Size): string[] {
  if (first.width === second.width && first.height === second.height) return [];
  const notes = [s.stretched(second.width, second.height, first.width, first.height)];
  const ratio = first.width / first.height / (second.width / second.height);
  if (Math.abs(ratio - 1) > 0.01) notes.push(s.shapeDiffers);
  return notes;
}

export function diffReadout(stats: DiffStats, tolerance: number, notes: string[]): Readout {
  const summary =
    stats.changed === 0
      ? { tone: 'ok' as const, text: tolerance > 0 ? s.withinTolerance : s.identical }
      : {
          tone: 'warn' as const,
          text: s.differ(stats.changed, stats.total, shareText(stats.changed, stats.total)),
        };
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.changedPixels, value: formatNumber(stats.changed, 0) },
        { label: s.share, value: shareText(stats.changed, stats.total) },
        {
          label: s.largest,
          value: shareText(stats.maxDelta, 255),
          hint: s.largestHint,
        },
        { label: s.mean, value: shareText(stats.meanDelta, 255) },
      ],
    },
    {
      kind: 'rows',
      rows: [
        {
          label: s.area,
          value: stats.bounds
            ? s.areaValue(stats.bounds.width, stats.bounds.height, stats.bounds.x, stats.bounds.y)
            : s.noArea,
        },
      ],
    },
    ...notes.map((text): ReadoutSection => ({ kind: 'note', tone: 'info', text })),
  ];
  return { summary, sections };
}

/**
 * CSS clip paths for the slider view: the first image left of the divider, the second right of
 * it. Both are clipped, so transparent parts of either show the backdrop, never the other image.
 */
export function sliderClips(position: number): { first: string; second: string } {
  return {
    first: code`inset(0 ${100 - position}% 0 0)`,
    second: code`inset(0 0 0 ${position}%)`,
  };
}

/** "photo-vs-edit-difference.png". */
export function mapName(first: string, second: string): string {
  const stem = (name: string) => name.replace(/\.[^.]*$/, '').trim() || code`image`;
  return code`${stem(first)}-vs-${stem(second)}-difference.png`;
}
