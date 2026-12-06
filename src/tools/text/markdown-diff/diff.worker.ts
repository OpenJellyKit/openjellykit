import { exposeWorker } from '@/lib/worker';
import { compareMarkdown } from './logic';

// How long a comparison takes depends on how different the documents are, so it
// runs here, where an edit that makes it out of date can terminate it.
const api = { compareMarkdown };

export type DiffWorkerApi = typeof api;

exposeWorker(api);
