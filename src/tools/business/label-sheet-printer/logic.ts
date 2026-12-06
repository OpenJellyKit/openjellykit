import { findColumn, readGrid } from '@/engines/csv-grid';
import { ToolError } from '@/lib/errors';
import { MAX_COPIES, MAX_SKIP, type Options } from './options';
import { s } from './strings';

export const MAX_LABELS = 10_000;
export const MIN_FONT = 5;
const INCH = 72;
const MM = 72 / 25.4;
const LINE = 1.18;
const ELLIPSIS = '…';

export type Paper = 'a4' | 'letter';
export const PAPER: Readonly<Record<Paper, { width: number; height: number }>> = {
  a4: { width: 210 * MM, height: 297 * MM },
  letter: { width: 8.5 * INCH, height: 11 * INCH },
};

/** A sheet of identical labels in a grid, all lengths in points. */
export type SheetSpec = {
  paper: Paper;
  columns: number;
  rows: number;
  width: number;
  height: number;
  gapX: number;
  gapY: number;
};

const inches = (
  paper: Paper,
  columns: number,
  rows: number,
  w: number,
  h: number,
  gapX: number,
) => ({
  paper,
  columns,
  rows,
  width: w * INCH,
  height: h * INCH,
  gapX: gapX * INCH,
  gapY: 0,
});
const mm = (columns: number, rows: number, w: number, h: number, gapX: number) => ({
  paper: 'a4' as const,
  columns,
  rows,
  width: w * MM,
  height: h * MM,
  gapX: gapX * MM,
  gapY: 0,
});

/**
 * Common sheet layouts, by label size and count. Every one of them is centred on its page, which
 * is how these sheets are made, so the margins follow from the sizes.
 */
export const SHEETS: Readonly<Record<Exclude<Options['sheet'], 'custom'>, SheetSpec>> = {
  'letter-3x10': inches('letter', 3, 10, 2.625, 1, 0.125),
  'letter-2x10': inches('letter', 2, 10, 4, 1, 0.1875),
  'letter-2x7': inches('letter', 2, 7, 4, 4 / 3, 0.1875),
  'letter-2x5': inches('letter', 2, 5, 4, 2, 0.1875),
  'letter-2x3': inches('letter', 2, 3, 4, 10 / 3, 0.1875),
  'letter-4x20': inches('letter', 4, 20, 1.75, 0.5, 0.3125),
  'a4-3x7': mm(3, 7, 63.5, 38.1, 2.54),
  'a4-3x8': mm(3, 8, 63.5, 33.9, 2.54),
  'a4-2x7': mm(2, 7, 99.1, 38.1, 2.54),
  'a4-2x4': mm(2, 4, 99.1, 67.7, 2.54),
  'a4-4x10': mm(4, 10, 48.5, 25.4, 0),
};

export type Geometry = SheetSpec & {
  pageWidth: number;
  pageHeight: number;
  /** Top-left corner of the first label, offsets included. */
  left: number;
  top: number;
  perSheet: number;
};

export function sheetGeometry(options: Options): Geometry {
  let spec: SheetSpec;
  if (options.sheet === 'custom') {
    const { columns, rows, labelWidth, labelHeight, gapX, gapY } = options;
    if (
      !(Number.isInteger(columns) && Number.isInteger(rows) && columns >= 1 && rows >= 1) ||
      !(labelWidth > 0 && labelHeight > 0 && gapX >= 0 && gapY >= 0) ||
      columns > 10 ||
      rows > 40
    ) {
      throw new ToolError(s.badSize);
    }
    spec = {
      paper: options.paper,
      columns,
      rows,
      width: labelWidth * MM,
      height: labelHeight * MM,
      gapX: gapX * MM,
      gapY: gapY * MM,
    };
  } else spec = SHEETS[options.sheet];
  if (!(Math.abs(options.offsetX) <= 20 && Math.abs(options.offsetY) <= 20)) {
    throw new ToolError(s.badOffset);
  }
  const page = PAPER[spec.paper];
  const gridWidth = spec.columns * spec.width + (spec.columns - 1) * spec.gapX;
  const gridHeight = spec.rows * spec.height + (spec.rows - 1) * spec.gapY;
  // A tenth of a millimetre of slack for sizes typed to one decimal.
  if (gridWidth > page.width + 0.3 || gridHeight > page.height + 0.3) {
    throw new ToolError(s.doesNotFit(spec.paper === 'a4' ? s.a4 : s.letter));
  }
  return {
    ...spec,
    pageWidth: page.width,
    pageHeight: page.height,
    left: (page.width - gridWidth) / 2 + options.offsetX * MM,
    top: (page.height - gridHeight) / 2 + options.offsetY * MM,
    perSheet: spec.columns * spec.rows,
  };
}

