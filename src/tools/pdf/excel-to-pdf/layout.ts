/**
 * The table layout: sheets of cell text in, pages out. Pure: font metrics are passed in, and
 * the pages are handed to `composePages` from `@/engines/pdf-compose`, which draws them.
 *
 * The rules, in order:
 * - Columns take their natural width: their longest line, up to 24 em (longer text wraps).
 * - If the table is wider than the page, text columns wrap, but not below 8 em or their
 *   longest word.
 * - If it is still too wide, the type shrinks to fit (option "shrink"), down to 6 pt.
 * - Past that, the columns are split into parts, each part filling the page width, and the
 *   chosen label columns are repeated at the left of every part. The parts of the same rows
 *   follow each other (rows 1–40 columns A–F, then rows 1–40 columns G–M, then rows 41–80…), so
 *   printed pages laid side by side line up.
 * - Header rows repeat at the top of every page, unless together they are taller than half a
 *   page. A row taller than a page is split between lines.
 */
import {
  breakLines,
  columnWidths,
  complexScripts,
  naturalWidths,
  placeLine,
  prepareInlines,
  type FontMetrics,
  type LaidOutPage,
  type Line,
  type Margins,
  type OutlineEntry,
  type PagedDocument,
  type Prepared,
} from '@/engines/pdf-compose';
import { throwIfAborted, ToolError } from '@/lib/errors';
import { formatCount } from './read';
import { s } from './strings';

/** Line height as a multiple of the type size. */
export const LINE = 1.2;
/** Cell padding, in ems: left and right, top and bottom. */
export const PAD_X = 0.35;
export const PAD_Y = 0.2;
/** Widest a column's text gets before it wraps, in ems. */
export const CAP_EMS = 24;
/** Narrowest a text column is wrapped to (unless its text is narrower), in ems. */
export const WRAP_EMS = 8;
/** Narrowest any column is, in ems, so an empty column still shows. */
export const MIN_EMS = 1.5;
/** Smallest type the tool shrinks to. */
export const MIN_FONT_SIZE = 6;
/** Label columns may take at most this share of the page width. */
const LABEL_SHARE = 0.4;
/** Header rows taller than this share of a page are not repeated. */
const HEADER_SHARE = 0.5;
const EPSILON = 1e-6;

export type TableRow = {
  /** Cell text by column of the table; missing means empty. */
  cells: string[];
  /** Columns printed aligned right (numbers and dates). */
  numeric?: ReadonlySet<number>;
  /** The row's number in the sheet or file, from 1, for messages. */
  source: number;
};

export type Table = {
  /** The sheet's name; '' when it has none (CSV). */
  name: string;
  /** Each column's name in the sheet ("A", "B"… or "1", "2"…), for page labels and messages. */
  columnNames: string[];
  rows: TableRow[];
};

/** A column's text widths at a type size of 1 point: its longest word and its longest line. */
export type Natural = { min: number; max: number };

/** A part of a table's columns: the label columns first, then its own. */
export type Band = { columns: number[]; widths: number[] };

export type FitMode = 'natural' | 'wrapped' | 'shrunk' | 'split';

export type Fit = {
  size: number;
  mode: FitMode;
  bands: Band[];
  /** Label columns repeated in every part (0 unless split). */
  labelColumns: number;
  /** Fewer label columns than asked for, because they were too wide to repeat. */
  labelsReduced: boolean;
};

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const cellEms = (content: number) => content + 2 * PAD_X;
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

function bounds(natural: Natural): { lo: number; hi: number } {
  const hi = clamp(natural.max, MIN_EMS, CAP_EMS);
  const lo = clamp(Math.max(natural.min, Math.min(natural.max, WRAP_EMS)), MIN_EMS, hi);
  return { lo, hi };
}

