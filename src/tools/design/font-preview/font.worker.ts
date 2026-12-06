import { exposeWorker } from '@/lib/worker';
import { inspectFont } from './logic';

// WOFF2 decompression and table parsing can take a second on a large CJK font,
// so they run here, where the page stays responsive and the work can be stopped.
const api = { inspectFont };

export type FontWorkerApi = typeof api;

exposeWorker(api);
