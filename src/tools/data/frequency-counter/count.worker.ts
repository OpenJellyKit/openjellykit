import { exposeWorker } from '@/lib/worker';
import { inspectFrequencies } from './logic';

// Splitting and counting up to 5 MB of text can take long enough to stall typing, so it runs
// here, where an edit can also terminate it.
const api = { inspectFrequencies };

export type CountWorkerApi = typeof api;

exposeWorker(api);