/** Column widths, type size and parts for a table on a page `available` points wide. */
export function fitColumns(
  naturals: readonly Natural[],
  available: number,
  fontSize: number,
  fit: 'shrink' | 'split',
  labelColumns: number,
): Fit {
  const limits = naturals.map(bounds);
  const all = naturals.map((_, index) => index);
  const his = limits.map((limit) => cellEms(limit.hi));
  const los = limits.map((limit) => cellEms(limit.lo));
  const whole = (size: number, mode: FitMode, widths: number[]): Fit => ({
    size,
    mode,
    bands: [{ columns: all, widths }],
    labelColumns: 0,
    labelsReduced: false,
  });
  if (sum(his) * fontSize <= available + EPSILON) {
    return whole(
      fontSize,
      'natural',
      his.map((ems) => ems * fontSize),
    );
  }
  if (sum(los) * fontSize <= available + EPSILON) {
    const widths = columnWidths(
      all.map((index) => ({
        min: (los[index] as number) * fontSize,
        max: (his[index] as number) * fontSize,
      })),
      available,
    );
    return whole(fontSize, 'wrapped', widths);
  }
  if (fit === 'shrink') {
    const size = available / sum(los);
    if (size >= MIN_FONT_SIZE - EPSILON) {
      return whole(
        size,
        'shrunk',
        los.map((ems) => ems * size),
      );
    }
  }
  const size = fit === 'shrink' ? Math.min(fontSize, MIN_FONT_SIZE) : fontSize;
  const lo = (index: number) => (los[index] as number) * size;
  const hi = (index: number) => (his[index] as number) * size;
  const asked = Math.max(0, Math.min(labelColumns, naturals.length - 1));
  let labels = asked;
  while (labels > 0 && sum(all.slice(0, labels).map(lo)) > available * LABEL_SHARE) labels -= 1;
  const labelIndexes = all.slice(0, labels);
  const room = available - sum(labelIndexes.map(lo));

  const parts: number[][] = [];
  let part: number[] = [];
  let used = 0;
  for (const index of all.slice(labels)) {
    const width = Math.min(lo(index), room);
    if (part.length > 0 && used + width > room + EPSILON) {
      parts.push(part);
      part = [];
      used = 0;
    }
    part.push(index);
    used += width;
  }
  if (part.length > 0) parts.push(part);

  const bands = parts.map((own): Band => {
    const columns = [...labelIndexes, ...own];
    const widths = columnWidths(
      columns.map((index) => {
        const min = labelIndexes.includes(index) ? lo(index) : Math.min(lo(index), room);
        return { min, max: Math.max(min, hi(index)) };
      }),
      available,
    );
    return { columns, widths };
  });
  return { size, mode: 'split', bands, labelColumns: labels, labelsReduced: labels < asked };
}

// ---------------------------------------------------------------------------
// Measuring

type Measured = {
  naturals: Natural[];
  /** Longest line of each cell at 1 pt, by row × columns + column. */
  maxLine: Float32Array;
  /** Lines each cell has before wrapping. */
  hardLines: Uint32Array;
};

/** Scripts that need shaping, tested with one quick pattern before the named ones. */
const MAYBE_COMPLEX = /[֐-ࣿऀ-෿฀-࿿က-႟ក-᢯ᬀ-᭿꣠-ꣿꦀ-꧟ꩠ-ꩿיִ-﻾]/u;

function cellRef(table: Table, row: TableRow, column: number): string {
  const name = table.columnNames[column] ?? String(column + 1);
  return table.name ? s.cellOfSheet(table.name, name, row.source) : s.cellOfFile(name, row.source);
}

type Collector = {
  note: (character: string) => void;
  missing: string[];
  missingCells: number;
};

function collector(): Collector {
  const seen = new Set<string>();
  const result: Collector = {
    missing: [],
    missingCells: 0,
    note: (character) => {
      if (seen.has(character)) return;
      seen.add(character);
      result.missing.push(character);
    },
  };
  return result;
}

function prepareCell(
  text: string,
  size: number,
  bold: boolean,
  metrics: FontMetrics,
  note: (character: string) => void,
): Prepared {
  return prepareInlines([{ text }], { size, lineHeight: LINE, color: 'ink', bold }, metrics, note);
}

