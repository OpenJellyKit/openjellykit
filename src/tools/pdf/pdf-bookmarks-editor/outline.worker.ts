import { exposeWorker, transfer } from '@/lib/worker';
import { readOutline, writeOutline, type Entry, type WriteOptions } from './logic';

// pdf-lib parses and saves synchronously; here it cannot freeze the page, and Cancel can end it.
const api = {
  async read(file: Blob) {
    return readOutline(new Uint8Array(await file.arrayBuffer()));
  },
  async write(file: Blob, entries: Entry[], options: WriteOptions) {
    const bytes = await writeOutline(new Uint8Array(await file.arrayBuffer()), entries, options);
    return transfer(bytes, [bytes.buffer]);
  },
};

export type OutlineWorkerApi = typeof api;
exposeWorker(api);
