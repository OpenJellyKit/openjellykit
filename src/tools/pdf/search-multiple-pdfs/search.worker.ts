import { exposeWorker } from '@/lib/worker';
import { searchPdfs } from './logic';

// Matching runs here so a runaway pattern can be terminated from the page.
const api = { searchPdfs };

export type SearchWorkerApi = typeof api;

exposeWorker(api);
