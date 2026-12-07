import { exposeWorker } from '@/lib/worker';
import { createInspector } from './logic';
import type { View } from './options';

const report = createInspector();

// pdf-lib parses synchronously; here it cannot freeze the page, and Cancel can end it.
const api = {
  /** `token` is the page's number for this file, so a second report on it needs no second read. */
  inspect(file: Blob, token: number, view: View) {
    return report(token, view, async () => new Uint8Array(await file.arrayBuffer()));
  },
};

export type InspectWorkerApi = typeof api;
exposeWorker(api);
