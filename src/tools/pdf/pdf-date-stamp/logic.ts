import { openPdf, parsePageRanges, pdfFileName, savePdf } from '@/engines/pdf-pages';
import {
  formatCalendarDate,
  localCalendarDate,
  mmToPoints,
  parseCalendarDate,
  stampPages,
  type Rasterizer,
} from '@/engines/pdf-text-overlay';
import type { Options } from './options';
import { s } from './strings';

/** The zero-based pages to stamp, in page order. */
export function pagesToStamp(options: Options, pageCount: number): number[] {
  if (options.select === 'first') return [0];
  const spec = options.select === 'list' ? options.pages : 'all';
  return [
    ...new Set(parsePageRanges(spec, pageCount, { allowDuplicates: true, allowDescending: true })),
  ].sort((a, b) => a - b);
}

/** The line printed on each page: the optional words before, then the date. */
export function stampLine(options: Options, now: Date): string {
  const date =
    options.source === 'chosen' ? parseCalendarDate(options.date) : localCalendarDate(now);
  return s.stampText(options.before.trim(), formatCalendarDate(date, options.format));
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

/** Prints the date on the chosen pages and returns the new file. */
export async function stampDate(
  data: Uint8Array | ArrayBuffer,
  fileName: string,
  options: Options,
  hooks: Hooks = {},
): Promise<{ name: string; data: Uint8Array<ArrayBuffer>; text: string; stamped: number }> {
  const text = stampLine(options, hooks.now ?? new Date());
  const document = await openPdf(data);
  hooks.signal?.throwIfAborted();
  const indices = pagesToStamp(options, document.getPageCount());
  const stamp = {
    text,
    anchor: options.position,
    margin: mmToPoints(options.margin),
    fontSize: options.fontSize,
    color: options.color,
    bold: options.bold,
    fit: true,
  };
  const report = await stampPages(document, indices, () => [stamp], {
    signal: hooks.signal,
    rasterize: hooks.rasterize,
    onProgress: hooks.onProgress,
  });
  hooks.signal?.throwIfAborted();
  return {
    name: pdfFileName(fileName, s.suffix),
    data: await savePdf(document),
    text,
    stamped: report.pages,
  };
}
