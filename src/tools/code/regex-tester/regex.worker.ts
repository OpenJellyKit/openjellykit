import { exposeWorker } from '@/lib/worker';
import { runRegex } from './logic';

// Matching runs here so a runaway pattern can be terminated from the page.
const api = { runRegex };

export type RegexWorkerApi = typeof api;

exposeWorker(api);
