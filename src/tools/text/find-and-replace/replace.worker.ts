import { exposeWorker } from '@/lib/worker';
import { findAndReplace } from './logic';

// Replacing runs here so a runaway pattern can be terminated from the page.
const api = { findAndReplace };

export type ReplaceWorkerApi = typeof api;

exposeWorker(api);
