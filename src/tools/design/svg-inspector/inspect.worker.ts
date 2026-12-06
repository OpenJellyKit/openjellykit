import { exposeWorker } from '@/lib/worker';
import { analyzeInWorker } from './logic';

const api = { analyze: analyzeInWorker };

export type InspectWorkerApi = typeof api;

exposeWorker(api);
