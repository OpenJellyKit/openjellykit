import type { PDFDocument, PDFPage } from 'pdf-lib';
import { pageCopier, type PageCopier } from './copy-pages';

/** One page of one open document, zero-based. */
export type PageRef = { document: PDFDocument; index: number };

// pageCopier reads its source once and adjusts it in passing, so each source
// gets one copier, shared by every call that copies from it.
const copiers = new WeakMap<PDFDocument, Promise<PageCopier>>();
function copierFor(document: PDFDocument): Promise<PageCopier> {
  let copier = copiers.get(document);
  if (!copier) {
    copier = pageCopier(document);
    copiers.set(document, copier);
  }
  return copier;
}

/**
 * Builds a new document from pages of one or more open documents, in the
 * order given; a page may appear any number of times. Pages are copied without
 * re-encoding: their size, boxes and rotation travel with them (inherited ones
 * included), links between pages that come along keep working, and repeats of
 * a page share its content rather than storing it twice. Title, author,
 * subject and creator are taken from the first page's document.
 *
 * Sources are adjusted in passing (see copy-pages.ts), so open them for this.
 */
export async function assemblePages(
  pages: readonly PageRef[],
  options: { signal?: AbortSignal } = {},
): Promise<PDFDocument> {
  const { PDFDocument } = await import('pdf-lib');
  const target = await PDFDocument.create({ updateMetadata: false });
  const bySource = new Map<PDFDocument, { indices: number[]; positions: number[] }>();
  for (const [position, { document, index }] of pages.entries()) {
    if (!Number.isInteger(index) || index < 0 || index >= document.getPageCount()) {
      throw new RangeError(`Page index ${index} is outside the document.`);
    }
    const group = bySource.get(document) ?? { indices: [], positions: [] };
    group.indices.push(index);
    group.positions.push(position);
    bySource.set(document, group);
  }

  const placed: PDFPage[] = [];
  for (const [document, group] of bySource) {
    options.signal?.throwIfAborted();
    const copy = await copierFor(document);
    for (const [at, page] of copy(target, group.indices).entries()) {
      const position = group.positions[at];
      if (position !== undefined) placed[position] = page;
    }
  }
  for (const page of placed) target.addPage(page);

  const first = pages[0]?.document;
  if (first) {
    const title = first.getTitle();
    const author = first.getAuthor();
    const subject = first.getSubject();
    const creator = first.getCreator();
    if (title !== undefined) target.setTitle(title);
    if (author !== undefined) target.setAuthor(author);
    if (subject !== undefined) target.setSubject(subject);
    if (creator !== undefined) target.setCreator(creator);
  }
  return target;
}

/** A new document holding the pages of `document` at `indices`, in that order. */
export function copyPages(
  document: PDFDocument,
  indices: readonly number[],
  options: { signal?: AbortSignal } = {},
): Promise<PDFDocument> {
  return assemblePages(
    indices.map((index) => ({ document, index })),
    options,
  );
}
