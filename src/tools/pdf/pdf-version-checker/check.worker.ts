import { exposeWorker } from '@/lib/worker';
import { checkVersion } from './logic';

// pdf-lib parses synchronously; here it cannot freeze the page, and Cancel can end it.
const api = {
  async check(file: Blob) {
    return checkVersion(new Uint8Array(await file.arrayBuffer()));
  },
};

export type CheckWorkerApi = typeof api;
exposeWorker(api);
