/**
 * Image layout engine: where each picture goes when several are joined into one, cut into tiles
 * or arranged on pages. Pure arithmetic on sizes; drawing belongs to the caller. See README.md.
 */

import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type Size = { width: number; height: number };
export type Rect = { x: number; y: number; width: number; height: number };

export type CompositeLayout = 'horizontal' | 'vertical' | 'grid';
/** Scale every picture to the smallest or largest of them along the joining edge, or not at all. */
export type MatchSize = 'none' | 'smallest' | 'largest';
export type AlignX = 'left' | 'center' | 'right';
export type AlignY = 'top' | 'middle' | 'bottom';

export type CompositeOptions = {
  layout: CompositeLayout;
  /** Grid only: pictures per row. Clamped to the number of pictures. Default 2. */
  columns?: number;
  match?: MatchSize;
  /** Where a narrower picture sits in its column or cell. Default center. */
  alignX?: AlignX;
  /** Where a shorter picture sits in its row or cell. Default middle. */
  alignY?: AlignY;
  /** Pixels between neighbours. Default 0. */
  spacing?: number;
  /** Pixels around the whole result. Default 0. */
  padding?: number;
};

export type CompositePlan = Size & {
  /** One per input, in input order, in whole pixels. */
  placements: Rect[];
};

export const MAX_COLUMNS = 100;
export const MAX_TILES_PER_SIDE = 100;

function checkCount(value: number, what: string, min: number, max: number): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ToolError(s.badCount(what, min, max));
  }
}

function checkGap(...values: number[]): void {
  for (const value of values) {
    if (!Number.isInteger(value) || value < 0) throw new ToolError(s.badGap);
  }
}

function checkSizes(sizes: readonly Size[]): void {
  if (sizes.length === 0) throw new ToolError(s.noImages);
  for (const { width, height } of sizes) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
      throw new ToolError(s.badImageSize);
    }
  }
}

/** Never zero: a sliver of a very wide picture still keeps one pixel. */
function scaled(value: number, factor: number): number {
  return Math.max(1, Math.round(value * factor));
}

function offset(free: number, where: 'start' | 'middle' | 'end'): number {
  if (where === 'start') return 0;
  return where === 'end' ? free : Math.floor(free / 2);
}

const X_WHERE = { left: 'start', center: 'middle', right: 'end' } as const;
const Y_WHERE = { top: 'start', middle: 'middle', bottom: 'end' } as const;

function target(values: number[], match: MatchSize): number {
  return match === 'largest' ? Math.max(...values) : Math.min(...values);
}

/**
 * Largest rectangle with `source`'s proportions that fits in `box`, positioned in it. It may be
 * larger than `source` (enlarged) when the box is.
 */
export function fitRect(
  source: Size,
  box: Rect,
  alignX: AlignX = 'center',
  alignY: AlignY = 'middle',
): Rect {
  const factor = Math.min(box.width / source.width, box.height / source.height);
  const width = Math.min(box.width, scaled(source.width, factor));
  const height = Math.min(box.height, scaled(source.height, factor));
  return {
    x: box.x + offset(box.width - width, X_WHERE[alignX]),
    y: box.y + offset(box.height - height, Y_WHERE[alignY]),
    width,
    height,
  };
}

/** Where each picture goes when they are joined side by side, top to bottom, or in a grid. */
export function planComposite(sizes: readonly Size[], options: CompositeOptions): CompositePlan {
  checkSizes(sizes);
  const match = options.match ?? 'none';
  const alignX = options.alignX ?? 'center';
  const alignY = options.alignY ?? 'middle';
  const spacing = options.spacing ?? 0;
  const padding = options.padding ?? 0;
  checkGap(spacing, padding);

  if (options.layout === 'horizontal') {
    const height =
      match === 'none'
        ? 0
        : target(
            sizes.map((size) => size.height),
            match,
          );
    const items =
      match === 'none'
        ? sizes.map((size) => ({ ...size }))
        : sizes.map((size) => ({ width: scaled(size.width, height / size.height), height }));
    const rowHeight = Math.max(...items.map((item) => item.height));
    let x = padding;
    const placements = items.map((item) => {
      const rect = {
        x,
        y: padding + offset(rowHeight - item.height, Y_WHERE[alignY]),
        ...item,
      };
      x += item.width + spacing;
      return rect;
    });
    return { width: x - spacing + padding, height: rowHeight + 2 * padding, placements };
  }

  if (options.layout === 'vertical') {
    const width =
      match === 'none'
        ? 0
        : target(
            sizes.map((size) => size.width),
            match,
          );
    const items =
      match === 'none'
        ? sizes.map((size) => ({ ...size }))
        : sizes.map((size) => ({ width, height: scaled(size.height, width / size.width) }));
    const columnWidth = Math.max(...items.map((item) => item.width));
    let y = padding;
    const placements = items.map((item) => {
      const rect = {
        x: padding + offset(columnWidth - item.width, X_WHERE[alignX]),
        y,
        ...item,
      };
      y += item.height + spacing;
      return rect;
    });
    return { width: columnWidth + 2 * padding, height: y - spacing + padding, placements };
  }

  const requested = options.columns ?? 2;
  checkCount(requested, s.columns, 1, MAX_COLUMNS);
  const columns = Math.min(requested, sizes.length);
  const rows = Math.ceil(sizes.length / columns);
  const widths = sizes.map((size) => size.width);
  const heights = sizes.map((size) => size.height);
  const cell =
    match === 'none'
      ? { width: Math.max(...widths), height: Math.max(...heights) }
      : { width: target(widths, match), height: target(heights, match) };
  const placements = sizes.map((size, index) => {
    const box = {
      x: padding + (index % columns) * (cell.width + spacing),
      y: padding + Math.floor(index / columns) * (cell.height + spacing),
      ...cell,
    };
    if (match !== 'none') return fitRect(size, box, alignX, alignY);
    return {
      x: box.x + offset(cell.width - size.width, X_WHERE[alignX]),
      y: box.y + offset(cell.height - size.height, Y_WHERE[alignY]),
      width: size.width,
      height: size.height,
    };
  });
  return {
    width: columns * cell.width + (columns - 1) * spacing + 2 * padding,
    height: rows * cell.height + (rows - 1) * spacing + 2 * padding,
    placements,
  };
}

