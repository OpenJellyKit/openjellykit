import { exposeWorker } from '@/lib/worker';
import { compareTexts } from './logic';

// Comparing runs here so that a long diff never blocks typing, and so the page
// can terminate one that an edit has made out of date.
const api = { compareTexts };

export type DiffWorkerApi = typeof api;

exposeWorker(api);
