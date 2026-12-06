/* eslint-disable toolbox/no-hardcoded-strings -- every string here is a PDF dictionary name (Outlines, First, Dest), not text anyone reads. */
import type { PDFDict as Dict, PDFDocument, PDFObject } from 'pdf-lib';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** One entry of a PDF's outline, in outline order. `page` is zero-based, or null when it points nowhere in this file. */
export type Bookmark = { title: string; depth: number; page: number | null };

/** More bookmarks than this is refused rather than half read. */
export const MAX_BOOKMARKS = 20_000;
/** Outlines nest a handful of levels; deeper than this is treated as damage and not followed. */
const MAX_DEPTH = 64;
/** Named-destination trees bigger than this are read no further. */
const MAX_NAMES = 200_000;

/**
 * Reads the outline (bookmarks) of an open document. Destinations are resolved
 * to page indices: explicit arrays, named destinations (from the catalog's
 * `/Dests` dictionary or the `/Names` tree) and GoTo actions. Bookmarks that
 * open web addresses or other files get `page: null`.
 *
 * Damaged files are read defensively: loops in the outline or the name tree are
 * followed once, and nesting deeper than 64 levels is not followed.
 */
export async function readBookmarks(document: PDFDocument): Promise<Bookmark[]> {
  const { PDFArray, PDFDict, PDFHexString, PDFName, PDFNumber, PDFRef, PDFString } =
    await import('pdf-lib');
  const { context, catalog } = document;

  const resolve = (value: PDFObject | undefined): PDFObject | undefined =>
    value instanceof PDFRef ? context.lookup(value) : value;
  const dictAt = (dict: Dict, key: string) => {
    const value = resolve(dict.get(PDFName.of(key)));
    return value instanceof PDFDict ? value : undefined;
  };
  const textOf = (value: PDFObject | undefined): string | undefined => {
    const resolved = resolve(value);
    if (resolved instanceof PDFString || resolved instanceof PDFHexString) {
      return resolved.decodeText();
    }
    if (resolved instanceof PDFName) return resolved.decodeText();
    return undefined;
  };

  const pageIndex = new Map<string, number>();
  for (const [index, page] of document.getPages().entries()) {
    pageIndex.set(page.ref.toString(), index);
  }
  const pageCount = pageIndex.size;

  let named: Map<string, PDFObject> | undefined;
  const namedDestinations = (): Map<string, PDFObject> => {
    if (named) return named;
    named = new Map();
    const table = named;
    const oldStyle = dictAt(catalog, 'Dests');
    if (oldStyle) {
      for (const [key, value] of oldStyle.entries()) {
        if (table.size >= MAX_NAMES) break;
        table.set(key.decodeText(), value);
      }
    }
    const names = dictAt(catalog, 'Names');
    const root = names ? dictAt(names, 'Dests') : undefined;
    const seen = new Set<object>();
    const stack: { node: Dict; depth: number }[] = root ? [{ node: root, depth: 0 }] : [];
    for (let next = stack.pop(); next && table.size < MAX_NAMES; next = stack.pop()) {
      const { node, depth } = next;
      if (seen.has(node) || depth > MAX_DEPTH) continue;
      seen.add(node);
      const pairs = resolve(node.get(PDFName.of('Names')));
      if (pairs instanceof PDFArray) {
        for (let at = 0; at + 1 < pairs.size(); at += 2) {
          const key = textOf(pairs.get(at));
          // The first entry for a name wins, as in a lookup that stops at the first match.
          if (key !== undefined && !table.has(key)) table.set(key, pairs.get(at + 1));
        }
      }
      const kids = resolve(node.get(PDFName.of('Kids')));
      if (kids instanceof PDFArray) {
        for (let at = kids.size() - 1; at >= 0; at -= 1) {
          const kid = resolve(kids.get(at));
          if (kid instanceof PDFDict) stack.push({ node: kid, depth: depth + 1 });
        }
      }
    }
    return table;
  };

  const pageOf = (destination: PDFObject | undefined): number | null => {
    let target = resolve(destination);
    if (
      target instanceof PDFName ||
      target instanceof PDFString ||
      target instanceof PDFHexString
    ) {
      const key = target.decodeText();
      target = resolve(namedDestinations().get(key));
    }
    if (target instanceof PDFDict) target = resolve(target.get(PDFName.of('D')));
    if (!(target instanceof PDFArray) || target.size() === 0) return null;
    const first = target.get(0);
    if (first instanceof PDFRef) return pageIndex.get(first.toString()) ?? null;
    // A page number belongs in links to other files, but some writers use one here too.
    if (first instanceof PDFNumber) {
      const number = first.asNumber();
      return Number.isInteger(number) && number >= 0 && number < pageCount ? number : null;
    }
    return null;
  };

  const destinationOf = (item: Dict): number | null => {
    const direct = item.get(PDFName.of('Dest'));
    if (direct !== undefined) return pageOf(direct);
    const action = dictAt(item, 'A');
    if (!action) return null;
    const kind = resolve(action.get(PDFName.of('S')));
    if (!(kind instanceof PDFName) || kind.decodeText() !== 'GoTo') return null;
    return pageOf(action.get(PDFName.of('D')));
  };

  const outlines = dictAt(catalog, 'Outlines');
  const bookmarks: Bookmark[] = [];
  if (!outlines) return bookmarks;

  const seen = new Set<object>();
  // Depth-first, in outline order: each entry is followed by its children, then its next sibling.
  const stack: { item: PDFObject | undefined; depth: number }[] = [
    { item: outlines.get(PDFName.of('First')), depth: 1 },
  ];
  for (let next = stack.pop(); next; next = stack.pop()) {
    const { item: reference, depth } = next;
    const item = resolve(reference);
    if (!(item instanceof PDFDict) || seen.has(item)) continue;
    seen.add(item);
    if (bookmarks.length >= MAX_BOOKMARKS) {
      throw new ToolError(s.tooManyBookmarks(MAX_BOOKMARKS), { detail: s.tooManyBookmarksDetail });
    }
    bookmarks.push({
      title: (textOf(item.get(PDFName.of('Title'))) ?? '').replace(/\s+/g, ' ').trim(),
      depth,
      page: destinationOf(item),
    });
    stack.push({ item: item.get(PDFName.of('Next')), depth });
    if (depth < MAX_DEPTH) stack.push({ item: item.get(PDFName.of('First')), depth: depth + 1 });
  }
  return bookmarks;
}
