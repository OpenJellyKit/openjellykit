import { composeWorkerApi } from '@/engines/pdf-compose';
import { exposeWorker } from '@/lib/worker';

export type ComposeWorkerApi = typeof composeWorkerApi;
exposeWorker(composeWorkerApi);
