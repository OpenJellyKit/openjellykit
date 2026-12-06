import { exposeWorker } from '@/lib/worker';
import { measureFile } from './logic';

const api = { measureFile };

export type WaveformWorkerApi = typeof api;
exposeWorker(api);
