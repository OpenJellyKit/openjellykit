import { exposeWorker } from '@/lib/worker';
import { hashPassword, verifyPassword } from './compute';

const api = { hashPassword, verifyPassword };

export type Argon2WorkerApi = typeof api;

exposeWorker(api);
