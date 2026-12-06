import { exposeWorker } from '@/lib/worker';
import { buildEncryptedZip } from './logic';

const api = { buildEncryptedZip };

export type ZipWorkerApi = typeof api;

exposeWorker(api);
