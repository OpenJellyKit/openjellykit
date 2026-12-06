import { exposeWorker } from '@/lib/worker';
import { hashBlob } from './logic';

const api = { hashBlob };

export type HashWorkerApi = typeof api;

exposeWorker(api);
