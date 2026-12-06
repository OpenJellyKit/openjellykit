import { exposeWorker } from '@/lib/worker';
import { splitText } from './logic';

// Matching runs here so a runaway pattern can be terminated from the page.
const api = { splitText };

export type SplitWorkerApi = typeof api;

exposeWorker(api);
