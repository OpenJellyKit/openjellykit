/**
 * PDF stamp engine: writes a line of text onto chosen pages (page numbers,
 * Bates numbers, headers, footers, dates). See README.md.
 *
 * Text the standard PDF fonts can draw (Latin-1 letters, digits and common
 * punctuation) is written as real, selectable text. Anything else is drawn by a
 * rasterizer the caller passes in (the browser's canvas in practice) and
 * placed as an image, so every script the browser can display works.
 *
 * pdf-lib is imported inside the functions that need it.
 */
import type { PDFDocument, PDFFont, PDFImage, PDFPage } from 'pdf-lib';
import { normalizeRotation } from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';
import type { RasterText, Rgb, StampFont, StampStyle, TextRasterizer } from './types';

export { canvasTextRasterizer } from './raster';
export type { RasterText, Rgb, StampFont, StampStyle, TextRasterizer } from './types';

export const STAMP_POSITIONS = [
  'top-left',
  'top-center',
  'top-right',
  'middle-left',
  'middle-center',
  'middle-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
] as const;
export type StampPosition = (typeof STAMP_POSITIONS)[number];

/** Smallest and largest text size, in points. */
export const MIN_SIZE = 4;
export const MAX_SIZE = 200;
/** Largest margin, in points (200 mm). */
export const MAX_MARGIN = (200 * 72) / 25.4;

/** Millimetres to PDF points. */
export function mmToPt(mm: number): number {
  return (mm * 72) / 25.4;
}

/** "#1a2b3c" (or "1A2B3C", or "#abc") to channels from 0 to 1. */
export function parseHexColor(value: string): Rgb {
  const hex = value.trim().replace(/^#/, '');
  const full = /^[0-9a-f]{3}$/i.test(hex) ? hex.replace(/./g, (digit) => digit + digit) : hex;
  if (!/^[0-9a-f]{6}$/i.test(full)) throw new ToolError(s.badColor(value));
  const channel = (at: number) => parseInt(full.slice(at, at + 2), 16) / 255;
  return { r: channel(0), g: channel(2), b: channel(4) };
}

// Code points of WinAnsiEncoding outside Latin-1, which Helvetica, Times and
// Courier all carry.
const WIN_ANSI_EXTRA = new Set(
  [...'€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ'].map((char) => char.codePointAt(0) ?? 0),
);

/** True when the standard PDF fonts can draw this text as it is. */
export function isStandardFontText(text: string): boolean {
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    const latin = (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff);
    if (!latin && !WIN_ANSI_EXTRA.has(code)) return false;
  }
  return true;
}

export type TextRun = { text: string; kind: 'font' | 'image' };

const RTL = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;

/**
 * Splits a line into runs the standard fonts can draw and runs that must be
 * drawn as an image. A character keeps its combining marks. Text with any
 * right-to-left script is one image run, so the browser orders it correctly.
 * Line breaks and control characters become spaces.
 */
export function splitRuns(text: string): TextRun[] {
  const line = text.normalize('NFC').replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ');
  if (line === '') return [];
  if (RTL.test(line)) return [{ text: line, kind: 'image' }];
  const runs: TextRun[] = [];
  for (const cluster of line.match(/\P{M}\p{M}*|\p{M}+/gu) ?? []) {
    const kind = isStandardFontText(cluster) ? 'font' : 'image';
    const last = runs[runs.length - 1];
    if (last?.kind === kind) last.text += cluster;
    else runs.push({ text: cluster, kind });
  }
  return runs;
}

/** The visible area of a page (its crop box) and how it is turned for display. */
export type PageBox = { x: number; y: number; width: number; height: number; rotation: number };

/** Width and height of a page as it is displayed, after its rotation. */
export function displaySize(box: PageBox): { width: number; height: number } {
  const turned = normalizeRotation(box.rotation) % 180 !== 0;
  return turned
    ? { width: box.height, height: box.width }
    : { width: box.width, height: box.height };
}

