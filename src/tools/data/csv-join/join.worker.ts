import { exposeWorker } from '@/lib/worker';
import { joinOutcome } from './logic';

// Reading two tables of up to 5 MB and matching their rows can take long enough to stall typing,
// so it runs here, where an edit can also terminate it.
const api = { joinOutcome };

export type JoinWorkerApi = typeof api;

exposeWorker(api);
