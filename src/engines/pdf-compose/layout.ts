/**
 * Flow layout: blocks, page setup and font metrics in; pages of positioned
 * items out. Pure and synchronous; drawing them is draw.ts's job. Coordinates
 * are points from the top-left corner of the page.
 */
import { throwIfAborted, ToolError } from '@/lib/errors';
import type { Face, FontMetrics } from './fonts';
import {
  alignOffset,
  breakLines,
  naturalWidths,
  plainText,
  prepareInlines,
  type Color,
  type FlowStyle,
  type Line,
  type Prepared,
} from './inline';
import {
  PAGE_TOKEN,
  PAGES_TOKEN,
  type Alignment,
  type Block,
  type ImageBlock,
  type Inline,
  type PageSetup,
} from './model';
import { s } from './strings';

export type PlacedItem =
  | { kind: 'text'; x: number; y: number; text: string; face: Face; size: number; color: Color }
  | {
      kind: 'rect';
      x: number;
      y: number;
      width: number;
      height: number;
      fill?: Color;
      stroke?: Color;
      lineWidth?: number;
    }
  | {
      kind: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      color: Color;
      lineWidth: number;
    }
  | { kind: 'circle'; x: number; y: number; r: number; fill?: Color; stroke?: Color }
  | {
      kind: 'image';
      x: number;
      y: number;
      width: number;
      height: number;
      /** Index into `Layout.images`. */
      image: number;
    }
  | { kind: 'link'; x: number; y: number; width: number; height: number; url: string };

export type LaidOutPage = {
  /** Drawn first: code and header backgrounds, quote bars. */
  back: PlacedItem[];
  items: PlacedItem[];
};

export type OutlineEntry = { title: string; level: number; page: number; y: number };

export type Layout = {
  pages: LaidOutPage[];
  outline: OutlineEntry[];
  images: ImageBlock[];
  /** Characters no available font can draw, in the order first met. */
  missing: string[];
};

export type LayoutOptions = {
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
  /** Most pages a document may have. */
  maxPages?: number;
};

export const MAX_PAGES = 2000;

/** Heading sizes, as multiples of the body size. */
const HEADING_SCALE = [2, 1.6, 1.3, 1.15, 1, 0.9] as const;
const CODE_PADDING = 0.6;
const CELL_PADDING = 0.35;
const QUOTE_INDENT = 1.1;
const PX_TO_PT = 0.75;

type Decoration = { kind: 'code' | 'quote'; x: number; width: number; start: number };
/**
 * Where a list item's first line landed: its page and baseline, and `item`,
 * the place in that page's items where the line begins, so the item's number
 * can be put before its text and read in that order.
 */
type Probe = { page: number; baseline: number; size: number; filled: boolean; item: number };

class Flow {
  readonly pages: LaidOutPage[] = [];
  readonly outline: OutlineEntry[] = [];
  readonly images: ImageBlock[] = [];
  readonly missingSet = new Set<string>();
  readonly missing: string[] = [];
  page: LaidOutPage = { back: [], items: [] };
  y: number;
  readonly top: number;
  readonly bottom: number;
  hasContent = false;
  private pending = 0;
  private decorations: Decoration[] = [];
  probe: Probe | null = null;
  color: Color = 'ink';

  constructor(
    readonly setup: PageSetup,
    readonly metrics: FontMetrics,
    private readonly maxPages: number,
  ) {
    this.top = setup.margins.top;
    this.bottom = setup.height - setup.margins.bottom;
    this.y = this.top;
    this.pages.push(this.page);
  }

  get base(): number {
    return this.setup.fontSize;
  }

  get contentHeight(): number {
    return this.bottom - this.top;
  }

  readonly noteMissing = (character: string): void => {
    if (this.missingSet.has(character)) return;
    this.missingSet.add(character);
    this.missing.push(character);
  };

  style(extra: Partial<FlowStyle> = {}): FlowStyle {
    return {
      size: this.base,
      lineHeight: this.setup.lineHeight,
      color: this.color,
      mono: this.setup.monospace,
      ...extra,
    };
  }

  /** Asks for at least `amount` of space before the next thing placed; collapses with others. */
  gap(amount: number): void {
    this.pending = Math.max(this.pending, amount);
  }

  /** Room left on this page once the pending gap is taken. */
  room(): number {
    return this.bottom - this.y - (this.hasContent ? this.pending : 0);
  }

