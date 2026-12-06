import { readPdfForm } from '@/engines/pdf-form';
import { exposeWorker } from '@/lib/worker';

// pdf-lib parses synchronously; here it cannot freeze the page, and a new file can end it.
const api = {
  async read(file: Blob) {
    return readPdfForm(new Uint8Array(await file.arrayBuffer()));
  },
};

export type FormWorkerApi = typeof api;
exposeWorker(api);
