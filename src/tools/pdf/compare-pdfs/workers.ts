import { createWorkerClient } from '@/lib/worker';
import type { CompareWorkerApi } from './compare.worker';

/*
 * Two workers from one file. Pixel jobs are short and are never cancelled: a
 * result nobody wants any more is dropped when it arrives. A text comparison
 * can run for seconds, and cancelling one ends its worker, which must not take
 * a page's pixels with it.
 */
export const pixelWorker = createWorkerClient<CompareWorkerApi>(
  () => new Worker(new URL('./compare.worker.ts', import.meta.url), { type: 'module' }),
);

export const textWorker = createWorkerClient<CompareWorkerApi>(
  () => new Worker(new URL('./compare.worker.ts', import.meta.url), { type: 'module' }),
);
