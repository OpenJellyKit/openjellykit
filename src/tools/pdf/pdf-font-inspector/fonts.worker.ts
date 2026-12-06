import { exposeWorker } from '@/lib/worker';
import { inspectFonts } from './logic';

// pdf-lib parses synchronously; here it cannot freeze the page, and Cancel can end it.
const api = {
  async inspect(file: Blob) {
    return inspectFonts(new Uint8Array(await file.arrayBuffer()));
  },
};

export type FontsWorkerApi = typeof api;
exposeWorker(api);
