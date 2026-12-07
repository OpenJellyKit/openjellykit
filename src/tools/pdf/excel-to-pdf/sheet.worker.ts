import { loadVendorFont } from '@/engines/pdf-compose';
import { exposeWorker, transfer } from '@/lib/worker';
import { convertBook, readBook, summarizeBook, type BookSummary, type Converted } from './logic';
import type { Options } from './options';
import type { Book } from './read';

/*
 * Reading a workbook and laying it out both run here. The file read for the summary is kept,
 * so making the PDF does not read it again; `key` names the file the page chose.
 */
let cached: { key: string; delimiter: Options['delimiter']; book: Book } | null = null;

async function load(
  key: string,
  bytes: Uint8Array | null,
  name: string,
  delimiter: Options['delimiter'],
): Promise<Book | null> {
  if (cached && cached.key === key) {
    // The delimiter only changes how text files are read.
    if (cached.book.delimiter === undefined || cached.delimiter === delimiter) return cached.book;
  }
  if (!bytes) return null;
  cached = null;
  const book = await readBook(bytes, name, delimiter);
  cached = { key, delimiter, book };
  return book;
}

const api = {
  async inspect(
    key: string,
    bytes: Uint8Array,
    name: string,
    delimiter: Options['delimiter'],
  ): Promise<BookSummary> {
    const book = await load(key, bytes, name, delimiter);
    if (!book) throw new Error('unreachable');
    return summarizeBook(book);
  },

  async convert(
    key: string,
    bytes: Uint8Array | null,
    name: string,
    options: Options,
    onProgress?: (fraction: number) => void,
  ): Promise<Converted | null> {
    const book = await load(key, bytes, name, options.delimiter);
    if (!book) return null;
    const result = await convertBook(book, name, options, {
      loadFont: (file) => loadVendorFont(file),
      onProgress,
    });
    return transfer(result, [result.bytes.buffer]);
  },
};

export type SheetWorkerApi = typeof api;
exposeWorker(api);
