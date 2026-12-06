import { exposeWorker } from '@/lib/worker';
import { layoutSheet } from './logic';

const api = { layoutSheet };
export type LayoutWorkerApi = typeof api;
exposeWorker(api);
