import { exposeWorker } from '@/lib/worker';
import { runQuery } from './logic';

// Parsing and querying run here so a slow query over a large document can be stopped.
const api = { runQuery };

export type JsonPathWorkerApi = typeof api;

exposeWorker(api);
