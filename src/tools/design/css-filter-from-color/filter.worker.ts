import { exposeWorker } from '@/lib/worker';
import { solveColor } from './logic';

// The search runs here so a hard color never holds up the page, and a newer color can cancel it.
const api = { solveColor };

export type FilterWorkerApi = typeof api;

exposeWorker(api);
