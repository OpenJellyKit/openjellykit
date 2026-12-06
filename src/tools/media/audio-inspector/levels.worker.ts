import { exposeWorker } from '@/lib/worker';
import { measureLevels } from './logic';

const api = { measureLevels };

export type LevelsWorkerApi = typeof api;
exposeWorker(api);
