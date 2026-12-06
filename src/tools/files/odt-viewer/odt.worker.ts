import { exposeWorker } from '@/lib/worker';
import { readOdt } from './logic';

// Unpacking and parsing a long document can take a second or more, so it runs
// here, where the page stays responsive and the work can be stopped.
const api = { readOdt };

export type OdtWorkerApi = typeof api;

exposeWorker(api);
