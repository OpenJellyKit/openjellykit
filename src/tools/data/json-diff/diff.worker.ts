import { exposeWorker } from '@/lib/worker';
import { compareDocuments } from './logic';

// Parsing two documents of up to 5 MB and aligning their arrays can take long
// enough to stall typing, so it runs here, where an edit can also terminate it.
const api = { compareDocuments };

export type DiffWorkerApi = typeof api;

exposeWorker(api);
