/**
 * PDF imposition engine: lays the pages of one PDF out on new, larger or
 * shared sheets (n-up, booklets, tiling). Callers decide which page goes in
 * which cell of which sheet; this engine does the geometry and the drawing.
 * See README.md.
 *
 * pdf-lib is imported inside the functions that need it.
 */
import type { PDFDocument, PDFEmbeddedPage, PDFPage } from 'pdf-lib';
import { normalizeRotation } from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** Width and height in points (1/72 inch). */
export type Size = { width: number; height: number };

/** A rectangle on a sheet, from its bottom-left corner, in points. */
export type Cell = { x: number; y: number; width: number; height: number };

/** Paper sizes in points, portrait. */
export const PAPER_SIZES = {
  a3: { width: 841.89, height: 1190.55 },
  a4: { width: 595.28, height: 841.89 },
  a5: { width: 419.53, height: 595.28 },
  letter: { width: 612, height: 792 },
  legal: { width: 612, height: 1008 },
  tabloid: { width: 792, height: 1224 },
} as const satisfies Record<string, Size>;
export type PaperSize = keyof typeof PAPER_SIZES;

/** A size turned so its long side runs the requested way. */
export function orient(size: Size, orientation: 'portrait' | 'landscape'): Size {
  const long = Math.max(size.width, size.height);
  const short = Math.min(size.width, size.height);
  return orientation === 'portrait'
    ? { width: short, height: long }
    : { width: long, height: short };
}

/** Largest margin or gap, in points (100 mm). */
export const MAX_SPACING = (100 * 72) / 25.4;

/**
 * The order cells are filled in: `across` fills each row left to right, top row
 * first; `down` fills each column top to bottom, left column first. The `-rtl`
 * forms start from the right, for documents read right to left.
 */
export type ReadingOrder = 'across' | 'down' | 'across-rtl' | 'down-rtl';

/**
 * Divides a sheet into `columns` by `rows` equal cells inside `margin`, with
 * `gap` between neighbours, listed in the order they are filled.
 */
export function gridCells(
  sheet: Size,
  columns: number,
  rows: number,
  options: { margin?: number; gap?: number; order?: ReadingOrder } = {},
): Cell[] {
  const { margin = 0, gap = 0, order = 'across' } = options;
  if (!(margin >= 0 && margin <= MAX_SPACING && gap >= 0 && gap <= MAX_SPACING)) {
    throw new ToolError(s.badSpacing);
  }
  const width = (sheet.width - 2 * margin - (columns - 1) * gap) / columns;
  const height = (sheet.height - 2 * margin - (rows - 1) * gap) / rows;
  if (!(width >= 1 && height >= 1)) throw new ToolError(s.noRoom, { detail: s.noRoomDetail });

  const rtl = order.endsWith('-rtl');
  const cell = (column: number, row: number): Cell => {
    const fromLeft = rtl ? columns - 1 - column : column;
    return {
      x: margin + fromLeft * (width + gap),
      y: sheet.height - margin - height - row * (height + gap),
      width,
      height,
    };
  };
  const cells: Cell[] = [];
  if (order.startsWith('down')) {
    for (let column = 0; column < columns; column += 1) {
      for (let row = 0; row < rows; row += 1) cells.push(cell(column, row));
    }
  } else {
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) cells.push(cell(column, row));
    }
  }
  return cells;
}

/** The largest scale at which `page` fits in `cell`, and where it sits centred there. */
export function fitInCell(page: Size, cell: Cell): { x: number; y: number; scale: number } {
  const scale = Math.min(cell.width / page.width, cell.height / page.height);
  return {
    x: cell.x + (cell.width - page.width * scale) / 2,
    y: cell.y + (cell.height - page.height * scale) / 2,
    scale,
  };
}

/**
 * How to draw a page of `width` by `height` (unturned) that its file displays
 * turned clockwise by `rotation`, so that it shows the same way with its
 * displayed bottom-left corner at (`x`, `y`): the point to draw from and the
 * angle, counter-clockwise in degrees, to draw at.
 */
export function placeTurned(
  rotation: number,
  width: number,
  height: number,
  scale: number,
  x: number,
  y: number,
): { x: number; y: number; angle: number } {
  switch (normalizeRotation(rotation)) {
    case 90:
      return { x, y: y + width * scale, angle: -90 };
    case 180:
      return { x: x + width * scale, y: y + height * scale, angle: 180 };
    case 270:
      return { x: x + height * scale, y, angle: 90 };
    default:
      return { x, y, angle: 0 };
  }
}

type Visible = { left: number; bottom: number; right: number; top: number; rotation: number };

