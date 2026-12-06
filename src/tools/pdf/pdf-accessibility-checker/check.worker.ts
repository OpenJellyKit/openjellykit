import { exposeWorker } from '@/lib/worker';
import { checkPdf } from './logic';

// pdf-lib parses synchronously and the structure walk can be long; here it
// cannot freeze the page, and Cancel ends it by stopping the worker.
const api = {
  async check(file: Blob, fileName: string) {
    return checkPdf(new Uint8Array(await file.arrayBuffer()), fileName);
  },
};

export type CheckWorkerApi = typeof api;
exposeWorker(api);
