import { exposeWorker } from '@/lib/worker';
import { optimizeInWorker } from './logic';

const api = { optimize: optimizeInWorker };

export type OptimizeWorkerApi = typeof api;

exposeWorker(api);
