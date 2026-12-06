import { exposeWorker } from '@/lib/worker';
import { compareFiles } from './logic';

const api = { compareFiles };

export type CompareWorkerApi = typeof api;

exposeWorker(api);
