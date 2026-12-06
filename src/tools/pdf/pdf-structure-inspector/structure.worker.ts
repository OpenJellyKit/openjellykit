import { exposeWorker } from '@/lib/worker';
import { inspectStructure } from './logic';

// pdf-lib parses synchronously; here it cannot freeze the page, and Cancel can end it.
const api = {
  async inspect(file: Blob) {
    return inspectStructure(new Uint8Array(await file.arrayBuffer()));
  },
};

export type StructureWorkerApi = typeof api;
exposeWorker(api);