function measureTable(
  table: Table,
  headerCount: number,
  metrics: FontMetrics,
  found: Collector,
  tick: () => void,
): Measured {
  const columns = table.columnNames.length;
  const naturals: Natural[] = Array.from({ length: columns }, () => ({ min: 0, max: 0 }));
  const maxLine = new Float32Array(table.rows.length * columns);
  const hardLines = new Uint32Array(table.rows.length * columns).fill(1);
  table.rows.forEach((row, rowIndex) => {
    for (let column = 0; column < columns; column += 1) {
      const text = row.cells[column] ?? '';
      if (text === '') continue;
      if (MAYBE_COMPLEX.test(text)) {
        const scripts = complexScripts(text);
        if (scripts.length > 0) {
          throw new ToolError(s.complexScript(cellRef(table, row, column), scripts.join(', ')), {
            detail: s.complexScriptDetail,
          });
        }
      }
      let missingHere = false;
      const prepared = prepareCell(text, 1, rowIndex < headerCount, metrics, (character) => {
        missingHere = true;
        found.note(character);
      });
      if (missingHere) found.missingCells += 1;
      const widths = naturalWidths(prepared);
      const natural = naturals[column] as Natural;
      natural.min = Math.max(natural.min, widths.min);
      natural.max = Math.max(natural.max, widths.max);
      const index = rowIndex * columns + column;
      maxLine[index] = widths.max;
      let lines = 1;
      for (const unit of prepared.units) if (unit.kind === 'newline') lines += 1;
      hardLines[index] = lines;
    }
    tick();
  });
  return { naturals, maxLine, hardLines };
}

// ---------------------------------------------------------------------------
// Pages

type Segment = { row: number; from: number; to: number; height: number };
type Chunk = { header: boolean; segments: Segment[] };

export type PageBox = { width: number; height: number; margins: Margins };

export type SheetLayoutOptions = {
  /** The page upright; turned for landscape. */
  page: PageBox;
  orientation: 'auto' | 'portrait' | 'landscape';
  fontSize: number;
  headerRows: number;
  labelColumns: number;
  fit: 'shrink' | 'split';
  grid: boolean;
  zebra: boolean;
  pageNumbers: boolean;
  /** Show each table's name in the top margin, and as a bookmark. */
  sheetNames: boolean;
  maxPages: number;
  signal?: AbortSignal;
};

export type SheetReport = {
  name: string;
  rows: number;
  columns: number;
  size: number;
  mode: FitMode;
  /** Each part's own columns, by name, first and last. */
  parts: { first: string; last: string }[];
  labelColumns: number;
  labelsReduced: boolean;
  pages: number;
  headerRows: number;
  headerRepeated: boolean;
  splitRows: number;
};

export type LayoutReport = {
  orientation: 'portrait' | 'landscape';
  width: number;
  height: number;
  pages: number;
  sheets: SheetReport[];
  /** Characters no font has, and how many cells lost one. Complete once drawing has finished. */
  missing: string[];
  missingCells: number;
};

type Planned = {
  table: Table;
  measured: Measured;
  fit: Fit;
  headerCount: number;
  heights: Float64Array;
  chunks: Chunk[];
  report: SheetReport;
};

function turned(page: PageBox): PageBox {
  const { top, right, bottom, left } = page.margins;
  return {
    width: page.height,
    height: page.width,
    margins: { top: left, right: top, bottom: right, left: bottom },
  };
}

const contentWidth = (page: PageBox) => page.width - page.margins.left - page.margins.right;
const contentHeight = (page: PageBox) => page.height - page.margins.top - page.margins.bottom;

/** Lines a cell needs in a column `width` points wide, at `size`. */
function cellLines(
  text: string,
  index: number,
  measured: Measured,
  size: number,
  width: number,
  bold: boolean,
  metrics: FontMetrics,
): number {
  const room = width - 2 * PAD_X * size;
  if ((measured.maxLine[index] as number) * size <= room + EPSILON) {
    return measured.hardLines[index] as number;
  }
  return breakLines(
    prepareCell(text, size, bold, metrics, () => {}),
    room,
    metrics,
  ).length;
}