  /** Moves to where something `height` tall goes: after the gap, or to the top of a new page. */
  reserve(height: number): void {
    if (this.hasContent && this.y + this.pending + height > this.bottom) this.newPage();
    else if (this.hasContent) this.y += this.pending;
    this.pending = 0;
    this.hasContent = true;
  }

  newPage(): void {
    if (this.pages.length >= this.maxPages) {
      throw new ToolError(s.tooManyPages(this.maxPages), { detail: s.tooManyPagesDetail });
    }
    for (const decoration of this.decorations) this.closeSegment(decoration, this.y);
    this.page = { back: [], items: [] };
    this.pages.push(this.page);
    this.y = this.top;
    this.pending = 0;
    this.hasContent = false;
    for (const decoration of this.decorations) decoration.start = this.y;
  }

  open(kind: Decoration['kind'], x: number, width: number): Decoration {
    const decoration: Decoration = { kind, x, width, start: this.y };
    this.decorations.push(decoration);
    return decoration;
  }

  close(decoration: Decoration): void {
    this.decorations = this.decorations.filter((open) => open !== decoration);
    this.closeSegment(decoration, this.y);
  }

  private closeSegment(decoration: Decoration, end: number): void {
    const height = end - decoration.start;
    if (height <= 0) return;
    if (decoration.kind === 'code') {
      this.page.back.push({
        kind: 'rect',
        x: decoration.x,
        y: decoration.start,
        width: decoration.width,
        height,
        fill: 'codeBackground',
      });
    } else {
      this.page.back.push({
        kind: 'rect',
        x: decoration.x,
        y: decoration.start,
        width: decoration.width,
        height,
        fill: 'quoteBar',
      });
    }
  }

  /** Draws one line with its top at the cursor, then moves below it. */
  drawLine(line: Line, x: number, width: number, align: Alignment = 'left'): void {
    const top = this.y;
    const baseline = top + (line.height - line.size) / 2 + line.size * 0.8;
    if (this.probe && !this.probe.filled) {
      Object.assign(this.probe, {
        page: this.pages.length - 1,
        baseline,
        size: line.size,
        filled: true,
        item: this.page.items.length,
      });
    }
    drawPieces(this.page, line, x + alignOffset(line, width, align), top, baseline);
    this.y += line.height;
    this.hasContent = true;
  }
}

function drawPieces(page: LaidOutPage, line: Line, x: number, top: number, baseline: number) {
  let cursor = x;
  for (const piece of line.pieces) {
    if (piece.code) {
      const height = piece.size * 1.25;
      page.back.push({
        kind: 'rect',
        x: cursor - 1,
        y: baseline - piece.size * 0.95,
        width: piece.width + 2,
        height,
        fill: 'codeBackground',
      });
    }
    page.items.push({
      kind: 'text',
      x: cursor,
      y: baseline,
      text: piece.text,
      face: piece.face,
      size: piece.size,
      color: piece.color,
    });
    const thickness = Math.max(0.5, piece.size / 18);
    if (piece.link) {
      page.items.push({
        kind: 'line',
        x1: cursor,
        y1: baseline + piece.size * 0.12,
        x2: cursor + piece.width,
        y2: baseline + piece.size * 0.12,
        color: 'link',
        lineWidth: thickness,
      });
      page.items.push({
        kind: 'link',
        x: cursor,
        y: top,
        width: piece.width,
        height: line.height,
        url: piece.link,
      });
    }
    if (piece.strike) {
      page.items.push({
        kind: 'line',
        x1: cursor,
        y1: baseline - piece.size * 0.3,
        x2: cursor + piece.width,
        y2: baseline - piece.size * 0.3,
        color: piece.color,
        lineWidth: thickness,
      });
    }
    cursor += piece.width;
  }
}

/**
 * Places one measured line on a page with its top at `top`, the way the flow
 * places its own lines. For tools that lay out pages themselves.
 */
export function placeLine(page: LaidOutPage, line: Line, x: number, top: number): void {
  const baseline = top + (line.height - line.size) / 2 + line.size * 0.8;
  drawPieces(page, line, x, top, baseline);
}

