import {
  checkLength,
  checkPageSize,
  displayedSize,
  insetBox,
  readGeometry,
  setCropBox,
  toPoints,
  unrotateSides,
  type Box,
  type PageGeometry,
  type Sides,
} from '@/engines/pdf-page-geometry';
import { openPdf, pdfFileName, savePdf } from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

/** The longest side, in pixels, a page is rendered at to look for content. */
export const SCAN_SIDE = 1000;

const NO_TRIM: Sides = { top: 0, right: 0, bottom: 0, left: 0 };

/** The amounts typed for "By amounts", in points, as the page is seen. */
export function amountSides(options: Options): Sides {
  const sides = {
    top: toPoints(checkLength(options.top, s.top), options.unit),
    right: toPoints(checkLength(options.right, s.right), options.unit),
    bottom: toPoints(checkLength(options.bottom, s.bottom), options.unit),
    left: toPoints(checkLength(options.left, s.left), options.unit),
  };
  if (sides.top + sides.right + sides.bottom + sides.left === 0) {
    throw new ToolError(s.nothingToCrop);
  }
  return sides;
}

/** The render scale that makes a page's longer side SCAN_SIDE pixels. */
export function scanScale(shown: { width: number; height: number }): number {
  return SCAN_SIDE / Math.max(shown.width, shown.height);
}

/** Pixel rows and columns that hold content: left and top inclusive, right and bottom exclusive. */
export type PixelBounds = { left: number; top: number; right: number; bottom: number };

/**
 * The smallest rectangle holding every pixel that is not blank, in an RGBA
 * image drawn over white. A pixel is blank when each of its colour channels is
 * within `tolerance` of 255. Null when the whole image is blank.
 */
export function contentBounds(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  tolerance: number,
): PixelBounds | null {
  if (pixels.length < width * height * 4) throw new RangeError('Too few pixels for the size.');
  const floor = 255 - Math.max(0, Math.min(255, tolerance));
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y += 1) {
    const row = y * width * 4;
    let first = -1;
    let last = -1;
    for (let x = 0; x < width; x += 1) {
      const at = row + x * 4;
      if (pixels[at]! < floor || pixels[at + 1]! < floor || pixels[at + 2]! < floor) {
        if (first < 0) first = x;
        last = x;
      }
    }
    if (first < 0) continue;
    if (top === height) top = y;
    bottom = y;
    if (first < left) left = first;
    if (last > right) right = last;
  }
  return bottom < 0 ? null : { left, top, right: right + 1, bottom: bottom + 1 };
}

/**
 * Turns content bounds found in a render of `pixelWidth` × `pixelHeight` into
 * amounts to trim from each side of a page shown `shownWidth` × `shownHeight`
 * points, keeping `padding` points of space. A blank page is not trimmed.
 */
export function trimsFromBounds(
  bounds: PixelBounds | null,
  pixels: { width: number; height: number },
  shown: { width: number; height: number },
  padding: number,
): Sides {
  if (!bounds) return { ...NO_TRIM };
  const fx = shown.width / pixels.width;
  const fy = shown.height / pixels.height;
  const keep = (amount: number) => Math.max(0, amount - padding);
  return {
    left: keep(bounds.left * fx),
    right: keep((pixels.width - bounds.right) * fx),
    top: keep(bounds.top * fy),
    bottom: keep((pixels.height - bounds.bottom) * fy),
  };
}

/**
 * One crop for every page: on each side, only what is blank on all pages. The
 * blank pages (null) do not count. Null when every page is blank.
 */
export function commonTrims(trims: readonly (Sides | null)[]): Sides | null {
  const found = trims.filter((sides): sides is Sides => sides !== null);
  if (found.length === 0) return null;
  return {
    top: Math.min(...found.map((sides) => sides.top)),
    right: Math.min(...found.map((sides) => sides.right)),
    bottom: Math.min(...found.map((sides) => sides.bottom)),
    left: Math.min(...found.map((sides) => sides.left)),
  };
}

/** The new crop box of one page, from amounts seen on screen. */
export function planCrop(geometry: PageGeometry, trims: Sides, pageNumber: number): Box {
  const box = insetBox(geometry.visible, unrotateSides(trims, geometry.rotation));
  const refuse = () =>
    new ToolError(s.leavesNothing(pageNumber), { detail: s.leavesNothingDetail });
  if (!box) throw refuse();
  try {
    checkPageSize(displayedSize(box, geometry.rotation));
  } catch {
    throw refuse();
  }
  return box;
}

/**
 * What to crop from each page, seen on screen. "By amounts" is the same for
 * every page. "To the content" takes what a page render found (`found`: one
 * entry per page, null for a blank page) and either keeps each page's own crop
 * or the crop common to all.
 */
export function pageTrims(
  options: Options,
  pageCount: number,
  found: readonly (Sides | null)[] | null,
): Sides[] {
  if (options.mode === 'amounts')
    return Array.from({ length: pageCount }, () => amountSides(options));
  if (!found || found.length !== pageCount) throw new ToolError(s.wrongCount);
  if (found.every((sides) => sides === null)) {
    throw new ToolError(s.allBlank, { detail: s.allBlankDetail });
  }
  if (options.same) {
    const common = commonTrims(found) ?? NO_TRIM;
    return found.map(() => ({ ...common }));
  }
  return found.map((sides) => sides ?? { ...NO_TRIM });
}

/** Checks the "To the content" options before any page is rendered. */
export function paddingPoints(options: Options): number {
  return toPoints(checkLength(options.padding, s.padding), options.unit);
}

export async function countPages(data: Uint8Array | ArrayBuffer): Promise<number> {
  return (await openPdf(data)).getPageCount();
}

/**
 * Sets each page's crop box. Viewers and printers show only the cropped area;
 * the content outside stays in the file, hidden, and nothing is redrawn.
 */
export async function cropPdf(
  data: Uint8Array | ArrayBuffer,
  fileName: string,
  options: Options,
  found: readonly (Sides | null)[] | null,
  hooks: { signal?: AbortSignal } = {},
): Promise<{ name: string; data: Uint8Array<ArrayBuffer>; pages: number }> {
  const document = await openPdf(data);
  hooks.signal?.throwIfAborted();
  const pages = document.getPages();
  const trims = pageTrims(options, pages.length, found);
  for (const [index, page] of pages.entries()) {
    hooks.signal?.throwIfAborted();
    const sides = trims[index] ?? NO_TRIM;
    if (sides.top + sides.right + sides.bottom + sides.left === 0) continue;
    await setCropBox(page, planCrop(readGeometry(page), sides, index + 1));
  }
  return {
    name: pdfFileName(fileName, s.suffix),
    data: await savePdf(document),
    pages: pages.length,
  };
}
