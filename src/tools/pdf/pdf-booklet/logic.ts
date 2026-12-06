import {
  PAPER_SIZES,
  displayedSizes,
  gridCells,
  imposePages,
  orient,
  type Sheet,
  type Size,
} from '@/engines/pdf-imposition';
import { openPdf, pdfFileName, savePdf } from '@/engines/pdf-pages';
import { mmToPt } from '@/engines/pdf-stamp';
import type { Options } from './options';
import { s } from './strings';

/** Zero-based pages for the left and right half of one printed side; null is a blank. */
export type Side = [left: number | null, right: number | null];

/**
 * Saddle-stitch order. The page count is padded with blanks at the end to a
 * multiple of four; then each sheet carries, on its front, the last unused page
 * and the first, and on its back the second and the second-to-last. Printed
 * double-sided and stacked in order, the sheets fold into a booklet. Sides are
 * listed in print order: front of sheet 1, back of sheet 1, front of sheet 2…
 * A right-edge binding mirrors every side.
 */
export function bookletOrder(pageCount: number, binding: Options['binding'] = 'left'): Side[] {
  if (!(pageCount >= 1)) return [];
  const padded = Math.ceil(pageCount / 4) * 4;
  const page = (index: number) => (index < pageCount ? index : null);
  const sides: Side[] = [];
  for (let sheet = 0; sheet < padded / 4; sheet += 1) {
    const outer = padded - 1 - 2 * sheet;
    sides.push([page(outer), page(2 * sheet)]);
    sides.push([page(2 * sheet + 1), page(outer - 1)]);
  }
  return binding === 'right' ? sides.map(([left, right]) => [right, left]) : sides;
}

/** The printed sheet: the paper turned landscape, or two first pages side by side. */
export function sheetSize(first: Size, options: Options): Size {
  if (options.sheet === 'source') {
    return { width: 2 * first.width + mmToPt(options.gutter), height: first.height };
  }
  return orient(PAPER_SIZES[options.sheet], 'landscape');
}

export function planBooklet(sizes: readonly Size[], options: Options): Sheet[] {
  const first = sizes[0];
  if (!first) return [];
  const sheet = sheetSize(first, options);
  const [leftCell, rightCell] = gridCells(sheet, 2, 1, { gap: mmToPt(options.gutter) });
  if (!leftCell || !rightCell) return [];
  return bookletOrder(sizes.length, options.binding).map(([left, right]) => ({
    ...sheet,
    slots: [
      { page: left, cell: leftCell },
      { page: right, cell: rightCell },
    ],
  }));
}

export async function countPages(data: Uint8Array | ArrayBuffer): Promise<number> {
  return (await openPdf(data)).getPageCount();
}

/** Imposes a PDF as a saddle-stitched booklet: two pages a side, in folding order. */
export async function bookletPdf(
  data: Uint8Array | ArrayBuffer,
  fileName: string,
  options: Options,
  hooks: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<{ name: string; data: Uint8Array<ArrayBuffer>; sides: number; blanks: number }> {
  const source = await openPdf(data);
  hooks.signal?.throwIfAborted();
  const sizes = displayedSizes(source);
  const sheets = planBooklet(sizes, options);
  const output = await imposePages(source, sheets, {
    signal: hooks.signal,
    onProgress: hooks.onProgress,
  });
  hooks.signal?.throwIfAborted();
  return {
    name: pdfFileName(fileName, s.suffix),
    data: await savePdf(output),
    sides: sheets.length,
    blanks: sheets.length * 2 - sizes.length,
  };
}
