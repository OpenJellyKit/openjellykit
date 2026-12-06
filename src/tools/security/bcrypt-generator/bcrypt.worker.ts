import { exposeWorker } from '@/lib/worker';
import { hashPassword, verifyPassword } from './logic';

const api = { hashPassword, verifyPassword };

export type BcryptWorkerApi = typeof api;

exposeWorker(api);
