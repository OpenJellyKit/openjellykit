import { exposeWorker } from '@/lib/worker';
import { inspectColors } from './logic';

// pdf-lib parses synchronously; here it cannot freeze the page, and Cancel can end it.
const api = {
  async inspect(file: Blob) {
    return inspectColors(new Uint8Array(await file.arrayBuffer()));
  },
};

export type ColorsWorkerApi = typeof api;
exposeWorker(api);