/** Places lines one by one, avoiding a first or last line alone on a page where it can. */
function placeLines(flow: Flow, lines: Line[], x: number, width: number): void {
  const count = lines.length;
  for (let index = 0; index < count; index += 1) {
    const line = lines[index] as Line;
    const next = lines[index + 1];
    if (flow.hasContent && next && flow.room() >= line.height) {
      const pairFits = flow.room() >= line.height + next.height;
      const orphan = index === 0;
      const widow = index === count - 2 && index >= 2;
      // Moving the line costs a short page; it is still better than a line on its own.
      if (!pairFits && (orphan || widow) && line.height + next.height <= flow.contentHeight) {
        flow.newPage();
      }
    }
    flow.reserve(line.height);
    flow.drawLine(line, x, width);
  }
}

function paragraphGap(flow: Flow, depth: number): number {
  if (depth > 0) return flow.base * 0.35;
  return flow.base * (flow.setup.paragraphSpacing ?? 0.75);
}

type Context = { x: number; width: number; depth: number; listDepth: number };

function layoutHeading(flow: Flow, block: Extract<Block, { type: 'heading' }>, ctx: Context) {
  const size = flow.base * (HEADING_SCALE[block.level - 1] ?? 1);
  const prepared = prepareInlines(
    block.inlines,
    flow.style({ size, bold: true, lineHeight: Math.max(1.15, flow.setup.lineHeight - 0.15) }),
    flow.metrics,
    flow.noteMissing,
  );
  const lines = breakLines(prepared, ctx.width, flow.metrics);
  flow.gap(size * 0.9);
  // Keep the heading with at least two lines of what follows it.
  const height = lines.reduce((total, line) => total + line.height, 0);
  const follow = flow.base * flow.setup.lineHeight * 2 + flow.base * 0.4;
  if (flow.hasContent && flow.room() < height + follow && height + follow <= flow.contentHeight) {
    flow.newPage();
  }
  let first = true;
  for (const line of lines) {
    flow.reserve(line.height);
    if (first) {
      const title = plainText(block.inlines);
      if (title !== '') {
        flow.outline.push({
          title: title.slice(0, 200),
          level: block.level,
          page: flow.pages.length - 1,
          y: flow.y,
        });
      }
      first = false;
    }
    flow.drawLine(line, ctx.x, ctx.width);
  }
  flow.gap(size * 0.35);
}

function layoutParagraph(flow: Flow, block: Extract<Block, { type: 'paragraph' }>, ctx: Context) {
  const prepared = prepareInlines(block.inlines, flow.style(), flow.metrics, flow.noteMissing);
  // Spaces opening a line are indentation in plain text with its line breaks kept;
  // HTML's whitespace is already collapsed, so its lines never start with one.
  const lines = breakLines(prepared, ctx.width, flow.metrics, { preserveSpaces: true });
  flow.gap(paragraphGap(flow, ctx.listDepth));
  placeLines(flow, lines, ctx.x, ctx.width);
  flow.gap(paragraphGap(flow, ctx.listDepth));
}

function layoutCode(flow: Flow, block: Extract<Block, { type: 'code' }>, ctx: Context) {
  const pad = flow.base * CODE_PADDING;
  const prepared = prepareInlines(
    [{ text: block.text.replace(/\n+$/, '') }],
    flow.style({
      size: flow.base * 0.9,
      mono: true,
      monoWhole: true,
      lineHeight: Math.min(flow.setup.lineHeight, 1.35),
    }),
    flow.metrics,
    flow.noteMissing,
  );
  const lines = breakLines(prepared, ctx.width - pad * 2, flow.metrics, { preserveSpaces: true });
  flow.gap(paragraphGap(flow, ctx.listDepth));
  const first = lines[0];
  flow.reserve(pad + (first ? first.height : 0));
  // reserve() moved the cursor to where the box starts; the box opens there.
  const box = flow.open('code', ctx.x, ctx.width);
  flow.y += pad;
  for (const line of lines) {
    if (flow.y + line.height + pad > flow.bottom) flow.newPage();
    flow.drawLine(line, ctx.x + pad, ctx.width - pad * 2);
  }
  flow.y += pad;
  flow.close(box);
  flow.gap(paragraphGap(flow, ctx.listDepth));
}

