import { ToolError } from '@/lib/errors';
import { copyPages, openPdf, parsePageRanges, pdfFileName, savePdf } from '@/engines/pdf-pages';
import type { Options } from './options';
import { s } from './strings';

/**
 * The zero-based pages the new PDF holds, in order. Keeping follows the order
 * written, so "3, 1" puts page 3 first and a page listed twice appears twice.
 * Removing treats the selection as a set and keeps the rest in document order.
 */
export function choosePages(options: Options, pageCount: number): number[] {
  const spec = options.select === 'list' ? options.pages : options.select;
  const listed = parsePageRanges(spec, pageCount, {
    allowDuplicates: true,
    allowDescending: true,
  });
  let chosen = listed;
  if (options.mode === 'remove') {
    const removed = new Set(listed);
    chosen = Array.from({ length: pageCount }, (_, index) => index).filter(
      (index) => !removed.has(index),
    );
    if (chosen.length === 0) throw new ToolError(s.removesEverything, { detail: s.keepOne });
  }
  return options.reverse ? [...chosen].reverse() : chosen;
}

/** What goes after the original name: "report-odd-pages.pdf". */
export function fileSuffix(options: Options): string {
  if (options.mode === 'remove') {
    return options.reverse ? s.suffixReversedAfter(s.suffixRemoved) : s.suffixRemoved;
  }
  if (options.select === 'all') return options.reverse ? s.suffixReversed : s.suffixCopy;
  const base =
    options.select === 'odd'
      ? s.suffixOdd
      : options.select === 'even'
        ? s.suffixEven
        : s.suffixExtracted;
  return options.reverse ? s.suffixReversedAfter(base) : base;
}

export async function countPages(data: Uint8Array | ArrayBuffer): Promise<number> {
  return (await openPdf(data)).getPageCount();
}

export type Extracted = { name: string; data: Uint8Array<ArrayBuffer>; pages: number };

/** Builds the new PDF. Pages are copied as they are, never re-encoded. */
export async function extractPages(
  data: Uint8Array | ArrayBuffer,
  fileName: string,
  options: Options,
  hooks: { signal?: AbortSignal } = {},
): Promise<Extracted> {
  const source = await openPdf(data);
  hooks.signal?.throwIfAborted();
  const indices = choosePages(options, source.getPageCount());
  const result = await copyPages(source, indices, hooks);
  hooks.signal?.throwIfAborted();
  return {
    name: pdfFileName(fileName, fileSuffix(options)),
    data: await savePdf(result),
    pages: indices.length,
  };
}