// ---------------------------------------------------------------------------
// Text to labels

const PLACEHOLDER = /\{([^{}]*)\}/g;

function splitBlocks(text: string): string[][] {
  const labels: string[][] = [];
  let current: string[] = [];
  for (const raw of text.replace(/^﻿/, '').split(/\r\n|\r|\n/)) {
    const line = raw.trim();
    if (line === '') {
      if (current.length > 0) labels.push(current);
      current = [];
    } else current.push(line);
  }
  if (current.length > 0) labels.push(current);
  return labels;
}

function fillLayout(
  layout: string,
  headers: readonly string[],
): (row: readonly string[]) => string[] {
  const lines = layout.split(/\r\n|\r|\n/);
  const columns = new Map<string, number>();
  for (const line of lines) {
    for (const match of line.matchAll(PLACEHOLDER)) {
      const name = match[1] ?? '';
      if (name.trim() === '') throw new ToolError(s.emptyPlaceholder);
      if (!columns.has(name)) columns.set(name, findColumn(name, headers));
    }
  }
  return (row) =>
    lines
      .map((line) =>
        line
          .replace(PLACEHOLDER, (_, name: string) => (row[columns.get(name) ?? -1] ?? '').trim())
          .replace(/\s+/g, ' ')
          .trim()
          // A line left with only the punctuation between empty columns says nothing.
          .replace(/^[,;\s]+|[,;\s]+$/g, ''),
      )
      .filter((line) => line !== '');
}

/** The lines of each label, in order, before copies and skipped labels. */
export async function readLabels(text: string, options: Options): Promise<string[][]> {
  if (text.trim() === '') throw new ToolError(s.noLabels);
  let labels: string[][];
  if (options.source === 'blocks') labels = splitBlocks(text);
  else {
    const grid = await readGrid(text, { delimiter: 'auto', header: options.header });
    const fill =
      options.layout.trim() === ''
        ? (row: readonly string[]) => row.map((cell) => cell.trim()).filter((cell) => cell !== '')
        : fillLayout(options.layout, grid.headers);
    labels = grid.rows.map((row) => fill(row)).filter((lines) => lines.length > 0);
  }
  if (labels.length === 0) throw new ToolError(s.noLabels);
  return labels;
}

/** Each label repeated `copies` times in a row, checked against the limits. */
export function withCopies(labels: readonly string[][], options: Options): string[][] {
  const { copies, skip } = options;
  if (!(Number.isInteger(copies) && copies >= 1 && copies <= MAX_COPIES)) {
    throw new ToolError(s.badCopies(MAX_COPIES));
  }
  if (!(Number.isInteger(skip) && skip >= 0 && skip <= MAX_SKIP)) {
    throw new ToolError(s.badSkip(MAX_SKIP));
  }
  if (labels.length * copies > MAX_LABELS) throw new ToolError(s.tooManyLabels(MAX_LABELS));
  return labels.flatMap((lines) => Array.from({ length: copies }, () => lines));
}

// ---------------------------------------------------------------------------
// Placing the text

export type Measure = (text: string, size: number) => number;
export type Rect = { x: number; y: number; width: number; height: number };
export type PlacedLine = { text: string; x: number; y: number; size: number };
export type SheetPage = { slots: Rect[]; lines: PlacedLine[] };
export type LabelLayout = {
  geometry: Geometry;
  pages: SheetPage[];
  labels: number;
  /** Labels whose text did not fit even at the smallest size and was cut short. */
  overflowed: number;
};

