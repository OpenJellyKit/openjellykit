import { openPdf, parsePageRanges, pdfFileName, savePdf } from '@/engines/pdf-pages';
import {
  expandTokens,
  formatCalendarDate,
  localCalendarDate,
  mmToPoints,
  stampPages,
  type Anchor,
  type Rasterizer,
  type Stamp,
} from '@/engines/pdf-text-overlay';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

const SLOTS = [
  ['headerLeft', 'top-left'],
  ['headerCenter', 'top-center'],
  ['headerRight', 'top-right'],
  ['footerLeft', 'bottom-left'],
  ['footerCenter', 'bottom-center'],
  ['footerRight', 'bottom-right'],
] as const satisfies readonly (readonly [keyof Options, Anchor])[];

/** The zero-based pages that get a header and footer, in page order. */
export function pagesToStamp(options: Options, pageCount: number): number[] {
  const spec = options.select === 'list' ? options.pages : options.select;
  return [
    ...new Set(parsePageRanges(spec, pageCount, { allowDuplicates: true, allowDescending: true })),
  ].sort((a, b) => a - b);
}

export type Context = { fileName: string; pageCount: number; today: string };

/**
 * The texts for one page, slot by slot. `{page}` counts from `firstNumber` on
 * the first page of the file, whether or not that page is stamped, and
 * `{pages}` is the number the last page would carry.
 */
export function slotTexts(options: Options, index: number, context: Context): Map<Anchor, string> {
  const first = Math.trunc(options.firstNumber);
  const values = {
    page: String(first + index),
    pages: String(first + context.pageCount - 1),
    name: context.fileName.replace(/\.pdf$/i, ''),
    date: context.today,
  };
  const texts = new Map<Anchor, string>();
  for (const [key, anchor] of SLOTS) {
    const template = options[key];
    if (template.trim()) texts.set(anchor, expandTokens(template, values));
  }
  return texts;
}

export async function countPages(data: Uint8Array | ArrayBuffer): Promise<number> {
  return (await openPdf(data)).getPageCount();
}

export type Hooks = {
  signal?: AbortSignal;
  rasterize?: Rasterizer;
  onProgress?: (done: number, total: number) => void;
  now?: Date;
};

/** Writes the header and footer texts onto the chosen pages and returns the new file. */
export async function addHeaderFooter(
  data: Uint8Array | ArrayBuffer,
  fileName: string,
  options: Options,
  hooks: Hooks = {},
): Promise<{ name: string; data: Uint8Array<ArrayBuffer>; stamped: number }> {
  if (SLOTS.every(([key]) => !options[key].trim())) {
    throw new ToolError(s.nothingToAdd, { detail: s.nothingToAddHelp });
  }
  const document = await openPdf(data);
  hooks.signal?.throwIfAborted();
  const pageCount = document.getPageCount();
  const indices = pagesToStamp(options, pageCount);
  const context: Context = {
    fileName,
    pageCount,
    today: formatCalendarDate(localCalendarDate(hooks.now ?? new Date()), options.dateFormat),
  };
  // Fill the first page now so a mistyped placeholder stops the run before any drawing.
  slotTexts(options, indices[0] ?? 0, context);
  const margin = mmToPoints(options.margin);
  const report = await stampPages(
    document,
    indices,
    (index) =>
      [...slotTexts(options, index, context)].map(([anchor, text]): Stamp => ({
        text,
        anchor,
        margin,
        fontSize: options.fontSize,
        color: options.color,
        bold: options.bold,
        fit: true,
      })),
    { signal: hooks.signal, rasterize: hooks.rasterize, onProgress: hooks.onProgress },
  );
  hooks.signal?.throwIfAborted();
  return {
    name: pdfFileName(fileName, s.suffix),
    data: await savePdf(document),
    stamped: report.pages,
  };
}
