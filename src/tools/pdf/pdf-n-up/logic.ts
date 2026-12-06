import {
  PAPER_SIZES,
  displayedSizes,
  fitInCell,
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

/** Columns and rows on a portrait sheet; a landscape sheet swaps them. */
const GRIDS: Record<Options['perSheet'], [number, number]> = {
  '2': [1, 2],
  '4': [2, 2],
  '6': [2, 3],
  '9': [3, 3],
  '16': [4, 4],
};

export type Layout = { sheet: Size; columns: number; rows: number };

function layoutFor(base: Size, landscape: boolean, perSheet: Options['perSheet']): Layout {
  const [columns, rows] = GRIDS[perSheet];
  const sheet = orient(base, landscape ? 'landscape' : 'portrait');
  return landscape ? { sheet, columns: rows, rows: columns } : { sheet, columns, rows };
}

/**
 * The sheet and grid to use. "Best fit" tries both orientations and keeps the
 * one that shows the first page larger, portrait on a tie.
 */
export function chooseLayout(first: Size, options: Options): Layout {
  const base = options.sheet === 'source' ? first : PAPER_SIZES[options.sheet];
  if (options.orientation !== 'auto') {
    return layoutFor(base, options.orientation === 'landscape', options.perSheet);
  }
  const spacing = { margin: mmToPt(options.margin), gap: mmToPt(options.gap) };
  const scaleOf = (layout: Layout): number => {
    try {
      const [cell] = gridCells(layout.sheet, layout.columns, layout.rows, spacing);
      return cell ? fitInCell(first, cell).scale : 0;
    } catch {
      return 0;
    }
  };
  const portrait = layoutFor(base, false, options.perSheet);
  const landscape = layoutFor(base, true, options.perSheet);
  return scaleOf(landscape) > scaleOf(portrait) + 1e-9 ? landscape : portrait;
}

/** Every page in order, filling each sheet's cells in the chosen reading order. */
export function planSheets(sizes: readonly Size[], options: Options): Sheet[] {
  const first = sizes[0];
  if (!first) return [];
  const { sheet, columns, rows } = chooseLayout(first, options);
  const cells = gridCells(sheet, columns, rows, {
    margin: mmToPt(options.margin),
    gap: mmToPt(options.gap),
    order: options.order,
  });
  const sheets: Sheet[] = [];
  for (let start = 0; start < sizes.length; start += cells.length) {
    sheets.push({
      ...sheet,
      slots: cells.map((cell, at) => ({
        page: start + at < sizes.length ? start + at : null,
        cell,
      })),
    });
  }
  return sheets;
}

export async function countPages(data: Uint8Array | ArrayBuffer): Promise<number> {
  return (await openPdf(data)).getPageCount();
}

/** Places the pages of a PDF several to a sheet and returns the new PDF. */
export async function nUpPdf(
  data: Uint8Array | ArrayBuffer,
  fileName: string,
  options: Options,
  hooks: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<{ name: string; data: Uint8Array<ArrayBuffer>; sheets: number }> {
  const source = await openPdf(data);
  hooks.signal?.throwIfAborted();
  const sheets = planSheets(displayedSizes(source), options);
  const output = await imposePages(source, sheets, {
    border: options.border,
    signal: hooks.signal,
    onProgress: hooks.onProgress,
  });
  hooks.signal?.throwIfAborted();
  return {
    name: pdfFileName(fileName, s.suffix(Number(options.perSheet))),
    data: await savePdf(output),
    sheets: sheets.length,
  };
}