/** The line as it is if it fits, otherwise cut short with an ellipsis; `always` adds one regardless. */
function shorten(
  line: string,
  width: number,
  size: number,
  measure: Measure,
  always = false,
): string {
  if (!always && measure(line, size) <= width + 1e-6) return line;
  let characters = [...line];
  while (characters.length > 0 && measure(characters.join('') + ELLIPSIS, size) > width) {
    characters = characters.slice(0, -1);
  }
  return characters.join('').trimEnd() + ELLIPSIS;
}

/**
 * Fits a label's lines into its box: each line stays one line (addresses read badly wrapped), the
 * text is made smaller until the widest line and every line fit, and below the smallest size lines
 * are cut short. The block is centred from top to bottom.
 */
export function placeLabel(
  lines: readonly string[],
  box: Rect,
  options: Pick<Options, 'fontSize' | 'align'>,
  measure: Measure,
): { lines: PlacedLine[]; overflowed: boolean } {
  const padX = Math.min(0.08 * INCH, box.width * 0.06);
  const padY = Math.min(4, box.height * 0.08);
  const width = box.width - 2 * padX;
  const height = box.height - 2 * padY;
  const start = Math.max(MIN_FONT, Math.min(options.fontSize, 72));

  let size = start;
  const fits = (candidate: number) =>
    lines.length * candidate * LINE <= height + 1e-6 &&
    lines.every((line) => measure(line, candidate) <= width + 1e-6);
  while (size > MIN_FONT && !fits(size)) size = Math.max(MIN_FONT, size - 0.5);
  const overflowed = !fits(size);

  const step = size * LINE;
  const room = Math.max(1, Math.floor((height + 1e-6) / step));
  const cut = lines.length > room;
  const kept = lines
    .slice(0, room)
    .map((line, index) => shorten(line, width, size, measure, cut && index === room - 1));

  const blockTop = box.y + padY + (height - kept.length * step) / 2;
  return {
    overflowed,
    lines: kept.map((text, index) => ({
      text,
      size,
      x:
        options.align === 'center'
          ? box.x + padX + (width - measure(text, size)) / 2
          : box.x + padX,
      // The baseline sits so the letters are centred in their line.
      y: blockTop + index * step + (step + size * 0.7) / 2,
    })),
  };
}

/** Places every label on its sheet, after skipping the first `skip` positions. */
export function layoutLabels(
  labels: readonly (readonly string[])[],
  options: Options,
  measure: Measure,
  maxPages = Number.POSITIVE_INFINITY,
): LabelLayout {
  const geometry = sheetGeometry(options);
  const slotsOnPage: Rect[] = [];
  for (let row = 0; row < geometry.rows; row += 1) {
    for (let column = 0; column < geometry.columns; column += 1) {
      slotsOnPage.push({
        x: geometry.left + column * (geometry.width + geometry.gapX),
        y: geometry.top + row * (geometry.height + geometry.gapY),
        width: geometry.width,
        height: geometry.height,
      });
    }
  }
  const total = options.skip + labels.length;
  const pageCount = Math.max(1, Math.ceil(total / geometry.perSheet));
  const pages: SheetPage[] = [];
  let overflowed = 0;
  for (let index = 0; index < Math.min(pageCount, maxPages); index += 1) {
    pages.push({ slots: slotsOnPage, lines: [] });
  }
  labels.forEach((lines, index) => {
    const position = options.skip + index;
    const page = pages[Math.floor(position / geometry.perSheet)];
    const box = slotsOnPage[position % geometry.perSheet];
    if (!page || !box) return;
    const placed = placeLabel(lines, box, options, measure);
    if (placed.overflowed) overflowed += 1;
    page.lines.push(...placed.lines);
  });
  return { geometry, pages, labels: labels.length, overflowed };
}

/** How many sheets the labels fill. */
export function sheetCount(labels: number, options: Options, perSheet: number): number {
  return Math.max(1, Math.ceil((options.skip + labels) / perSheet));
}

/** Every character the PDF would draw. */
export function labelText(labels: readonly (readonly string[])[]): string {
  return labels.map((lines) => lines.join('\n')).join('\n');
}
