import { exposeWorker } from '@/lib/worker';
import { countWords } from './logic';

// Counting runs here so a whole book can be read without holding up the page,
// and so a count that is no longer wanted can be stopped.
const api = { countWords };

export type WordsWorkerApi = typeof api;

exposeWorker(api);
