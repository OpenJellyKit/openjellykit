import {
  checkLength,
  checkPageSize,
  displayedSize,
  insetBox,
  readGeometry,
  reshapePage,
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

/** The margins typed, in points, as the person sees the page. */
export function marginSides(options: Options): Sides {
  const sides = {
    top: toPoints(checkLength(options.top, s.top), options.unit),
    right: toPoints(checkLength(options.right, s.right), options.unit),
    bottom: toPoints(checkLength(options.bottom, s.bottom), options.unit),
    left: toPoints(checkLength(options.left, s.left), options.unit),
  };
  if (sides.top + sides.right + sides.bottom + sides.left === 0) {
    throw new ToolError(s.nothingToAdd);
  }
  return sides;
}

/**
 * The new page box for one page: its visible area grown by the margins. The
 * margins are read as the page is shown, so "left" is the left of the screen
 * even on a page stored turned. With `mirror`, even pages (the backs of
 * sheets) swap left and right.
 */
export function planPage(
  geometry: PageGeometry,
  sides: Sides,
  pageIndex: number,
  mirror: boolean,
): { box: Box; clip: Box } {
  const shown =
    mirror && pageIndex % 2 === 1 ? { ...sides, left: sides.right, right: sides.left } : sides;
  const own = unrotateSides(shown, geometry.rotation);
  const box = insetBox(geometry.visible, {
    top: -own.top,
    right: -own.right,
    bottom: -own.bottom,
    left: -own.left,
  });
  // Growing a box that has area always leaves area.
  if (!box) throw new RangeError('A page box with margins added has no area.');
  checkPageSize(displayedSize(box, geometry.rotation));
  return { box, clip: geometry.visible };
}

export async function countPages(data: Uint8Array | ArrayBuffer): Promise<number> {
  return (await openPdf(data)).getPageCount();
}

/**
 * Makes every page larger by the margins and leaves the content where it was,
 * so blank space appears on the chosen sides. Nothing is scaled or redrawn.
 */
export async function addMargins(
  data: Uint8Array | ArrayBuffer,
  fileName: string,
  options: Options,
  hooks: { signal?: AbortSignal } = {},
): Promise<{ name: string; data: Uint8Array<ArrayBuffer>; pages: number }> {
  const sides = marginSides(options);
  const document = await openPdf(data);
  hooks.signal?.throwIfAborted();
  const pages = document.getPages();
  for (const [index, page] of pages.entries()) {
    hooks.signal?.throwIfAborted();
    await reshapePage(page, planPage(readGeometry(page), sides, index, options.mirror));
  }
  return {
    name: pdfFileName(fileName, s.suffix),
    data: await savePdf(document),
    pages: pages.length,
  };
}