function layoutQuote(flow: Flow, block: Extract<Block, { type: 'quote' }>, ctx: Context) {
  const indent = flow.base * QUOTE_INDENT;
  flow.gap(paragraphGap(flow, ctx.listDepth));
  flow.reserve(0);
  const bar = flow.open('quote', ctx.x, Math.max(1.5, flow.base * 0.2));
  const previous = flow.color;
  flow.color = 'muted';
  layoutBlocks(flow, block.blocks, {
    ...ctx,
    x: ctx.x + indent,
    width: Math.max(flow.base * 4, ctx.width - indent),
    depth: ctx.depth + 1,
  });
  flow.color = previous;
  flow.close(bar);
  flow.gap(paragraphGap(flow, ctx.listDepth));
}

function markerWidth(flow: Flow, text: string): number {
  const style = flow.style({ mono: false });
  const prepared = prepareInlines([{ text }], style, flow.metrics, flow.noteMissing);
  return naturalWidths(prepared).max;
}

function layoutList(flow: Flow, block: Extract<Block, { type: 'list' }>, ctx: Context) {
  const base = flow.base;
  const start = Number.isFinite(block.start) ? Math.trunc(block.start as number) : 1;
  const isTask = block.items.some((item) => item.checked !== undefined);
  let indent = base * 1.5;
  if (block.ordered) {
    const last = start + Math.max(0, block.items.length - 1);
    const widest = Math.max(markerWidth(flow, `${start}.`), markerWidth(flow, `${last}.`));
    indent = Math.max(indent, widest + base * 0.6);
  }
  if (isTask) indent = Math.max(indent, base * 1.7);
  indent = Math.min(indent, ctx.width / 3);
  const inner: Context = {
    x: ctx.x + indent,
    width: Math.max(base * 4, ctx.width - indent),
    depth: ctx.depth + 1,
    listDepth: ctx.listDepth + 1,
  };
  flow.gap(paragraphGap(flow, ctx.listDepth));
  block.items.forEach((item, index) => {
    const parent = flow.probe;
    const probe: Probe = { page: 0, baseline: 0, size: base, filled: false, item: 0 };
    flow.probe = probe;
    if (index > 0) flow.gap(base * 0.25);
    const blocks: Block[] =
      item.blocks.length > 0 ? item.blocks : [{ type: 'paragraph', inlines: [] }];
    layoutBlocks(flow, blocks, inner);
    flow.probe = parent;
    if (parent && !parent.filled && probe.filled) Object.assign(parent, probe);
    if (!probe.filled) return;
    const page = flow.pages[probe.page] as LaidOutPage;
    const right = ctx.x + indent - base * 0.5;
    const middle = probe.baseline - probe.size * 0.32;
    if (item.checked !== undefined) {
      const box = base * 0.75;
      const left = right - box;
      const topY = middle - box / 2;
      page.items.push({
        kind: 'rect',
        x: left,
        y: topY,
        width: box,
        height: box,
        stroke: 'ink',
        lineWidth: 0.75,
      });
      if (item.checked) {
        page.items.push(
          {
            kind: 'line',
            x1: left + box * 0.2,
            y1: topY + box * 0.55,
            x2: left + box * 0.42,
            y2: topY + box * 0.78,
            color: 'ink',
            lineWidth: 1.1,
          },
          {
            kind: 'line',
            x1: left + box * 0.42,
            y1: topY + box * 0.78,
            x2: left + box * 0.82,
            y2: topY + box * 0.22,
            color: 'ink',
            lineWidth: 1.1,
          },
        );
      }
    } else if (block.ordered) {
      const label = `${start + index}.`;
      const prepared = prepareInlines(
        [{ text: label }],
        flow.style({ size: probe.size, mono: false }),
        flow.metrics,
        flow.noteMissing,
      );
      const [line] = breakLines(prepared, Number.POSITIVE_INFINITY, flow.metrics);
      if (line) drawMarker(page, line, right - line.width, probe.baseline, probe.item);
    } else {
      const r = base * 0.17;
      const x = right - r;
      const level = ctx.listDepth % 3;
      if (level === 0) page.items.push({ kind: 'circle', x, y: middle, r, fill: flow.color });
      else if (level === 1)
        page.items.push({ kind: 'circle', x, y: middle, r, stroke: flow.color });
      else
        page.items.push({
          kind: 'rect',
          x: x - r,
          y: middle - r,
          width: r * 2,
          height: r * 2,
          fill: flow.color,
        });
    }
  });
  flow.gap(paragraphGap(flow, ctx.listDepth));
}

