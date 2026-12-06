import { exposeWorker } from '@/lib/worker';
import { measureLoudness } from './loudness';

const api = { measureLoudness };

export type LoudnessWorkerApi = typeof api;
exposeWorker(api);