/**
 * Where a box of `width` by `height` goes on a displayed page of `page` size:
 * its bottom-left corner, measured from the displayed bottom-left corner.
 * `margin` is kept from the edges the position names.
 */
export function anchorBox(
  page: { width: number; height: number },
  box: { width: number; height: number },
  position: StampPosition,
  margin: number,
): { u: number; v: number } {
  const [vertical, horizontal] = position.split('-');
  const u =
    horizontal === 'left'
      ? margin
      : horizontal === 'right'
        ? page.width - margin - box.width
        : (page.width - box.width) / 2;
  const v =
    vertical === 'bottom'
      ? margin
      : vertical === 'top'
        ? page.height - margin - box.height
        : (page.height - box.height) / 2;
  return { u, v };
}

/**
 * A point on the displayed page (`u` across, `v` up, from its displayed
 * bottom-left corner) in the page's own coordinates, and the angle, counter-
 * clockwise, that makes text drawn there read upright when displayed.
 */
export function toPageSpace(
  box: PageBox,
  u: number,
  v: number,
): { x: number; y: number; angle: number } {
  const angle = normalizeRotation(box.rotation);
  switch (angle) {
    case 90:
      return { x: box.x + box.width - v, y: box.y + u, angle };
    case 180:
      return { x: box.x + box.width - u, y: box.y + box.height - v, angle };
    case 270:
      return { x: box.x + v, y: box.y + box.height - u, angle };
    default:
      return { x: box.x + u, y: box.y + v, angle: 0 };
  }
}

export type Stamp = StampStyle & {
  /** Zero-based page index. */
  index: number;
  text: string;
  position: StampPosition;
  /** Distance from the named edges, in points. */
  margin: number;
};

export type StampResult = {
  /** Pages that received a stamp. */
  pages: number;
  /** Runs of text placed as images because the standard fonts lack their characters. */
  imageRuns: number;
};

function checkStyle(stamp: Stamp): void {
  if (!(stamp.size >= MIN_SIZE && stamp.size <= MAX_SIZE)) throw new ToolError(s.badSize);
  if (!(stamp.margin >= 0 && stamp.margin <= MAX_MARGIN)) throw new ToolError(s.badMargin);
}

/** Puts the page's existing content inside q … Q, so a stamp starts from a clean state. */
async function isolateContent(document: PDFDocument, page: PDFPage): Promise<void> {
  const { PDFArray, PDFName, PDFRef, pushGraphicsState, popGraphicsState } =
    await import('pdf-lib');
  const node = page.node;
  // A contents array shared with another page would carry this page's stamp
  // onto it, so the page gets its own copy first.
  const raw = node.get(PDFName.of(code`Contents`));
  if (raw instanceof PDFRef) {
    const contents = document.context.lookup(raw);
    if (contents instanceof PDFArray) node.set(PDFName.of(code`Contents`), contents.clone());
  }
  node.normalize();
  const start = document.context.register(document.context.contentStream([pushGraphicsState()]));
  const end = document.context.register(document.context.contentStream([popGraphicsState()]));
  node.wrapContentStreams(start, end);
  // pdf-lib keeps appending to the stream it last drew into; if that stream is
  // now inside the wrapper, the stamp would be too, so it must start a new one.
  (page as unknown as { contentStream?: unknown }).contentStream = undefined;
}

/**
 * Writes each stamp's text on its page, in place. Pages keep everything they
 * had; the stamp is drawn over their content. Turned pages are stamped so the
 * text reads upright where the page is displayed.
 *
 * Characters outside the standard fonts need `rasterize`; without it they are
 * refused with a ToolError. Images are made once per distinct run and style.
 */