/** Draws a list number, placed among the page's items at `at`, ahead of the item's text. */
function drawMarker(page: LaidOutPage, line: Line, x: number, baseline: number, at: number) {
  let cursor = x;
  const marker: PlacedItem[] = [];
  for (const piece of line.pieces) {
    marker.push({
      kind: 'text',
      x: cursor,
      y: baseline,
      text: piece.text,
      face: piece.face,
      size: piece.size,
      color: piece.color,
    });
    cursor += piece.width;
  }
  page.items.splice(Math.min(at, page.items.length), 0, ...marker);
}

/** Column widths from content: each column's longest line where they fit, shared out where not. */
export function columnWidths(
  natural: readonly { min: number; max: number }[],
  available: number,
): number[] {
  const sumMin = natural.reduce((total, column) => total + column.min, 0);
  const sumMax = natural.reduce((total, column) => total + column.max, 0);
  if (natural.length === 0) return [];
  if (sumMax <= available) return natural.map((column) => column.max);
  if (sumMin >= available) {
    if (sumMin === 0) return natural.map(() => available / natural.length);
    return natural.map((column) => (column.min / sumMin) * available);
  }
  const share = (available - sumMin) / (sumMax - sumMin);
  return natural.map((column) => column.min + (column.max - column.min) * share);
}

function layoutTable(flow: Flow, block: Extract<Block, { type: 'table' }>, ctx: Context) {
  const base = flow.base;
  const pad = base * CELL_PADDING;
  const columns = Math.max(block.header.length, ...block.rows.map((row) => row.length), 0);
  if (columns === 0) return;
  const cellStyle = flow.style({ lineHeight: Math.min(flow.setup.lineHeight, 1.3) });
  const prepare = (row: readonly (readonly Inline[])[], header: boolean) =>
    Array.from({ length: columns }, (_, column) =>
      prepareInlines(
        row[column] ?? [],
        header ? { ...cellStyle, bold: true } : cellStyle,
        flow.metrics,
        flow.noteMissing,
      ),
    );
  const header = block.header.length > 0 ? prepare(block.header, true) : null;
  const rows = block.rows.map((row) => prepare(row, false));
  const natural = Array.from({ length: columns }, (_, column) => {
    let min = 0;
    let max = 0;
    for (const row of header ? [header, ...rows] : rows) {
      const widths = naturalWidths(row[column] as Prepared);
      min = Math.max(min, widths.min);
      max = Math.max(max, widths.max);
    }
    return { min: min + pad * 2, max: max + pad * 2 };
  });
  const widths = columnWidths(natural, ctx.width);
  const lefts: number[] = [];
  let x = ctx.x;
  for (const width of widths) {
    lefts.push(x);
    x += width;
  }
  const align = (column: number): Alignment => block.align?.[column] ?? 'left';
  const breakRow = (row: Prepared[]) =>
    row.map((cell, column) =>
      breakLines(cell, Math.max(1, (widths[column] as number) - pad * 2), flow.metrics),
    );
  const headerLines = header ? breakRow(header) : null;
  const rowHeight = (cells: Line[][]) =>
    Math.max(...cells.map((lines) => lines.reduce((total, line) => total + line.height, 0))) +
    pad * 2;
  const headerHeight = headerLines ? rowHeight(headerLines) : 0;

  const drawRow = (cells: Line[][], height: number, isHeader: boolean) => {
    const top = flow.y;
    cells.forEach((lines, column) => {
      const left = lefts[column] as number;
      const width = widths[column] as number;
      if (isHeader) {
        flow.page.back.push({
          kind: 'rect',
          x: left,
          y: top,
          width,
          height,
          fill: 'headerBackground',
        });
      }
      flow.page.items.push({
        kind: 'rect',
        x: left,
        y: top,
        width,
        height,
        stroke: 'border',
        lineWidth: 0.5,
      });
      flow.y = top + pad;
      for (const line of lines) flow.drawLine(line, left + pad, width - pad * 2, align(column));
    });
    flow.y = top + height;
  };

  const drawHeader = () => {
    if (headerLines) drawRow(headerLines, headerHeight, true);
  };

  flow.gap(paragraphGap(flow, ctx.listDepth));
  const firstLines = rows[0] ? breakRow(rows[0]) : null;
  const firstHeight = firstLines ? rowHeight(firstLines) : 0;
  const opening = headerHeight + Math.min(firstHeight, base * flow.setup.lineHeight + pad * 2);
  if (flow.hasContent && flow.room() < opening && opening <= flow.contentHeight) flow.newPage();
  flow.reserve(0);
  drawHeader();

  rows.forEach((row, index) => {
    const cells = index === 0 && firstLines ? firstLines : breakRow(row);
    const height = rowHeight(cells);
    if (flow.y + height <= flow.bottom) {
      drawRow(cells, height, false);
      return;
    }
    if (height <= flow.contentHeight - headerHeight) {
      flow.newPage();
      flow.hasContent = true;
      drawHeader();
      drawRow(cells, height, false);
      return;
    }
    // Taller than a page: split between lines, never through one.
    const heads = new Int32Array(cells.length);
    const hasRemaining = () => cells.some((lines, col) => heads[col]! < lines.length);
    while (hasRemaining()) {
      const room = flow.bottom - flow.y - pad * 2;
      const slice = cells.map((lines, col) => {
        const taken: Line[] = [];
        let used = 0;
        let head = heads[col]!;
        while (head < lines.length && used + (lines[head] as Line).height <= room) {
          const line = lines[head++] as Line;
          used += line.height;
          taken.push(line);
        }
        heads[col] = head;
        return taken;
      });
      if (slice.every((lines) => lines.length === 0)) {
        if (!flow.hasContent || flow.y <= flow.top + headerHeight + 0.01) {
          // Not even one line fits on an empty page: draw one anyway rather than loop.
          for (let column = 0; column < cells.length; column += 1) {
            const lines = cells[column] as Line[];
            const head = heads[column]!;
            if (head < lines.length) {
              (slice[column] as Line[]).push(lines[head] as Line);
              heads[column] = head + 1;
            }
          }
        } else {
          flow.newPage();
          flow.hasContent = true;
          drawHeader();
          continue;
        }
      }
      drawRow(slice, rowHeight(slice), false);
      if (hasRemaining()) {
        flow.newPage();
        flow.hasContent = true;
        drawHeader();
      }
    }
  });
  flow.gap(paragraphGap(flow, ctx.listDepth));
}