/** The part of a page a reader shows: its crop box, kept inside its media box. */
function visibleArea(page: PDFPage): Visible {
  const media = page.getMediaBox();
  const crop = page.getCropBox();
  let left = Math.max(media.x, crop.x);
  let bottom = Math.max(media.y, crop.y);
  let right = Math.min(media.x + media.width, crop.x + crop.width);
  let top = Math.min(media.y + media.height, crop.y + crop.height);
  if (!(right - left > 0 && top - bottom > 0)) {
    ({ x: left, y: bottom } = media);
    right = media.x + media.width;
    top = media.y + media.height;
  }
  return { left, bottom, right, top, rotation: normalizeRotation(page.getRotation().angle) };
}

/** Each page's displayed size: its visible area, turned as the file says. */
export function displayedSizes(document: PDFDocument): Size[] {
  return document.getPages().map((page) => {
    const { left, bottom, right, top, rotation } = visibleArea(page);
    const size = { width: right - left, height: top - bottom };
    return rotation % 180 === 0 ? size : { width: size.height, height: size.width };
  });
}

/** One cell of a sheet and the zero-based source page for it, or null to leave it blank. */
export type Slot = { page: number | null; cell: Cell };
export type Sheet = Size & { slots: Slot[] };

/**
 * Builds a new document with one page per sheet, drawing each slot's source
 * page scaled to fit its cell, centred, and upright as the source displays it.
 * A page may be used any number of times. Pages are placed as vector content:
 * text stays text, nothing is rasterised. Links and form fields do not come
 * along, because they belong to the old page's frame.
 */
export async function imposePages(
  source: PDFDocument,
  sheets: readonly Sheet[],
  options: {
    /** Draw a thin frame around each placed page. */
    border?: boolean;
    signal?: AbortSignal;
    onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<PDFDocument> {
  const { PDFDocument, degrees, grayscale } = await import('pdf-lib');
  const target = await PDFDocument.create({ updateMetadata: false });
  const pages = source.getPages();

  const used = new Set<number>();
  for (const sheet of sheets) {
    for (const { page } of sheet.slots) {
      if (page === null) continue;
      if (!Number.isInteger(page) || !pages[page]) {
        throw new RangeError(`Page index ${page} is outside the document.`);
      }
      used.add(page);
    }
  }

  // A page with no content stream is blank; pdf-lib cannot embed one, and needs not.
  // All pages go in one call: each call copies the resources the pages share
  // (fonts, logos) afresh, so splitting it would store them several times.
  options.signal?.throwIfAborted();
  const areas = new Map<number, Visible>();
  const embedded = new Map<number, PDFEmbeddedPage>();
  const toEmbed = [...used].sort((a, b) => a - b);
  for (const index of toEmbed) areas.set(index, visibleArea(pages[index] as PDFPage));
  const drawable = toEmbed.filter((index) => pages[index]?.node.Contents() !== undefined);
  if (drawable.length > 0) {
    const result = await target.embedPages(
      drawable.map((index) => pages[index] as PDFPage),
      drawable.map((index) => areas.get(index) as Visible),
    );
    for (const [at, index] of drawable.entries()) {
      const page = result[at];
      if (page) embedded.set(index, page);
    }
  }

  for (const [done, sheet] of sheets.entries()) {
    options.signal?.throwIfAborted();
    const output = target.addPage([sheet.width, sheet.height]);
    for (const { page, cell } of sheet.slots) {
      if (page === null) continue;
      const area = areas.get(page) as Visible;
      const width = area.right - area.left;
      const height = area.top - area.bottom;
      const turned = area.rotation % 180 !== 0;
      const shown = turned ? { width: height, height: width } : { width, height };
      const fit = fitInCell(shown, cell);
      const form = embedded.get(page);
      if (form) {
        const at = placeTurned(area.rotation, width, height, fit.scale, fit.x, fit.y);
        output.drawPage(form, {
          x: at.x,
          y: at.y,
          xScale: fit.scale,
          yScale: fit.scale,
          rotate: degrees(at.angle),
        });
      }
      if (options.border) {
        output.drawRectangle({
          x: fit.x,
          y: fit.y,
          width: shown.width * fit.scale,
          height: shown.height * fit.scale,
          borderColor: grayscale(0.6),
          borderWidth: 0.5,
        });
      }
    }
    options.onProgress?.(done + 1, sheets.length);
  }

  const title = source.getTitle();
  const author = source.getAuthor();
  const subject = source.getSubject();
  if (title !== undefined) target.setTitle(title);
  if (author !== undefined) target.setAuthor(author);
  if (subject !== undefined) target.setSubject(subject);
  return target;
}