/**
 * Cuts a picture into `rows` × `columns` tiles, row by row from the top left. Edges fall on whole
 * pixels as evenly as possible, so tiles differ by at most one pixel and together cover every
 * pixel exactly once.
 */
export function planTiles(size: Size, rows: number, columns: number): Rect[] {
  checkSizes([size]);
  checkCount(rows, s.rows, 1, MAX_TILES_PER_SIDE);
  checkCount(columns, s.columns, 1, MAX_TILES_PER_SIDE);
  if (columns > size.width || rows > size.height) {
    throw new ToolError(s.tooSmallToSplit(size.width, size.height, columns, rows));
  }
  const xs = Array.from({ length: columns + 1 }, (_, i) => Math.round((i * size.width) / columns));
  const ys = Array.from({ length: rows + 1 }, (_, i) => Math.round((i * size.height) / rows));
  const tiles: Rect[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const x = xs[column]!;
      const y = ys[row]!;
      tiles.push({ x, y, width: xs[column + 1]! - x, height: ys[row + 1]! - y });
    }
  }
  return tiles;
}

export type SheetOptions = {
  page: Size;
  columns: number;
  /** Pixels between the page edge and the grid. */
  margin: number;
  /** Pixels between cells. */
  gap: number;
  /** Pixels under each thumbnail for its caption; 0 for none. */
  captionHeight: number;
};

export type SheetCell = {
  /** Zero-based page number. */
  page: number;
  /** The square the thumbnail is fitted into. */
  thumb: Rect;
  /** The strip under it for the caption, or null when captions are off. */
  caption: Rect | null;
};

export type SheetPlan = {
  pages: number;
  columns: number;
  rows: number;
  perPage: number;
  cells: SheetCell[];
};

/** Lays `count` thumbnails out on pages: square cells, left to right, top to bottom. */
export function planSheet(count: number, options: SheetOptions): SheetPlan {
  checkSizes([options.page]);
  checkCount(options.columns, s.columns, 1, MAX_COLUMNS);
  checkGap(options.margin, options.gap, options.captionHeight);
  if (!Number.isInteger(count) || count < 1) throw new ToolError(s.noImages);
  const { page, columns, margin, gap, captionHeight } = options;
  // A cell is never taller than the page, so few columns on a wide page still fit one row.
  const side = Math.min(
    Math.floor((page.width - 2 * margin - (columns - 1) * gap) / columns),
    page.height - 2 * margin - captionHeight,
  );
  const cellHeight = side + captionHeight;
  const rows = Math.floor((page.height - 2 * margin + gap) / (cellHeight + gap));
  if (side < 1 || rows < 1) throw new ToolError(s.pageTooSmall);
  const perPage = rows * columns;
  const gridWidth = columns * side + (columns - 1) * gap;
  const left = Math.floor((page.width - gridWidth) / 2);
  const cells = Array.from({ length: count }, (_, index): SheetCell => {
    const slot = index % perPage;
    const x = left + (slot % columns) * (side + gap);
    const y = margin + Math.floor(slot / columns) * (cellHeight + gap);
    return {
      page: Math.floor(index / perPage),
      thumb: { x, y, width: side, height: side },
      caption: captionHeight > 0 ? { x, y: y + side, width: side, height: captionHeight } : null,
    };
  });
  return { pages: Math.ceil(count / perPage), columns, rows, perPage, cells };
}