function paginate(
  heights: Float64Array,
  lines: Uint32Array,
  headerCount: number,
  available: number,
  size: number,
): { chunks: Chunk[]; repeated: boolean; splitRows: number } {
  let header = 0;
  for (let row = 0; row < headerCount; row += 1) header += heights[row] as number;
  const repeated = headerCount > 0 && header <= available * HEADER_SHARE + EPSILON;
  const top = repeated ? header : 0;
  const lineHeight = size * LINE;
  const padding = 2 * PAD_Y * size;
  const chunks: Chunk[] = [];
  let current: Chunk = { header: repeated, segments: [] };
  let used = top;
  const next = () => {
    chunks.push(current);
    current = { header: repeated, segments: [] };
    used = top;
  };
  let splitRows = 0;
  for (let row = repeated ? headerCount : 0; row < heights.length; row += 1) {
    const height = heights[row] as number;
    if (used + height <= available + EPSILON) {
      current.segments.push({ row, from: 0, to: Infinity, height });
      used += height;
      continue;
    }
    if (height <= available - top + EPSILON) {
      next();
      current.segments.push({ row, from: 0, to: Infinity, height });
      used += height;
      continue;
    }
    splitRows += 1;
    const count = lines[row] as number;
    let from = 0;
    while (from < count) {
      let fits = Math.floor((available - used - padding + EPSILON) / lineHeight);
      if (fits < 1) {
        if (current.segments.length > 0) {
          next();
          continue;
        }
        fits = 1;
      }
      const to = Math.min(count, from + fits);
      const segment = (to - from) * lineHeight + padding;
      current.segments.push({ row, from, to, height: segment });
      used += segment;
      from = to;
      if (from < count) next();
    }
  }
  if (current.segments.length > 0 || chunks.length === 0) chunks.push(current);
  return { chunks, repeated, splitRows };
}

/**
 * Plans the pages of every table: measures, picks the orientation and the columns, paginates,
 * and returns the pages as a generator for `composePages`, with a report of what it did.
 */