export async function stampPages(
  document: PDFDocument,
  stamps: readonly Stamp[],
  options: {
    rasterize?: TextRasterizer;
    signal?: AbortSignal;
    onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<StampResult> {
  const { StandardFonts, degrees, rgb } = await import('pdf-lib');
  const FONT_NAMES: Record<StampFont, string> = {
    sans: StandardFonts.Helvetica,
    serif: StandardFonts.TimesRoman,
    mono: StandardFonts.Courier,
  };
  const fonts = new Map<StampFont, PDFFont>();
  const images = new Map<string, Promise<{ image: PDFImage; raster: RasterText }>>();
  const isolated = new Set<PDFPage>();
  const pages = document.getPages();
  let imageRuns = 0;

  const fontFor = async (font: StampFont): Promise<PDFFont> => {
    let embedded = fonts.get(font);
    if (!embedded) {
      embedded = await document.embedFont(FONT_NAMES[font]);
      fonts.set(font, embedded);
    }
    return embedded;
  };
  const imageFor = (text: string, style: StampStyle) => {
    const key = JSON.stringify([text, style.size, style.font, style.color]);
    let entry = images.get(key);
    if (!entry) {
      const { rasterize } = options;
      if (!rasterize) throw new ToolError(s.needsDrawing, { detail: s.needsDrawingDetail });
      entry = rasterize(text, style).then(async (raster) => ({
        raster,
        image: await document.embedPng(raster.png),
      }));
      images.set(key, entry);
    }
    return entry;
  };

  for (const [done, stamp] of stamps.entries()) {
    options.signal?.throwIfAborted();
    checkStyle(stamp);
    const page = pages[stamp.index];
    if (!page) throw new RangeError(`Page index ${stamp.index} is outside the document.`);
    const runs = splitRuns(stamp.text);
    if (runs.length > 0) await drawStamp(page, stamp, runs);
    options.onProgress?.(done + 1, stamps.length);
  }
  return { pages: isolated.size, imageRuns };

  async function drawStamp(page: PDFPage, stamp: Stamp, runs: TextRun[]): Promise<void> {
    const font = await fontFor(stamp.font);
    const fontAscent = font.heightAtSize(stamp.size, { descender: false });
    const fontDescent = font.heightAtSize(stamp.size) - fontAscent;
    const measured = [];
    for (const run of runs) {
      if (run.kind === 'font') {
        measured.push({ run, width: font.widthOfTextAtSize(run.text, stamp.size) });
      } else {
        const drawn = await imageFor(run.text, stamp);
        imageRuns += 1;
        measured.push({ run, width: drawn.raster.width, drawn });
      }
    }
    const ascent = Math.max(fontAscent, ...measured.map((m) => m.drawn?.raster.ascent ?? 0));
    const descent = Math.max(fontDescent, ...measured.map((m) => m.drawn?.raster.descent ?? 0));
    const width = measured.reduce((sum, m) => sum + m.width, 0);

    const crop = page.getCropBox();
    const box: PageBox = { ...crop, rotation: page.getRotation().angle };
    const { u, v } = anchorBox(
      displaySize(box),
      { width, height: ascent + descent },
      stamp.position,
      stamp.margin,
    );

    if (!isolated.has(page)) {
      await isolateContent(document, page);
      isolated.add(page);
    }
    const color = rgb(stamp.color.r, stamp.color.g, stamp.color.b);
    let offset = 0;
    for (const { run, width: runWidth, drawn } of measured) {
      if (drawn) {
        const at = toPageSpace(box, u + offset, v + descent - drawn.raster.descent);
        page.drawImage(drawn.image, {
          x: at.x,
          y: at.y,
          width: drawn.raster.width,
          height: drawn.raster.height,
          rotate: degrees(at.angle),
        });
      } else {
        const at = toPageSpace(box, u + offset, v + descent);
        page.drawText(run.text, {
          x: at.x,
          y: at.y,
          size: stamp.size,
          font,
          color,
          rotate: degrees(at.angle),
        });
      }
      offset += runWidth;
    }
  }
}
