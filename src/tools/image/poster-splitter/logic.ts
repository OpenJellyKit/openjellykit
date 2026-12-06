import { MM_PER_INCH, PAPER_SIZES, POINTS_PER_INCH, pointsToMm } from '@/engines/paper-size';
import { mmToPoints, paperPoints } from '@/engines/pdf-compose';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import { MAX_ACROSS, MAX_WIDTH_MM, MIN_WIDTH_MM, type Options } from './options';
import { s } from './strings';

/** More sheets than this is not a poster anyone tapes together; it is refused. */
export const MAX_SHEETS = 300;
/** Slices are stored at no more than this many pixels per inch: more is invisible on paper. */
export const MAX_SLICE_DPI = 300;
/** Under this the print looks soft up close. */
export const SOFT_DPI = 100;
/** Under this it is fine from a step back, but not sharp at reading distance. */
export const FAIR_DPI = 150;
/** Each sheet must leave at least this much to print on, in millimetres. */
export const MIN_PRINTABLE_MM = 30;
/** Cut marks need this much margin to be drawn outside the picture. */
export const MARKS_MIN_MARGIN_MM = 3;
/** Labels need this much margin below the picture. */
export const LABEL_MIN_MARGIN_MM = 4;

export type Orientation = 'portrait' | 'landscape';
export type Box = { x: number; y: number; width: number; height: number };

/** One sheet of the poster. Lengths are PDF points, measured from the sheet's top-left corner. */
export type Tile = {
  row: number;
  column: number;
  /** A1, B1… : column letter, row number. */
  code: string;
  /** The part of the poster this sheet prints, in poster coordinates. */
  poster: Box;
  /** Where that part sits on the sheet: inside the margins, from the top-left. */
  area: Box;
  /** The whole source pixels that cover it (a little more than `poster`, to whole pixels). */
  source: Box;
  /** Where those pixels are drawn on the sheet; they are clipped to `area`. */
  draw: Box;
  /** The pixel size the slice is stored at. */
  pixels: { width: number; height: number };
  hasRight: boolean;
  hasBelow: boolean;
};

export type PosterPlan = {
  paper: string;
  paperName: string;
  orientation: Orientation;
  sheet: { width: number; height: number };
  margin: number;
  overlap: number;
  printable: { width: number; height: number };
  columns: number;
  rows: number;
  /** The finished poster, overlaps counted once, in points. */
  posterWidth: number;
  posterHeight: number;
  /** Points per source pixel. */
  scale: number;
  /** Source pixels per inch of the finished poster. */
  dpi: number;
  /** Pixels per inch the slices are stored at. */
  sliceDpi: number;
  marks: boolean;
  labels: boolean;
  tiles: Tile[];
};

function sheetPoints(paper: string, orientation: Orientation): { width: number; height: number } {
  // paperPoints falls back to A4 for an id it does not know; a poster on the wrong paper would not.
  if (!PAPER_SIZES.some((entry) => entry.id === paper)) throw new ToolError(s.unknownPaper);
  return paperPoints(paper, orientation);
}

/** How many sheets of `printable` with `overlap` cover `length`: 1, or enough to reach it. */
export function sheetsFor(length: number, printable: number, overlap: number): number {
  // A hair of tolerance so that a length that fits exactly is not given an extra sheet.
  if (length <= printable + 1e-6) return 1;
  return Math.ceil((length - overlap) / (printable - overlap) - 1e-9);
}

/** Spreadsheet-style column letters: A to Z, then AA, AB… */
export function columnName(index: number): string {
  let name = '';
  let rest = index + 1;
  while (rest > 0) {
    const digit = (rest - 1) % 26;
    name = String.fromCharCode(65 + digit) + name;
    rest = Math.floor((rest - 1) / 26);
  }
  return name;
}

