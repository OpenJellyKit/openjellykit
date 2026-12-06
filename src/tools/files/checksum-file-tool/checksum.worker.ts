import { exposeWorker } from '@/lib/worker';
import { hashBlob } from './digest';

const api = { hashBlob };

export type ChecksumWorkerApi = typeof api;

exposeWorker(api);
