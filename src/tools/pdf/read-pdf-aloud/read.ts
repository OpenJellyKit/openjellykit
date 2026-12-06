/**
 * Takes the text out of a PDF one page at a time, handing each page's
 * paragraphs over as soon as it is read, so a long book can be read aloud
 * from the start while the rest is still coming. pdf.js parses in its own
 * worker; the pdf-text engine rebuilds lines and paragraphs.
 *
 * The engine's `extractPdfText` returns every page at once and not the
 * document's language, so the pages are read here through the same pdf.js
 * helper.
 */
import { groupBlocks, layoutLines, toRuns } from '@/engines/pdf-text';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { openPdf } from '@/lib/vendor/pdfjs';
import { s } from './strings';

/** Most pages the tool reads. Stated in the FAQ. */
export const MAX_PAGES = 5000;

export type ReaderEvents = {
  signal?: AbortSignal;
  /** The document is open: its page count and declared language. */
  onOpen: (pageCount: number, language: string | null) => void;
  /** One page's paragraphs, in order; empty for a page without text. */
  onPage: (page: number, paragraphs: string[]) => void;
};

/** Reads every page in order. The buffer is handed to pdf.js. */
export async function readPdfPages(data: Uint8Array, events: ReaderEvents): Promise<void> {
  const { signal } = events;
  const pdf = await openPdf(data);
  try {
    signal?.throwIfAborted();
    if (pdf.numPages > MAX_PAGES) throw new ToolError(s.tooManyPages(MAX_PAGES));
    let language: string | null = null;
    try {
      const info = (await pdf.getMetadata()).info as Record<string, unknown> | null;
      const declared = info?.[code`Language`];
      if (typeof declared === 'string' && declared.trim() !== '') language = declared.trim();
    } catch {
      // A damaged information dictionary should not cost the text.
    }
    events.onOpen(pdf.numPages, language);
    for (let number = 1; number <= pdf.numPages; number += 1) {
      signal?.throwIfAborted();
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      page.cleanup();
      const paragraphs = groupBlocks(layoutLines(toRuns(content.items)))
        .map((block) => block.text)
        .filter((text) => text.trim() !== '');
      events.onPage(number, paragraphs);
    }
  } finally {
    await pdf.loadingTask.destroy();
  }
}
