/**
 * Reads what the EPUB is made from: each page's lines, the bookmarks and the
 * document's title, author and language. pdf.js parses in its own worker; this
 * side asks for one page at a time, so the page stays responsive and Cancel
 * works between pages.
 *
 * The pdf-text engine's `extractPdfText` returns only the title and the runs;
 * the bookmarks, author and language are read here through the same pdf.js
 * helper.
 */
import { layoutLines, toRuns } from '@/engines/pdf-text';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { openPdf, type PDFDocumentProxy } from '@/lib/vendor/pdfjs';
import { MAX_PAGES, destinationTarget, type OutlineEntry, type PageLines } from './logic';
import { s } from './strings';

export type PdfBook = {
  pageCount: number;
  title: string | null;
  author: string | null;
  language: string | null;
  pages: PageLines[];
  outline: OutlineEntry[];
};

const MAX_BOOKMARKS = 5000;
const MAX_DEPTH = 3;

function infoText(info: unknown, key: string): string | null {
  if (typeof info !== 'object' || info === null) return null;
  const value = (info as Record<string, unknown>)[key];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

type OutlineNode = { title?: unknown; dest?: unknown; items?: unknown };

async function readOutline(pdf: PDFDocumentProxy, signal?: AbortSignal): Promise<OutlineEntry[]> {
  let tree: unknown;
  try {
    tree = await pdf.getOutline();
  } catch {
    return [];
  }
  const entries: OutlineEntry[] = [];
  const walk = async (nodes: unknown, depth: number): Promise<void> => {
    if (!Array.isArray(nodes) || depth >= MAX_DEPTH) return;
    for (const node of nodes as OutlineNode[]) {
      if (entries.length >= MAX_BOOKMARKS) return;
      signal?.throwIfAborted();
      if (typeof node !== 'object' || node === null) continue;
      try {
        const dest =
          typeof node.dest === 'string' ? await pdf.getDestination(node.dest) : node.dest;
        const target = destinationTarget(dest);
        if (target && typeof node.title === 'string') {
          const page =
            typeof target.ref === 'number'
              ? target.ref + 1
              : typeof target.ref === 'object' && target.ref !== null
                ? (await pdf.getPageIndex(target.ref as Parameters<typeof pdf.getPageIndex>[0])) + 1
                : NaN;
          entries.push({ title: node.title, page, top: target.top, depth });
        }
      } catch {
        // A bookmark that points nowhere is skipped, not fatal.
      }
      await walk(node.items, depth + 1);
    }
  };
  await walk(tree, 0);
  return entries;
}

/** Opens the PDF and reads it page by page. The buffer is handed to pdf.js. */
export async function readPdfBook(
  data: Uint8Array,
  options: { signal?: AbortSignal; onPage?: (done: number, total: number) => void } = {},
): Promise<PdfBook> {
  const { signal, onPage } = options;
  const pdf = await openPdf(data);
  try {
    signal?.throwIfAborted();
    if (pdf.numPages > MAX_PAGES) throw new ToolError(s.tooManyPages(MAX_PAGES));
    let info: unknown = null;
    try {
      info = (await pdf.getMetadata()).info;
    } catch {
      // A damaged information dictionary should not cost the text.
    }
    const outline = await readOutline(pdf, signal);
    const pages: PageLines[] = [];
    for (let number = 1; number <= pdf.numPages; number += 1) {
      signal?.throwIfAborted();
      onPage?.(number - 1, pdf.numPages);
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      pages.push({ number, lines: layoutLines(toRuns(content.items)) });
      page.cleanup();
    }
    signal?.throwIfAborted();
    return {
      pageCount: pdf.numPages,
      title: infoText(info, code`Title`),
      author: infoText(info, code`Author`),
      language: infoText(info, code`Language`),
      pages,
      outline,
    };
  } finally {
    await pdf.loadingTask.destroy();
  }
}
