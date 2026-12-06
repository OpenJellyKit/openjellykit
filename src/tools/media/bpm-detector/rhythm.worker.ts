import { exposeWorker } from '@/lib/worker';
import { analyseRhythm } from './tempo';

const api = { analyseRhythm };

export type RhythmWorkerApi = typeof api;
exposeWorker(api);
