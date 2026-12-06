import { channelStats, SRGB_TO_LINEAR, type Histogram } from '@/engines/image-tone';
import { baseName } from '@/lib/files';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** A share of pixels at 0 or 255 at or above this is reported as clipping. */
export const CLIP_SHARE = 0.005;

/** Height of the histogram drawing; its width is the 256 values. */
export const PLOT_HEIGHT = 100;

/** 18 % reflectance, the photographic middle grey, in linear light. */
const MIDDLE_GREY = 0.18;

export type ChannelKey = 'luma' | 'red' | 'green' | 'blue';

export const CHANNELS: readonly ChannelKey[] = ['luma', 'red', 'green', 'blue'];

export function channelName(key: ChannelKey): string {
  return { luma: s.luminance, red: s.red, green: s.green, blue: s.blue }[key];
}

/**
 * An SVG path (viewBox 0 0 256 PLOT_HEIGHT) of the bins as a filled step outline, tallest bin at
 * the top. `log` scales heights by log(1 + count), so a few pixels still show next to a big peak.
 */
export function histogramPath(bins: ArrayLike<number>, scale: Options['scale']): string {
  const height = (n: number) => (scale === 'log' ? Math.log1p(n) : n);
  let max = 0;
  for (let v = 0; v < 256; v++) max = Math.max(max, height(bins[v] ?? 0));
  const parts = [code`M0 ${PLOT_HEIGHT}`];
  for (let v = 0; v < 256; v++) {
    const y = max > 0 ? PLOT_HEIGHT - (height(bins[v] ?? 0) / max) * PLOT_HEIGHT : PLOT_HEIGHT;
    const rounded = Math.round(y * 100) / 100;
    parts.push(code`L${v} ${rounded}L${v + 1} ${rounded}`);
  }
  parts.push(code`L256 ${PLOT_HEIGHT}Z`);
  return parts.join('');
}

/** Every bin's count, one row per value: for a spreadsheet. */
export function histogramCsv(h: Histogram): string {
  const rows = [code`value,luminance,red,green,blue`];
  for (let v = 0; v < 256; v++) {
    rows.push(code`${v},${h.luma[v] ?? 0},${h.red[v] ?? 0},${h.green[v] ?? 0},${h.blue[v] ?? 0}`);
  }
  return rows.join('\n') + '\n';
}

/** "Beach.JPG" -> "Beach-histogram.csv". */
export function csvName(fileName: string): string {
  const stem = baseName(fileName.trim()) || code`image`;
  return code`${stem}-histogram.csv`;
}

/** Stops between the median's linear light and middle grey; null when the median is black. */
export function stopsFromMiddleGrey(median: number): number | null {
  const linear = SRGB_TO_LINEAR[Math.min(255, Math.max(0, Math.round(median)))] ?? 0;
  if (linear <= 0) return null;
  const stops = Math.round(Math.log2(linear / MIDDLE_GREY) * 10) / 10;
  return Object.is(stops, -0) ? 0 : stops;
}

/** Shares of pixels in shadows (0–63), midtones (64–191) and highlights (192–255). */
export function zones(bins: ArrayLike<number>): [number, number, number] {
  const sums = [0, 0, 0];
  let total = 0;
  for (let v = 0; v < 256; v++) {
    const n = bins[v] ?? 0;
    const zone = v < 64 ? 0 : v < 192 ? 1 : 2;
    sums[zone] = (sums[zone] ?? 0) + n;
    total += n;
  }
  if (total === 0) return [0, 0, 0];
  return [(sums[0] ?? 0) / total, (sums[1] ?? 0) / total, (sums[2] ?? 0) / total];
}

/** The clipping warnings, one per channel and end where the share reaches `CLIP_SHARE`. */
export function clippingWarnings(h: Histogram): string[] {
  const warnings: string[] = [];
  for (const key of CHANNELS) {
    const stats = channelStats(h[key]);
    if (stats.atWhite >= CLIP_SHARE)
      warnings.push(s.clippedHighlights(channelName(key), stats.atWhite));
    if (stats.atBlack >= CLIP_SHARE)
      warnings.push(s.clippedShadows(channelName(key), stats.atBlack));
  }
  return warnings;
}

export type ImageInfo = { width: number; height: number; animated: boolean };

/** The figures under the histograms. Throws a `ToolError` when nothing is visible. */
export function buildReadout(h: Histogram, info: ImageInfo): Readout {
  const luma = channelStats(h.luma);
  const warnings = clippingWarnings(h);
  const stops = stopsFromMiddleGrey(luma.median);
  const [shadows, midtones, highlights] = zones(h.luma);
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      title: s.exposureTitle,
      stats: [
        {
          label: s.meanBrightness,
          value: formatNumber(luma.mean, 1),
          hint: s.outOf255,
        },
        {
          label: s.medianBrightness,
          value: String(luma.median),
          hint: stops === null ? undefined : s.stopsFromMiddle(stops),
        },
        { label: s.contrast, value: formatNumber(luma.standardDeviation, 1) },
        { label: s.tonalRange, value: s.rangeValue(luma.min, luma.max) },
      ],
    },
  ];
  if (warnings.length === 0) sections.push({ kind: 'note', tone: 'ok', text: s.noClipping });
  for (const text of warnings) sections.push({ kind: 'note', tone: 'warn', text });
  if (shadows > 0.6) sections.push({ kind: 'note', tone: 'info', text: s.mostlyDark });
  if (highlights > 0.6) sections.push({ kind: 'note', tone: 'info', text: s.mostlyBright });
  if (luma.max - luma.min < 128) {
    sections.push({ kind: 'note', tone: 'info', text: s.narrowRange(luma.min, luma.max) });
  }
  sections.push({
    kind: 'table',
    title: s.zonesTitle,
    columns: [s.zone, s.share],
    rows: [
      [s.shadows, s.percent(shadows)],
      [s.midtones, s.percent(midtones)],
      [s.highlights, s.percent(highlights)],
    ],
    numeric: [1],
  });
  sections.push({
    kind: 'table',
    title: s.channelsTitle,
    columns: [s.channel, s.mean, s.median, s.min, s.max, s.atBlack, s.atWhite],
    rows: CHANNELS.map((key) => {
      const stats = channelStats(h[key]);
      return [
        channelName(key),
        formatNumber(stats.mean, 1),
        String(stats.median),
        String(stats.min),
        String(stats.max),
        s.percent(stats.atBlack),
        s.percent(stats.atWhite),
      ];
    }),
    numeric: [1, 2, 3, 4, 5, 6],
  });
  const total = info.width * info.height;
  if (total > h.count) {
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.transparentNote((total - h.count) / total),
    });
  }
  if (info.animated) sections.push({ kind: 'note', tone: 'info', text: s.animatedNote });
  return {
    summary: {
      tone: warnings.length > 0 ? 'warn' : 'ok',
      text:
        warnings.length > 0
          ? s.measuredWithClipping(h.count, info.width, info.height, warnings.length)
          : s.measured(h.count, info.width, info.height),
    },
    sections,
  };
}