export function planSheets(
  tables: readonly Table[],
  options: SheetLayoutOptions,
  metrics: FontMetrics,
  progress: (fraction: number) => void = () => {},
): { document: PagedDocument; report: LayoutReport } {
  const found = collector();
  const totalRows = Math.max(
    1,
    tables.reduce((total, table) => total + table.rows.length, 0),
  );
  let doneRows = 0;
  const tick = () => {
    doneRows += 1;
    if (doneRows % 1000 === 0) {
      throwIfAborted(options.signal);
      progress((doneRows / totalRows) * 0.6);
    }
  };

  const headerCounts = tables.map((table) => Math.min(options.headerRows, table.rows.length));
  const measures = tables.map((table, index) =>
    measureTable(table, headerCounts[index] as number, metrics, found, tick),
  );

  const upright = options.page;
  const wide = measures.some(
    (measured) =>
      sum(measured.naturals.map((natural) => cellEms(bounds(natural).hi))) * options.fontSize >
      contentWidth(upright) + EPSILON,
  );
  const landscape =
    options.orientation === 'landscape' ||
    (options.orientation === 'auto' && wide && upright.height > upright.width);
  const page = landscape ? turned(upright) : upright;
  const available = contentWidth(page);
  const tall = contentHeight(page);

  doneRows = 0;
  let pageCount = 0;
  const planned = tables.map((table, tableIndex): Planned => {
    const measured = measures[tableIndex] as Measured;
    const headerCount = headerCounts[tableIndex] as number;
    const fit = fitColumns(
      measured.naturals,
      available,
      options.fontSize,
      options.fit,
      options.labelColumns,
    );
    const columns = table.columnNames.length;
    const heights = new Float64Array(table.rows.length);
    const lines = new Uint32Array(table.rows.length);
    table.rows.forEach((row, rowIndex) => {
      let most = 1;
      for (const band of fit.bands) {
        band.columns.forEach((column, position) => {
          const text = row.cells[column] ?? '';
          if (text === '') return;
          const count = cellLines(
            text,
            rowIndex * columns + column,
            measured,
            fit.size,
            band.widths[position] as number,
            rowIndex < headerCount,
            metrics,
          );
          most = Math.max(most, count);
        });
      }
      lines[rowIndex] = most;
      heights[rowIndex] = most * fit.size * LINE + 2 * PAD_Y * fit.size;
      doneRows += 1;
      if (doneRows % 1000 === 0) {
        throwIfAborted(options.signal);
        progress(0.6 + (doneRows / totalRows) * 0.4);
      }
    });
    const { chunks, repeated, splitRows } = paginate(heights, lines, headerCount, tall, fit.size);
    const pages = chunks.length * fit.bands.length;
    pageCount += pages;
    const report: SheetReport = {
      name: table.name,
      rows: table.rows.length,
      columns,
      size: fit.size,
      mode: fit.mode,
      parts: fit.bands.map((band) => {
        const own = band.columns.slice(fit.labelColumns);
        return {
          first: table.columnNames[own[0] ?? 0] ?? '',
          last: table.columnNames[own[own.length - 1] ?? 0] ?? '',
        };
      }),
      labelColumns: fit.labelColumns,
      labelsReduced: fit.labelsReduced,
      pages,
      headerRows: headerCount,
      headerRepeated: repeated,
      splitRows,
    };
    return { table, measured, fit, headerCount, heights, chunks, report };
  });
  progress(1);

  if (pageCount > options.maxPages) {
    throw new ToolError(s.tooManyPages(formatCount(pageCount), formatCount(options.maxPages)), {
      detail: s.tooManyPagesDetail,
    });
  }

  const outline: OutlineEntry[] = [];
  if (options.sheetNames) {
    let first = 0;
    for (const plan of planned) {
      if (plan.table.name) {
        outline.push({ title: plan.table.name, level: 1, page: first, y: page.margins.top });
      }
      first += plan.report.pages;
    }
  }

  const report: LayoutReport = {
    orientation: landscape ? 'landscape' : 'portrait',
    width: page.width,
    height: page.height,
    pages: pageCount,
    sheets: planned.map((plan) => plan.report),
    missing: found.missing,
    missingCells: found.missingCells,
  };

  function* pages(): Generator<LaidOutPage> {
    let number = 0;
    for (const plan of planned) {
      for (const chunk of plan.chunks) {
        for (const band of plan.fit.bands) {
          number += 1;
          yield drawPage(plan, chunk, band, number);
        }
      }
    }
  }

  /*
   * A row taller than a page is drawn a slice per page. Its cells are broken into lines once and
   * kept while it is on the pages being drawn, so a long cell costs its length, not its length
   * times its pages.
   */
  let splitCache: { plan: Planned; rows: Map<number, Map<string, Line[]>> } | null = null;

  function drawPage(plan: Planned, chunk: Chunk, band: Band, number: number): LaidOutPage {
    const { table, fit, headerCount, heights } = plan;
    const splitRows = new Set(
      chunk.segments.filter((one) => one.from > 0 || one.to < Infinity).map((one) => one.row),
    );
    if (splitCache?.plan !== plan) splitCache = { plan, rows: new Map() };
    for (const row of splitCache.rows.keys()) if (!splitRows.has(row)) splitCache.rows.delete(row);
    const cached = splitCache.rows;
    const size = fit.size;
    const padX = PAD_X * size;
    const padY = PAD_Y * size;
    const lineHeight = size * LINE;
    const result: LaidOutPage = { back: [], items: [] };
    const left = page.margins.left;
    const xs: number[] = [];
    let x = left;
    for (const width of band.widths) {
      xs.push(x);
      x += width;
    }
    const tableWidth = x - left;
    const tableTop = page.margins.top;
    const boundaries: number[] = [tableTop];
    let y = tableTop;

    const drawRow = (row: number, from: number, to: number, height: number) => {
      const source = table.rows[row] as TableRow;
      const bold = row < headerCount;
      band.columns.forEach((column, position) => {
        const text = source.cells[column] ?? '';
        if (text === '') return;
        const room = (band.widths[position] as number) - 2 * padX;
        const right = !bold && source.numeric?.has(column) === true;
        const breakCell = () =>
          breakLines(prepareCell(text, size, bold, metrics, found.note), room, metrics);
        let lines: Line[];
        if (splitRows.has(row)) {
          let byCell = cached.get(row);
          if (!byCell) cached.set(row, (byCell = new Map()));
          const key = `${column} ${room}`;
          lines = byCell.get(key) ?? breakCell();
          byCell.set(key, lines);
        } else {
          lines = breakCell();
        }
        lines.slice(from, to).forEach((line, index) => {
          const offset = right ? Math.max(0, room - line.width) : 0;
          placeLine(
            result,
            line,
            (xs[position] as number) + padX + offset,
            y + padY + index * lineHeight,
          );
        });
      });
      y += height;
      boundaries.push(y);
    };

    let headerBottom = tableTop;
    if (chunk.header) {
      for (let row = 0; row < headerCount; row += 1) {
        drawRow(row, 0, Infinity, heights[row] as number);
      }
      headerBottom = y;
      result.back.push({
        kind: 'rect',
        x: left,
        y: tableTop,
        width: tableWidth,
        height: headerBottom - tableTop,
        fill: 'headerBackground',
      });
    }
    for (const segment of chunk.segments) {
      const body = segment.row - headerCount;
      if (options.zebra && body >= 0 && body % 2 === 1) {
        result.back.push({
          kind: 'rect',
          x: left,
          y,
          width: tableWidth,
          height: segment.height,
          fill: 'codeBackground',
        });
      }
      if (segment.row < headerCount) {
        result.back.push({
          kind: 'rect',
          x: left,
          y,
          width: tableWidth,
          height: segment.height,
          fill: 'headerBackground',
        });
      }
      drawRow(segment.row, segment.from, segment.to, segment.height);
    }

    const tableBottom = y;
    if (options.grid) {
      for (const at of boundaries) {
        result.items.push(rule(left, at, left + tableWidth, at, 0.5));
      }
      for (const at of [...xs, left + tableWidth]) {
        result.items.push(rule(at, tableTop, at, tableBottom, 0.5));
      }
    } else if (chunk.header && headerCount > 0) {
      result.items.push(rule(left, headerBottom, left + tableWidth, headerBottom, 0.75));
    }

    const own = band.columns.slice(fit.labelColumns);
    const first = table.columnNames[own[0] ?? 0] ?? '';
    const last = table.columnNames[own[own.length - 1] ?? 0] ?? '';
    const split = fit.bands.length > 1;
    const named = options.sheetNames && table.name !== '';
    const label = named
      ? split
        ? s.marginSheetColumns(table.name, first, last)
        : s.marginSheet(table.name)
      : split
        ? s.marginColumns(first, last)
        : null;
    if (label) marginText(result, label, 'left', page.margins.top, page.margins.top / 2);
    if (options.pageNumbers) {
      marginText(
        result,
        s.pageNumber(number, pageCount),
        'center',
        page.margins.bottom,
        page.height - page.margins.bottom / 2,
      );
    }
    return result;
  }

  function marginText(
    target: LaidOutPage,
    text: string,
    align: 'left' | 'center',
    margin: number,
    middle: number,
  ) {
    // Small enough to sit inside the margin with room above and below.
    const size = Math.max(5, Math.min(options.fontSize * 0.85, margin / 2.4));
    const width = contentWidth(page);
    const prepared = prepareInlines(
      [{ text }],
      { size, lineHeight: 1.2, color: 'muted' },
      metrics,
      found.note,
    );
    const [line] = breakLines(prepared, width, metrics);
    if (!line) return;
    const offset = align === 'center' ? Math.max(0, (width - line.width) / 2) : 0;
    placeLine(target, line, page.margins.left + offset, middle - line.height / 2);
  }

  return {
    document: {
      pageCount,
      pages: pages(),
      outline,
      missing: () => found.missing,
      size: { width: page.width, height: page.height },
    },
    report,
  };
}

function rule(x1: number, y1: number, x2: number, y2: number, lineWidth: number) {
  return { kind: 'line' as const, x1, y1, x2, y2, color: 'border' as const, lineWidth };
}
