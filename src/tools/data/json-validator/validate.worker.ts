import { exposeWorker } from '@/lib/worker';
import { validateJson } from './logic';

// Parsing a multi-megabyte document here keeps the page responsive and lets it be cancelled.
const api = { validateJson };

export type ValidateWorkerApi = typeof api;

exposeWorker(api);
