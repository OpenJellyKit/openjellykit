import { DEFICIENCIES, simulatePixels, type Deficiency } from '@/engines/color-vision';
import type { Options } from './options';
import { s } from './strings';

export type View = 'original' | Deficiency;

/** Space between views, and the height of the label band above each one, in pixels. */
export const GAP = 12;
export const LABEL_HEIGHT = 40;

export type Cell = { view: View; x: number; y: number; labelY: number };

export type Layout = {
  width: number;
  height: number;
  /** Size every view is drawn at: the picture's shape, scaled down to fit. */
  pane: { width: number; height: number };
  cells: Cell[];
};

export function viewsFor(options: Pick<Options, 'original'>): View[] {
  return options.original ? ['original', ...DEFICIENCIES] : [...DEFICIENCIES];
}

/** The picture scaled so its longer side is at most `max`, never enlarged. */
export function paneSize(
  source: { width: number; height: number },
  max: number,
): { width: number; height: number } {
  const longest = Math.max(1, source.width, source.height);
  const scale = Math.min(1, max / longest);
  return {
    width: Math.max(1, Math.round(source.width * scale)),
    height: Math.max(1, Math.round(source.height * scale)),
  };
}

/**
 * Where each view goes. Four views make a 2 × 2 grid; five (with the original) make rows of two
 * for wide pictures and of three for tall ones, so the sheet stays close to square.
 */
export function layout(
  source: { width: number; height: number },
  options: Pick<Options, 'original' | 'labels' | 'size'>,
): Layout {
  const views = viewsFor(options);
  const pane = paneSize(source, Number(options.size));
  const wide = pane.width >= pane.height;
  const columns = views.length === 4 ? 2 : wide ? 2 : 3;
  const rows = Math.ceil(views.length / columns);
  const band = options.labels ? LABEL_HEIGHT : 0;
  const cellHeight = band + pane.height;
  const cells = views.map((view, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const top = row * (cellHeight + GAP);
    return { view, x: column * (pane.width + GAP), y: top + band, labelY: top };
  });
  return {
    width: columns * pane.width + (columns - 1) * GAP,
    height: rows * cellHeight + (rows - 1) * GAP,
    pane,
    cells,
  };
}

export function viewLabel(view: View, severity: number): string {
  if (view === 'original') return s.original;
  if (severity >= 100) return s[view];
  const mild = {
    protan: s.protanMild,
    deutan: s.deutanMild,
    tritan: s.tritanMild,
    achroma: s.achromaMild,
  }[view];
  return mild(severity);
}

export function describe(options: Pick<Options, 'original' | 'severity'>): string {
  return s.alt(
    viewsFor(options)
      .map((view) => viewLabel(view, options.severity))
      .join(', '),
  );
}

/**
 * Each simulated view of the same pixels. The input is left untouched; every view gets a copy,
 * returned in the order asked.
 */
export function simulateViews(
  rgba: Uint8ClampedArray,
  kinds: readonly Deficiency[],
  severityPercent: number,
): Uint8ClampedArray[] {
  const severity = Math.min(100, Math.max(0, severityPercent)) / 100;
  return kinds.map((kind) => {
    const copy = rgba.slice();
    simulatePixels(copy, kind, severity);
    return copy;
  });
}
