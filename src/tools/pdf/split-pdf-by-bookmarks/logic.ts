import { copyPages, openPdf, savePdf } from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { readBookmarks, type Bookmark } from './outline';
import { s } from './strings';

/** One output file: pages `first` to `last`, zero-based and inclusive. */
export type Section = { title: string; first: number; last: number; front: boolean };

/** Longest file title kept, in characters as people count them. */
const MAX_TITLE = 80;

/**
 * Works out the files: one per bookmark at `level` or above, from the page it
 * opens to the page before the next one. Bookmarks are put in page order;
 * when several open the same page, the first in the outline names the file.
 * Bookmarks that point nowhere in the file are ignored.
 */
export function planSections(
  bookmarks: readonly Bookmark[],
  pageCount: number,
  options: Options,
): Section[] {
  const level = options.level;
  if (!Number.isInteger(level) || level < 1 || level > 9) throw new ToolError(s.levelRange);
  if (bookmarks.length === 0) {
    throw new ToolError(s.noBookmarks, { detail: s.noBookmarksDetail });
  }
  const starts = bookmarks
    .filter((bookmark) => bookmark.depth <= level && bookmark.page !== null)
    .map((bookmark, order) => ({ title: bookmark.title, page: bookmark.page ?? 0, order }))
    .filter((start) => start.page >= 0 && start.page < pageCount)
    .sort((a, b) => a.page - b.page || a.order - b.order)
    .filter((start, index, all) => index === 0 || all[index - 1]?.page !== start.page);
  const firstStart = starts[0];
  if (!firstStart) {
    throw new ToolError(s.noUsableBookmarks, { detail: s.noUsableBookmarksDetail });
  }

  const sections: Section[] = [];
  if (options.front && firstStart.page > 0) {
    sections.push({ title: s.frontMatter, first: 0, last: firstStart.page - 1, front: true });
  }
  for (const [index, start] of starts.entries()) {
    const next = starts[index + 1];
    sections.push({
      title: start.title,
      first: start.page,
      last: next ? next.page - 1 : pageCount - 1,
      front: false,
    });
  }
  return sections;
}

/**
 * A bookmark title made safe as a file name on every common system: no path
 * separators, reserved punctuation, control or invisible direction characters, no leading or
 * trailing dots, at most 80 characters.
 */
export function safeTitle(title: string): string {
  const cleaned = title
    .normalize('NFC')
    // Invisible direction and zero-width marks can make a name read as something else.
    .replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g, '')
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const cut = Array.from(cleaned).slice(0, MAX_TITLE).join('');
  return cut.replace(/^[.\s]+|[.\s]+$/g, '') || s.untitled;
}

/**
 * File names for the sections, numbered so they sort in reading order:
 * "01 Introduction.pdf". The pages before the first bookmark are number 00.
 */
export function sectionFileNames(sections: readonly Section[]): string[] {
  const offset = sections[0]?.front ? 0 : 1;
  const width = Math.max(2, String(sections.length - 1 + offset).length);
  return sections.map(
    (section, index) =>
      `${String(index + offset).padStart(width, '0')} ${safeTitle(section.title)}.pdf`,
  );
}

export type SectionFile = { name: string; data: Uint8Array<ArrayBuffer>; pages: number };

/** Counts for the file list: pages, and bookmarks at the top level. */
export async function summarize(
  data: Uint8Array | ArrayBuffer,
): Promise<{ pages: number; topLevel: number }> {
  const document = await openPdf(data);
  const bookmarks = await readBookmarks(document);
  return {
    pages: document.getPageCount(),
    topLevel: bookmarks.filter((bookmark) => bookmark.depth === 1).length,
  };
}

/** Splits a PDF into one file per bookmark. Pages are copied, never re-encoded. */
export async function splitByBookmarks(
  data: Uint8Array | ArrayBuffer,
  options: Options,
  hooks: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<SectionFile[]> {
  const document = await openPdf(data);
  hooks.signal?.throwIfAborted();
  // Read before copying: the page copier adjusts the source document as it goes.
  const bookmarks = await readBookmarks(document);
  const sections = planSections(bookmarks, document.getPageCount(), options);
  const names = sectionFileNames(sections);
  const files: SectionFile[] = [];
  for (const [index, section] of sections.entries()) {
    hooks.signal?.throwIfAborted();
    hooks.onProgress?.(index, sections.length);
    const pages = Array.from(
      { length: section.last - section.first + 1 },
      (_, offset) => section.first + offset,
    );
    const part = await copyPages(document, pages, { signal: hooks.signal });
    if (!section.front && section.title) part.setTitle(section.title);
    files.push({ name: names[index] ?? '', data: await savePdf(part), pages: pages.length });
  }
  return files;
}
