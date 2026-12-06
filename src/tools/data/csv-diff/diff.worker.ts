import { exposeWorker } from '@/lib/worker';
import { compareTables } from './logic';

// Reading two tables of up to 5 MB and comparing every cell can take long enough to stall typing,
// so it runs here, where an edit can also terminate it.
const api = { compareTables };

export type DiffWorkerApi = typeof api;

exposeWorker(api);
