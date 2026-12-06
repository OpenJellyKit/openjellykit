import { openPdf } from '@/lib/vendor/pdfjs';
import { toRuns, type TextRun } from './layout';

export type PdfTextPage = {
  /** One-based. */
  number: number;
  runs: TextRun[];
};

export type PdfText = {
  /** The document's own title, if it declares one. */
  title: string | null;
  pages: PdfTextPage[];
};

export type ExtractOptions = {
  signal?: AbortSignal;
  /** Called before each page is read: (pages done, page count). */
  onPage?: (done: number, total: number) => void;
};

function titleOf(info: unknown): string | null {
  if (typeof info !== 'object' || info === null) return null;
  const title = (info as Record<string, unknown>).Title;
  return typeof title === 'string' && title.trim() !== '' ? title.trim() : null;
}

/**
 * Reads the text layer of every page with pdf.js (loaded on first use). The
 * buffer is handed to pdf.js, which takes it over: pass a copy to keep yours.
 * A password-protected or unreadable file is refused by the pdf.js loader with
 * a ToolError. Pages without a text layer come back with no runs.
 */
export async function extractPdfText(
  data: Uint8Array | ArrayBuffer,
  options: ExtractOptions = {},
): Promise<PdfText> {
  const { signal, onPage } = options;
  const pdf = await openPdf(data);
  try {
    signal?.throwIfAborted();
    let title: string | null = null;
    try {
      title = titleOf((await pdf.getMetadata()).info);
    } catch {
      // A damaged information dictionary should not cost the text.
    }
    const pages: PdfTextPage[] = [];
    for (let number = 1; number <= pdf.numPages; number += 1) {
      signal?.throwIfAborted();
      onPage?.(number - 1, pdf.numPages);
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      pages.push({ number, runs: toRuns(content.items) });
      page.cleanup();
    }
    signal?.throwIfAborted();
    return { title, pages };
  } finally {
    await pdf.loadingTask.destroy();
  }
}
