import type { PDFDocument } from 'pdf-lib';
import { assemblePages } from './assemble';
import { normalizeRotation, openPdf, savePdf } from './open';
import {
  MAX_PAGE_SIDE,
  MIN_PAGE_SIDE,
  numberedPages,
  selectNumbers,
  type Numbering,
  type PageList,
  type PlannedPage,
  type Turn,
} from './page-model';
import { parsePageRanges } from './ranges';

/* ------------------------------------------------------------------------ */
/* The page model, and writing a file from it                               */
/* ------------------------------------------------------------------------ */

/**
 * Selects the pages a person typed ("1-3, 8, odd"), read with
 * `parsePageRanges` against the pages as they are numbered on screen. Throws
 * the parser's ToolError for a selection that cannot be read.
 */
export function selectTyped(
  list: PageList,
  spec: string,
  numbering: Numbering = 'position',
): PageList {
  const count = numberedPages(list, numbering).length;
  const indices = parsePageRanges(spec, count, { allowDuplicates: true, allowDescending: true });
  return selectNumbers(list, indices, numbering);
}

/** A page for `composePages`: one from an open document, optionally turned, or a blank one. */
export type ComposedPage =
  | { document: PDFDocument; index: number; turn?: Turn }
  | { blank: { width: number; height: number } };

/**
 * `assemblePages` with two additions: a page can be turned clockwise on top
 * of the rotation it already has (each copy of a repeated page on its own),
 * and blank pages of a given size, in points, can stand anywhere in the
 * order. Metadata comes from the first real page's document.
 */
export async function composePages(
  pages: readonly ComposedPage[],
  options: { signal?: AbortSignal } = {},
): Promise<PDFDocument> {
  const real: { document: PDFDocument; index: number; turn?: Turn }[] = [];
  for (const page of pages) {
    if (!('blank' in page)) {
      real.push(page);
      continue;
    }
    const { width, height } = page.blank;
    const fits = (side: number): boolean => side >= MIN_PAGE_SIDE && side <= MAX_PAGE_SIDE;
    if (!fits(width) || !fits(height)) {
      throw new RangeError(`A blank page of ${width} by ${height} points cannot be made.`);
    }
  }
  const target = await assemblePages(real, options);
  const { degrees } = await import('pdf-lib');
  for (const [at, page] of target.getPages().entries()) {
    const turn = real[at]?.turn ?? 0;
    if (turn !== 0) {
      page.setRotation(degrees(normalizeRotation(page.getRotation().angle + turn)));
    }
  }
  // In ascending order, each blank page lands at its final position.
  for (const [position, page] of pages.entries()) {
    if ('blank' in page) target.insertPage(position, [page.blank.width, page.blank.height]);
  }
  return target;
}

/** A file to take pages from: `id` is what a `PlannedPage` names as its source. */
export type SourceData = { id: string; name?: string; data: Uint8Array | ArrayBuffer };

/**
 * Writes one PDF per part from the pages planned for it (`planPages`). Each
 * source that is used is opened once, with `openPdf` and its refusals; a
 * source no page names is never read. A part with no pages, or a page that
 * names a file that was not given, is a mistake in the caller and throws a
 * RangeError.
 */
export async function writeDocuments(
  sources: readonly SourceData[],
  parts: readonly (readonly PlannedPage[])[],
  options: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<Uint8Array<ArrayBuffer>[]> {
  const byId = new Map(sources.map((source) => [source.id, source]));
  const opened = new Map<string, PDFDocument>();
  for (const part of parts) {
    if (part.length === 0) throw new RangeError('A part with no pages cannot be written.');
    for (const page of part) {
      if ('blank' in page || opened.has(page.source)) continue;
      const source = byId.get(page.source);
      if (!source) throw new RangeError(`The file "${page.source}" was not given.`);
      options.signal?.throwIfAborted();
      opened.set(page.source, await openPdf(source.data, { name: source.name }));
    }
  }
  const written: Uint8Array<ArrayBuffer>[] = [];
  for (const [done, part] of parts.entries()) {
    options.signal?.throwIfAborted();
    options.onProgress?.(done, parts.length);
    const composed = await composePages(
      part.map((page): ComposedPage => {
        if ('blank' in page) return page;
        const document = opened.get(page.source);
        if (!document) throw new RangeError(`The file "${page.source}" was not given.`);
        return { document, index: page.pageIndex, turn: page.turn };
      }),
      options,
    );
    written.push(await savePdf(composed));
  }
  options.onProgress?.(parts.length, parts.length);
  return written;
}
