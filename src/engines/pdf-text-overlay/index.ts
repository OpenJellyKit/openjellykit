/**
 * PDF stamping engine: draws lines of text (page numbers, dates, headers,
 * footers, watermarks) onto the pages of an open pdf-lib document, upright as
 * each page is displayed and on top of its content. See README.md.
 *
 * Text a standard PDF font can draw is written as real, selectable text.
 * Anything else (Cyrillic, Greek, CJK, Arabic, emoji…) is drawn by a
 * `Rasterizer` and embedded as an image, so every script works without a font
 * file. pdf-lib is imported inside the functions that need it.
 */
import type { PDFDocument, PDFFont, PDFImage, PDFPage } from 'pdf-lib';
import { normalizeRotation } from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import {
  along,
  boundsOf,
  placeAround,
  placeAt,
  tileCenters,
  tileCount,
  toPageSpace,
  viewSize,
  type Anchor,
  type LineBox,
  type Placement,
} from './geometry';
import { s } from './strings';
import { cleanStampText, nonStandardCharacters, splitRuns } from './text';

export { ANCHORS, placeAt, tileCenters, toPageSpace, viewSize } from './geometry';
export type { Anchor, Box, LineBox, Placement, Size } from './geometry';
export {
  DATE_FORMATS,
  cleanStampText,
  expandTokens,
  formatCalendarDate,
  isStandardText,
  localCalendarDate,
  nonStandardCharacters,
  parseCalendarDate,
  splitRuns,
} from './text';
export type { CalendarDate, DateFormat, TextRun } from './text';
export { rasterizeWithCanvas } from './raster';
export {
  MAX_STRETCH,
  MIN_STRETCH,
  fitWord,
  invisibleText,
  isolatePageContent,
  writeInvisibleText,
} from './invisible';
export type { InvisibleReport, InvisibleWord } from './invisible';

/** Copies drawn on one page by a tiled stamp, at most. */
export const MAX_TILES = 600;
const MM = 72 / 25.4;

/** Millimetres to points. */
export function mmToPoints(mm: number): number {
  return mm * MM;
}

export type StampStyle = {
  /** Text size in points. */
  fontSize: number;
  /** `#rrggbb`. */
  color: string;
  /** 0 (invisible) to 1 (solid). Default 1. */
  opacity?: number;
  bold?: boolean;
};

export type Stamp = StampStyle & {
  text: string;
  /** Where on the page, as it is displayed. Ignored when `tile` is set. */
  anchor: Anchor;
  /** Distance from the edges the stamp touches, in points. */
  margin: number;
  /** Counterclockwise turn in degrees, about the stamp's centre. Default 0. */
  angle?: number;
  /** Repeat the stamp over the whole page, `gap` points apart. */
  tile?: { gap: number };
  /**
   * Shrink the text (never enlarge it) until the stamp fits inside the margins
   * of each page, so one setting suits A4, letter and small pages alike.
   * Not used with `tile`.
   */
  fit?: boolean;
};

/** An image of a run of text, sized in points, with its baseline `descent` above the bottom. */
export type RasterRun = { png: Uint8Array; width: number; ascent: number; descent: number };
export type Rasterizer = (
  text: string,
  style: Required<Omit<StampStyle, 'opacity'>>,
) => Promise<RasterRun>;

export type StampOptions = {
  /** Draws text a standard font cannot. Without one, such text is an error naming the characters. */
  rasterize?: Rasterizer;
  signal?: AbortSignal;
  /** Called after each page with the number done and the number to do. */
  onProgress?: (done: number, total: number) => void;
};

export type StampReport = {
  /** Pages that received at least one stamp. */
  pages: number;
  /** Distinct runs of text drawn as images rather than as text. */
  imageRuns: number;
};

type MeasuredRun =
  | { kind: 'font'; text: string; font: PDFFont; width: number }
  | { kind: 'image'; image: PDFImage; width: number; ascent: number; descent: number };
type MeasuredLine = { runs: MeasuredRun[]; box: LineBox; size: number };

/** `#rrggbb` to pdf-lib's 0-1 channels. */
export function parseHexColor(value: string): { r: number; g: number; b: number } {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value.trim());
  if (!match) throw new ToolError(s.badColor(value));
  const channel = (hex: string | undefined) => Number.parseInt(hex ?? '0', 16) / 255;
  return { r: channel(match[1]), g: channel(match[2]), b: channel(match[3]) };
}

/**
 * Puts everything already on the page inside a saved graphics state, so a
 * content stream that changes the coordinate system and never restores it
 * cannot move or scale what is drawn after it.
 */
async function isolateExistingContent(document: PDFDocument, page: PDFPage): Promise<void> {
  const { PDFContentStream, popGraphicsState, pushGraphicsState } = await import('pdf-lib');
  page.node.normalize();
  const start = document.context.register(
    PDFContentStream.of(document.context.obj({}), [pushGraphicsState()]),
  );
  const end = document.context.register(
    PDFContentStream.of(document.context.obj({}), [popGraphicsState()]),
  );
  page.node.wrapContentStreams(start, end);
}

/**
 * Draws stamps on pages of `document`, in place. `pages` are zero-based
 * indices; `stampsFor(index)` gives that page's stamps (text already filled
 * in). Empty text is skipped. Returns how many pages were stamped.
 */