function planFor(
  imageWidth: number,
  imageHeight: number,
  options: Options,
  orientation: Orientation,
): PosterPlan {
  const sheet = sheetPoints(options.paper, orientation);
  const margin = mmToPoints(options.margin);
  const overlap = mmToPoints(options.overlap);
  const printable = { width: sheet.width - 2 * margin, height: sheet.height - 2 * margin };
  if (Math.min(printable.width, printable.height) < mmToPoints(MIN_PRINTABLE_MM)) {
    throw new ToolError(s.marginTooLarge(MIN_PRINTABLE_MM));
  }
  if (overlap * 2 > Math.min(printable.width, printable.height)) {
    throw new ToolError(s.overlapTooLarge);
  }

  let posterWidth: number;
  let columns: number;
  if (options.sizeBy === 'across') {
    if (!Number.isInteger(options.across) || options.across < 1 || options.across > MAX_ACROSS) {
      throw new ToolError(s.acrossRange(MAX_ACROSS));
    }
    columns = options.across;
    posterWidth = columns * printable.width - (columns - 1) * overlap;
  } else {
    if (
      !Number.isFinite(options.widthMm) ||
      options.widthMm < MIN_WIDTH_MM ||
      options.widthMm > MAX_WIDTH_MM
    ) {
      throw new ToolError(s.widthRange(MIN_WIDTH_MM, MAX_WIDTH_MM));
    }
    posterWidth = mmToPoints(options.widthMm);
    columns = sheetsFor(posterWidth, printable.width, overlap);
  }
  const scale = posterWidth / imageWidth;
  const posterHeight = imageHeight * scale;
  const rows = sheetsFor(posterHeight, printable.height, overlap);
  if (columns * rows > MAX_SHEETS) throw new ToolError(s.tooManySheets(columns * rows, MAX_SHEETS));

  const dpi = POINTS_PER_INCH / scale;
  const sliceDpi = Math.min(dpi, MAX_SLICE_DPI);
  const tiles: Tile[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = column * (printable.width - overlap);
      const y = row * (printable.height - overlap);
      const width = Math.min(printable.width, posterWidth - x);
      const height = Math.min(printable.height, posterHeight - y);
      const sx0 = Math.max(0, Math.floor(x / scale + 1e-9));
      const sy0 = Math.max(0, Math.floor(y / scale + 1e-9));
      const sx1 = Math.min(imageWidth, Math.ceil((x + width) / scale - 1e-9));
      const sy1 = Math.min(imageHeight, Math.ceil((y + height) / scale - 1e-9));
      const source = { x: sx0, y: sy0, width: sx1 - sx0, height: sy1 - sy0 };
      const draw = {
        x: margin + sx0 * scale - x,
        y: margin + sy0 * scale - y,
        width: source.width * scale,
        height: source.height * scale,
      };
      const pixels =
        dpi > MAX_SLICE_DPI
          ? {
              width: Math.max(1, Math.round((draw.width / POINTS_PER_INCH) * MAX_SLICE_DPI)),
              height: Math.max(1, Math.round((draw.height / POINTS_PER_INCH) * MAX_SLICE_DPI)),
            }
          : { width: source.width, height: source.height };
      tiles.push({
        row,
        column,
        code: `${columnName(column)}${row + 1}`,
        poster: { x, y, width, height },
        area: { x: margin, y: margin, width, height },
        source,
        draw,
        pixels,
        hasRight: column < columns - 1,
        hasBelow: row < rows - 1,
      });
    }
  }
  const paperName = PAPER_SIZES.find((entry) => entry.id === options.paper)?.name ?? options.paper;
  return {
    paper: options.paper,
    paperName,
    orientation,
    sheet,
    margin,
    overlap,
    printable,
    columns,
    rows,
    posterWidth,
    posterHeight,
    scale,
    dpi,
    sliceDpi,
    marks: options.cutMarks && options.margin >= MARKS_MIN_MARGIN_MM,
    labels: options.labels && options.margin >= LABEL_MIN_MARGIN_MM,
    tiles,
  };
}

/** How much of the printed area the poster fills: 1 when no paper is left blank. */
export function paperUse(plan: PosterPlan): number {
  const printed = plan.columns * plan.rows * plan.printable.width * plan.printable.height;
  return (plan.posterWidth * plan.posterHeight) / printed;
}

/**
 * Lays the picture out over sheets: their number, the finished size, the resolution, and for
 * each sheet the exact pixels it prints and where. "Best fit" tries both orientations and keeps
 * the one that leaves the least paper blank (portrait on a tie).
 */
export function planPoster(imageWidth: number, imageHeight: number, options: Options): PosterPlan {
  if (!(imageWidth >= 1 && imageHeight >= 1)) throw new ToolError(s.noImage);
  if (options.orientation !== 'auto') {
    return planFor(imageWidth, imageHeight, options, options.orientation);
  }
  const portrait = planFor(imageWidth, imageHeight, options, 'portrait');
  let landscape: PosterPlan;
  try {
    landscape = planFor(imageWidth, imageHeight, options, 'landscape');
  } catch {
    return portrait;
  }
  return paperUse(landscape) > paperUse(portrait) + 1e-9 ? landscape : portrait;
}

export type Mark = { x1: number; y1: number; x2: number; y2: number; kind: 'cut' | 'join' };

/** The gap between a mark and the picture, so a mark never prints on it. */
const MARK_GAP = mmToPoints(1);
const MARK_LENGTH = mmToPoints(5);

