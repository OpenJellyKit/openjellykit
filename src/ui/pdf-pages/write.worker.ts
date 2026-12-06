/*
 * Writes PDFs off the main thread. pdf-lib parses a file in one synchronous
 * run, which for a long document is seconds during which the page could not
 * even show a Cancel button. Here it can be stopped by ending the worker.
 */
import { writeDocuments, type PlannedPage, type SourceData } from '@/engines/pdf-pages';
import { exposeWorker, transfer } from '@/lib/worker';

const api = {
  async write(
    sources: SourceData[],
    parts: PlannedPage[][],
    onProgress?: (done: number, total: number) => void,
  ): Promise<Uint8Array<ArrayBuffer>[]> {
    const written = await writeDocuments(sources, parts, { onProgress });
    return transfer(
      written,
      written.map((bytes) => bytes.buffer),
    );
  },
};

export type WriteWorkerApi = typeof api;
exposeWorker(api);