export async function stampPages(
  document: PDFDocument,
  pages: readonly number[],
  stampsFor: (index: number) => readonly Stamp[],
  options: StampOptions = {},
): Promise<StampReport> {
  const { StandardFonts, degrees, rgb } = await import('pdf-lib');
  const { signal, rasterize, onProgress } = options;
  signal?.throwIfAborted();

  const fonts = new Map<boolean, Promise<PDFFont>>();
  const fontFor = (bold: boolean): Promise<PDFFont> => {
    let font = fonts.get(bold);
    if (!font) {
      font = document.embedFont(bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica);
      fonts.set(bold, font);
    }
    return font;
  };
  const images = new Map<string, Promise<RasterRun & { image: PDFImage }>>();
  const imageFor = (
    draw: Rasterizer,
    text: string,
    style: Required<Omit<StampStyle, 'opacity'>>,
  ) => {
    const key = JSON.stringify([text, style.fontSize, style.bold, style.color]);
    let entry = images.get(key);
    if (!entry) {
      entry = (async () => {
        let run: RasterRun;
        try {
          run = await draw(text, style);
        } catch (cause) {
          if (cause instanceof ToolError) throw cause;
          const characters = nonStandardCharacters(text).slice(0, 8).join(' ');
          throw new ToolError(s.cannotDraw(characters), { detail: s.cannotDrawHelp, cause });
        }
        return { ...run, image: await document.embedPng(run.png) };
      })();
      images.set(key, entry);
    }
    return entry;
  };

  const measure = async (stamp: Stamp, text: string, size: number): Promise<MeasuredLine> => {
    const bold = stamp.bold ?? false;
    const font = await fontFor(bold);
    const fontAscent = font.heightAtSize(size, { descender: false });
    const fontDescent = font.heightAtSize(size) - fontAscent;
    const runs: MeasuredRun[] = [];
    const box: LineBox = { width: 0, ascent: fontAscent, descent: fontDescent };
    const parts = splitRuns(text);
    if (!rasterize && parts.some((run) => !run.standard)) {
      throw new ToolError(s.cannotDraw(nonStandardCharacters(text).slice(0, 8).join(' ')));
    }
    for (const run of parts) {
      if (run.standard) {
        const width = font.widthOfTextAtSize(run.text, size);
        runs.push({ kind: 'font', text: run.text, font, width });
        box.width += width;
      } else if (rasterize) {
        const drawn = await imageFor(rasterize, run.text, {
          fontSize: size,
          bold,
          color: stamp.color,
        });
        runs.push({ kind: 'image', ...drawn });
        box.width += drawn.width;
        box.ascent = Math.max(box.ascent, drawn.ascent);
        box.descent = Math.max(box.descent, drawn.descent);
      }
    }
    return { runs, box, size };
  };

  const draw = (page: PDFPage, line: MeasuredLine, at: Placement, stamp: Stamp) => {
    const color = parseHexColor(stamp.color);
    const opacity = Math.min(1, Math.max(0, stamp.opacity ?? 1));
    const rotate = degrees(at.angle);
    let advance = 0;
    for (const run of line.runs) {
      if (run.kind === 'font') {
        const origin = along(at, at.angle, advance);
        page.drawText(run.text, {
          x: origin.x,
          y: origin.y,
          size: line.size,
          font: run.font,
          color: rgb(color.r, color.g, color.b),
          opacity,
          rotate,
        });
      } else {
        const corner = along(at, at.angle, advance, -run.descent);
        page.drawImage(run.image, {
          x: corner.x,
          y: corner.y,
          width: run.width,
          height: run.ascent + run.descent,
          opacity,
          rotate,
        });
      }
      advance += run.width;
    }
  };

  let stamped = 0;
  for (const [position, index] of pages.entries()) {
    signal?.throwIfAborted();
    const page = document.getPage(index);
    const work: { stamp: Stamp; text: string }[] = [];
    for (const stamp of stampsFor(index)) {
      if (!(Number.isFinite(stamp.fontSize) && stamp.fontSize > 0)) throw new ToolError(s.badSize);
      parseHexColor(stamp.color);
      const text = cleanStampText(stamp.text);
      if (text) work.push({ stamp, text });
    }
    if (work.length > 0) {
      const crop = page.getCropBox();
      const rotation = normalizeRotation(page.getRotation().angle);
      const view = viewSize(crop, rotation);
      const placed: { line: MeasuredLine; at: Placement; stamp: Stamp }[] = [];
      for (const { stamp, text } of work) {
        const angle = stamp.angle ?? 0;
        let line = await measure(stamp, text, stamp.fontSize);
        if (stamp.fit && !stamp.tile) {
          const bounds = boundsOf(line.box, angle);
          const scale = Math.min(
            (view.width - 2 * stamp.margin) / bounds.width,
            (view.height - 2 * stamp.margin) / bounds.height,
          );
          if (scale < 1) {
            // Floored to a hundredth of a point so the shrunk line never overshoots by rounding.
            const size = Math.max(1, Math.floor(stamp.fontSize * scale * 100) / 100);
            line = await measure(stamp, text, size);
          }
        }
        if (stamp.tile) {
          const bounds = boundsOf(line.box, angle);
          const gap = Math.max(0, stamp.tile.gap);
          const estimate = tileCount(view, bounds, gap);
          if (estimate > MAX_TILES) {
            throw new ToolError(s.tooManyCopies(estimate), { detail: s.tooManyCopiesHelp });
          }
          for (const center of tileCenters(view, bounds, gap)) {
            placed.push({ line, stamp, at: placeAround(center, line.box, angle) });
          }
        } else {
          placed.push({
            line,
            stamp,
            at: placeAt(view, line.box, stamp.anchor, stamp.margin, angle),
          });
        }
      }
      await isolateExistingContent(document, page);
      for (const { line, at, stamp } of placed)
        draw(page, line, toPageSpace(at, crop, rotation), stamp);
      stamped += 1;
    }
    onProgress?.(position + 1, pages.length);
    // pdf-lib works on this thread; yielding now and then keeps Cancel clickable.
    if (position % 8 === 7) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return { pages: stamped, imageRuns: images.size };
}