/**
 * The marks on one sheet, from its top-left corner. Cut marks sit in the margin at each corner
 * of the printed area, in line with its edges. Join marks, in the margin, show where the next
 * sheet's edge goes over the overlap: to the right and below.
 */
export function sheetMarks(plan: PosterPlan, tile: Tile): Mark[] {
  if (!plan.marks) return [];
  const length = Math.min(MARK_LENGTH, plan.margin - MARK_GAP - mmToPoints(0.5));
  if (length <= 0) return [];
  const { x, y, width, height } = tile.area;
  const left = x;
  const right = x + width;
  const top = y;
  const bottom = y + height;
  const marks: Mark[] = [];
  const cut = (x1: number, y1: number, x2: number, y2: number) =>
    marks.push({ x1, y1, x2, y2, kind: 'cut' });
  for (const cornerX of [left, right]) {
    const outward = cornerX === left ? -1 : 1;
    for (const cornerY of [top, bottom]) {
      const down = cornerY === top ? -1 : 1;
      cut(cornerX + outward * MARK_GAP, cornerY, cornerX + outward * (MARK_GAP + length), cornerY);
      cut(cornerX, cornerY + down * MARK_GAP, cornerX, cornerY + down * (MARK_GAP + length));
    }
  }
  if (tile.hasRight) {
    const joinX = right - plan.overlap;
    marks.push({
      x1: joinX,
      y1: top - MARK_GAP,
      x2: joinX,
      y2: top - MARK_GAP - length,
      kind: 'join',
    });
    marks.push({
      x1: joinX,
      y1: bottom + MARK_GAP,
      x2: joinX,
      y2: bottom + MARK_GAP + length,
      kind: 'join',
    });
  }
  if (tile.hasBelow) {
    const joinY = bottom - plan.overlap;
    marks.push({
      x1: left - MARK_GAP,
      y1: joinY,
      x2: left - MARK_GAP - length,
      y2: joinY,
      kind: 'join',
    });
    marks.push({
      x1: right + MARK_GAP,
      y1: joinY,
      x2: right + MARK_GAP + length,
      y2: joinY,
      kind: 'join',
    });
  }
  return marks;
}

/** The figures to show before the PDF is made, with every caveat that applies. */
export function describePlan(plan: PosterPlan, imageWidth: number, imageHeight: number): Readout {
  const widthMm = pointsToMm(plan.posterWidth);
  const heightMm = pointsToMm(plan.posterHeight);
  const sheets = plan.columns * plan.rows;
  const notes: ReadoutSection[] = [];
  const note = (tone: 'info' | 'warn', text: string) => notes.push({ kind: 'note', tone, text });
  const dpi = Math.round(plan.dpi);
  if (plan.dpi < SOFT_DPI) note('warn', s.soft(dpi));
  else if (plan.dpi < FAIR_DPI) note('info', s.fair(dpi));
  if (plan.dpi > MAX_SLICE_DPI) note('info', s.capped(MAX_SLICE_DPI));
  note('info', s.actualSize);
  if (!plan.marks && plan.margin < mmToPoints(MARKS_MIN_MARGIN_MM) && sheets > 0) {
    note('info', s.noRoomForMarks(MARKS_MIN_MARGIN_MM));
  }
  if (!plan.labels && plan.margin < mmToPoints(LABEL_MIN_MARGIN_MM)) {
    note('info', s.noRoomForLabels(LABEL_MIN_MARGIN_MM));
  }
  return {
    summary: {
      tone: plan.dpi < SOFT_DPI ? 'warn' : 'ok',
      text: s.summary(widthMm / 10, heightMm / 10, sheets, dpi),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          {
            label: s.finishedSize,
            value: s.sizeCm(widthMm / 10, heightMm / 10),
            hint: s.sizeIn(widthMm / MM_PER_INCH, heightMm / MM_PER_INCH),
          },
          { label: s.sheets, value: s.grid(plan.columns, plan.rows, sheets) },
          { label: s.resolution, value: s.dpi(dpi) },
        ],
      },
      {
        kind: 'rows',
        rows: [
          {
            label: s.paperRow,
            value: s.paperValue(plan.paperName, plan.orientation === 'portrait'),
          },
          {
            label: s.printableRow,
            value: s.mmBox(pointsToMm(plan.printable.width), pointsToMm(plan.printable.height)),
          },
          { label: s.imageRow, value: s.pixels(imageWidth, imageHeight) },
        ],
      },
      ...notes,
    ],
  };
}

export function outputName(inputName: string, plan: Pick<PosterPlan, 'columns' | 'rows'>): string {
  const base = inputName.replace(/\.[^./\\]+$/, '') || code`image`;
  return code`${base}-poster-${plan.columns}x${plan.rows}.pdf`;
}