/** Display size of an image: its pixel size at 96 per inch, or the wanted width, within the column and page. */
export function imageSize(
  block: ImageBlock,
  maxWidth: number,
  maxHeight: number,
): { width: number; height: number } {
  const turned = (block.orientation ?? 1) >= 5;
  const pixelWidth = turned ? block.pixelHeight : block.pixelWidth;
  const pixelHeight = turned ? block.pixelWidth : block.pixelHeight;
  const ratio = pixelHeight / Math.max(1, pixelWidth);
  let width = Math.min(
    block.width && block.width > 0 ? block.width : pixelWidth * PX_TO_PT,
    maxWidth,
  );
  let height = width * ratio;
  if (height > maxHeight) {
    height = maxHeight;
    width = height / ratio;
  }
  return { width: Math.max(1, width), height: Math.max(1, height) };
}

function layoutImage(flow: Flow, block: ImageBlock, ctx: Context) {
  const { width, height } = imageSize(block, ctx.width, flow.contentHeight);
  flow.gap(paragraphGap(flow, ctx.listDepth));
  flow.reserve(height);
  if (flow.probe && !flow.probe.filled) {
    Object.assign(flow.probe, {
      page: flow.pages.length - 1,
      baseline: flow.y + flow.base,
      size: flow.base,
      filled: true,
      item: flow.page.items.length,
    });
  }
  flow.images.push(block);
  flow.page.items.push({
    kind: 'image',
    x: ctx.x,
    y: flow.y,
    width,
    height,
    image: flow.images.length - 1,
  });
  flow.y += height;
  flow.gap(paragraphGap(flow, ctx.listDepth));
}

function layoutRule(flow: Flow, ctx: Context) {
  flow.gap(flow.base);
  flow.reserve(1);
  flow.page.items.push({
    kind: 'line',
    x1: ctx.x,
    y1: flow.y,
    x2: ctx.x + ctx.width,
    y2: flow.y,
    color: 'rule',
    lineWidth: 0.75,
  });
  flow.y += 1;
  flow.gap(flow.base);
}

/** Guards against blocks nested deeper than anyone writes, which would exhaust the stack. */
const MAX_DEPTH = 40;

