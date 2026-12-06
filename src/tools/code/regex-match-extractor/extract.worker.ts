import { exposeWorker } from '@/lib/worker';
import { extract } from './logic';

// Matching runs here so a runaway pattern can be terminated from the page.
const api = { extract };

export type ExtractWorkerApi = typeof api;

exposeWorker(api);
