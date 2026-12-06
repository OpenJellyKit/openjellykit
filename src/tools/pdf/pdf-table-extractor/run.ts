/**
 * Reading a whole selection of pages: what the Find button runs. It lives in
 * a module of its own so that it, the detection and the engines it needs load
 * only when the person asks for tables, not with the page.
 */
import { readPageLayout } from '@/engines/pdf-text';
import type { PDFDocumentProxy } from '@/lib/vendor/pdfjs';
import { analysePage, checkHasText, choosePages, type PageResult, type Table } from './logic';

export type TableState = { id: number; table: Table; manual: boolean };
export type Found = { pages: PageResult[]; tables: Record<number, TableState[]> };

let nextId = 0;

/** A table with an identity of its own, for the interface to follow it through edits. */
export function stateOf(table: Table, manual = false): TableState {
  nextId += 1;
  return { id: nextId, table, manual };
}

/**
 * Reads the chosen pages one after another, releasing each page's resources
 * before the next, and finds their tables. `onPage(done, total)` is called
 * before each page. Stops with an abort error when the signal fires.
 */
export async function findTables(
  doc: PDFDocumentProxy,
  spec: string,
  { signal, onPage }: { signal: AbortSignal; onPage: (done: number, total: number) => void },
): Promise<Found> {
  const numbers = choosePages(spec, doc.numPages);
  const pages: PageResult[] = [];
  for (const [index, number] of numbers.entries()) {
    signal.throwIfAborted();
    onPage(index, numbers.length);
    const page = await doc.getPage(number);
    try {
      pages.push(analysePage(await readPageLayout(page, { signal })));
    } finally {
      page.cleanup();
    }
  }
  signal.throwIfAborted();
  checkHasText(pages);
  const tables: Record<number, TableState[]> = {};
  for (const page of pages) tables[page.number] = page.detected.map((table) => stateOf(table));
  return { pages, tables };
}
