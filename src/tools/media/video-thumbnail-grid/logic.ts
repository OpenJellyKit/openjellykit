import {
  centredTimes,
  checkCanvasSize,
  clampTime,
  formatTimecode,
  gridLayout,
  type GridLayout,
} from '@/engines/video-frames';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type VideoFacts = { duration: number; width: number; height: number };

export type SheetPlan = {
  layout: GridLayout;
  /** Seconds, one per cell. */
  times: number[];
  /** Under each cell, or empty when labels are off. */
  labels: string[];
  /** Title and detail lines for the header, or null. */
  header: { title: string; details: string } | null;
  fonts: { label: string; title: string; details: string };
  /** In pixels: font sizes, the room under each picture, and where the details line starts. */
  metrics: { label: number; title: number; details: number; labelHeight: number; detailsY: number };
  colors: { background: string; ink: string; soft: string };
  type: 'image/jpeg' | 'image/png';
  fileName: string;
};

const FONT_STACK = code`system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;

const THEMES = {
  light: { background: '#ffffff', ink: '#1b1b1b', soft: '#555555' },
  dark: { background: '#121212', ink: '#f2f2f2', soft: '#b5b5b5' },
} as const;

/** Whole seconds for a long video, tenths when the pictures are close together. */
function labelDecimals(duration: number, count: number): number {
  const step = duration / Math.max(1, count);
  return step >= 2 ? 0 : step >= 0.2 ? 1 : 2;
}

/**
 * Everything the contact sheet needs before drawing: times, cell positions, words, sizes and
 * colours. Throws a `ToolError` when the sheet is larger than `maxPixels` can draw.
 */
export function planSheet(
  options: Options,
  video: VideoFacts,
  file: { name: string; size: number },
  maxPixels: number,
): SheetPlan {
  const count = Math.min(100, Math.max(1, Math.round(options.count)));
  const cellWidth = Number(options.size);
  const labelFont = Math.max(11, Math.min(22, Math.round(cellWidth / 16)));
  const gap = Math.max(4, Math.round(cellWidth / 32));
  const padding = gap * 2;
  const base = {
    count,
    columns: Math.round(options.columns),
    cellWidth,
    aspect: video.width / video.height,
    gap,
    padding,
    labelHeight: options.labels ? Math.round(labelFont * 1.8) : 0,
  };
  const sheetWidth = gridLayout({ ...base, headerHeight: 0 }).width;
  const titleFont = Math.max(14, Math.min(32, Math.round(sheetWidth / 45)));
  const detailsFont = Math.max(12, Math.round(titleFont * 0.75));
  const headerHeight = options.header ? Math.round(titleFont * 1.4 + detailsFont * 1.6) : 0;
  const layout = gridLayout({ ...base, headerHeight });
  checkCanvasSize(layout, maxPixels);

  const times = centredTimes(0, video.duration, count).map((t) => clampTime(t, video.duration));
  const decimals = labelDecimals(video.duration, count);
  const length = formatTimecode(video.duration, video.duration < 60 ? 1 : 0);
  const type = options.format === 'png' ? 'image/png' : 'image/jpeg';
  return {
    layout,
    times,
    labels: options.labels ? times.map((t) => formatTimecode(t, decimals)) : [],
    header: options.header
      ? { title: file.name, details: s.details(length, video.width, video.height, file.size) }
      : null,
    fonts: {
      label: code`500 ${labelFont}px ${FONT_STACK}`,
      title: code`600 ${titleFont}px ${FONT_STACK}`,
      details: code`400 ${detailsFont}px ${FONT_STACK}`,
    },
    metrics: {
      label: labelFont,
      title: titleFont,
      details: detailsFont,
      labelHeight: base.labelHeight,
      detailsY: padding + Math.round(titleFont * 1.4),
    },
    colors: THEMES[options.theme],
    type,
    fileName: code`${baseName(file.name) || code`video`}-contact-sheet.${type === 'image/png' ? 'png' : 'jpg'}`,
  };
}
