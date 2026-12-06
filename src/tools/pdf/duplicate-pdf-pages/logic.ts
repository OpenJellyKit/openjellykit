import { ToolError } from '@/lib/errors';
import { copyPages, openPdf, parsePageRanges, pdfFileName, savePdf } from '@/engines/pdf-pages';
import { MAX_COPIES, type Options } from './options';
import { s } from './strings';

/** The longest document this tool will write. */
export const MAX_OUTPUT_PAGES = 10_000;

/**
 * The page order of the new document, zero-based. Every original page stays.
 * "after" follows each chosen page with its copies (1, 1, 2, 3, 3); "end"
 * appends whole extra sets of the chosen pages in document order (1, 2, 3, 1, 3).
 */
export function planDuplicates(options: Options, pageCount: number): number[] {
  const copies = options.copies;
  if (!Number.isInteger(copies) || copies < 1 || copies > MAX_COPIES) {
    throw new ToolError(s.copiesRange(MAX_COPIES));
  }
  const chosen = new Set(
    parsePageRanges(options.pages, pageCount, { allowDuplicates: true, allowDescending: true }),
  );
  const total = pageCount + chosen.size * copies;
  if (total > MAX_OUTPUT_PAGES) {
    throw new ToolError(s.tooLong(total, MAX_OUTPUT_PAGES), { detail: s.tooLongDetail });
  }

  const order: number[] = [];
  for (let index = 0; index < pageCount; index += 1) {
    order.push(index);
    if (options.placement === 'after' && chosen.has(index)) {
      for (let copy = 0; copy < copies; copy += 1) order.push(index);
    }
  }
  if (options.placement === 'end') {
    const sorted = [...chosen].sort((a, b) => a - b);
    for (let copy = 0; copy < copies; copy += 1) order.push(...sorted);
  }
  return order;
}

export async function countPages(data: Uint8Array | ArrayBuffer): Promise<number> {
  return (await openPdf(data)).getPageCount();
}

/** Writes the PDF with the copies added. Copies share the original page's content. */
export async function duplicatePages(
  data: Uint8Array | ArrayBuffer,
  fileName: string,
  options: Options,
  hooks: { signal?: AbortSignal } = {},
): Promise<{ name: string; data: Uint8Array<ArrayBuffer>; pages: number }> {
  const source = await openPdf(data);
  hooks.signal?.throwIfAborted();
  const order = planDuplicates(options, source.getPageCount());
  const result = await copyPages(source, order, hooks);
  hooks.signal?.throwIfAborted();
  return {
    name: pdfFileName(fileName, s.suffix),
    data: await savePdf(result),
    pages: order.length,
  };
}
