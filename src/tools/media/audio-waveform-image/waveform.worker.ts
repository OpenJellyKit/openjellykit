import { exposeWorker } from '@/lib/worker';
import { measureFile } from './geometry';

const api = { measureFile };

export type WaveformWorkerApi = typeof api;
exposeWorker(api);