function layoutBlocks(
  flow: Flow,
  blocks: readonly Block[],
  ctx: Context,
  progress?: (done: number) => void,
) {
  if (ctx.depth > MAX_DEPTH) throw new ToolError(s.tooDeep);
  blocks.forEach((block, index) => {
    progress?.(index);
    switch (block.type) {
      case 'heading':
        layoutHeading(flow, block, ctx);
        break;
      case 'paragraph':
        layoutParagraph(flow, block, ctx);
        break;
      case 'code':
        layoutCode(flow, block, ctx);
        break;
      case 'quote':
        layoutQuote(flow, block, ctx);
        break;
      case 'list':
        layoutList(flow, block, ctx);
        break;
      case 'table':
        layoutTable(flow, block, ctx);
        break;
      case 'image':
        layoutImage(flow, block, ctx);
        break;
      case 'rule':
        layoutRule(flow, ctx);
        break;
      case 'pageBreak':
        if (flow.hasContent) flow.newPage();
        break;
    }
  });
}

/** Header and footer text with the page tokens filled in. */
export function pageText(template: string, page: number, pages: number): string {
  return template.split(PAGE_TOKEN).join(String(page)).split(PAGES_TOKEN).join(String(pages));
}

function layoutMargins(flow: Flow) {
  const { setup } = flow;
  const size = Math.max(6, setup.fontSize * 0.8);
  const width = setup.width - setup.margins.left - setup.margins.right;
  const total = flow.pages.length;
  const place = (template: string | undefined, page: LaidOutPage, number: number, top: boolean) => {
    if (!template || template.trim() === '') return;
    const text = pageText(template, number, total).replace(/\n/g, ' ');
    const prepared = prepareInlines(
      [{ text }],
      { size, lineHeight: 1.2, color: 'muted' },
      flow.metrics,
      flow.noteMissing,
    );
    const [line] = breakLines(prepared, width, flow.metrics);
    if (!line) return;
    const middle = top ? setup.margins.top / 2 : setup.height - setup.margins.bottom / 2;
    const baseline = middle + size * 0.35;
    drawPieces(
      page,
      line,
      setup.margins.left + alignOffset(line, width, 'center'),
      baseline - size,
      baseline,
    );
  };
  flow.pages.forEach((page, index) => {
    place(setup.header, page, index + 1, true);
    place(setup.footer, page, index + 1, false);
  });
}

/** Checks a page setup leaves room to write in. */
export function checkSetup(setup: PageSetup): void {
  const { width, height, margins, fontSize, lineHeight } = setup;
  const values = [width, height, margins.top, margins.right, margins.bottom, margins.left];
  if (values.some((value) => !Number.isFinite(value) || value < 0) || width <= 0 || height <= 0) {
    throw new ToolError(s.badPage);
  }
  if (!(fontSize > 0 && fontSize <= 200) || !(lineHeight >= 0.8 && lineHeight <= 4)) {
    throw new ToolError(s.badText);
  }
  const contentWidth = width - margins.left - margins.right;
  const contentHeight = height - margins.top - margins.bottom;
  if (contentWidth < fontSize * 6 || contentHeight < fontSize * lineHeight * 4) {
    throw new ToolError(s.marginsTooLarge);
  }
}

/** Lays the blocks out on pages. Pure; throws ToolError for a setup with no room or too many pages. */
export function layoutDocument(
  blocks: readonly Block[],
  setup: PageSetup,
  metrics: FontMetrics,
  options: LayoutOptions = {},
): Layout {
  checkSetup(setup);
  const flow = new Flow(setup, metrics, options.maxPages ?? MAX_PAGES);
  const ctx: Context = {
    x: setup.margins.left,
    width: setup.width - setup.margins.left - setup.margins.right,
    depth: 0,
    listDepth: 0,
  };
  const total = Math.max(1, blocks.length);
  layoutBlocks(flow, blocks, ctx, (done) => {
    if (done % 50 === 0) {
      throwIfAborted(options.signal);
      options.onProgress?.(done / total);
    }
  });
  // A page break at the very end (a text file ending in a form feed) leaves nothing to start.
  if (flow.pages.length > 1 && !flow.hasContent) flow.pages.pop();
  layoutMargins(flow);
  options.onProgress?.(1);
  return { pages: flow.pages, outline: flow.outline, images: flow.images, missing: flow.missing };
}
