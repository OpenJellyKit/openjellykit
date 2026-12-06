import { exposeWorker } from '@/lib/worker';
import { inspectText } from './logic';

// Long pasted text can make even a well-behaved pattern slow; here it can be stopped.
const api = { inspectText };

export type LibraryWorkerApi = typeof api;

exposeWorker(api);
