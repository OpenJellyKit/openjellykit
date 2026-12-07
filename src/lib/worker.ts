/**
 * Web Worker helper built on Comlink.
 *
 * In the tool folder, create `something.worker.ts`:
 *
 *   import { exposeWorker } from '@/lib/worker';
 *   import { heavyThing } from './logic';
 *   const api = { heavyThing };
 *   export type Api = typeof api;
 *   exposeWorker(api);
 *
 * and in Tool.tsx (the `new Worker(new URL(...))` expression must be written
 * out literally so the bundler can find and split the worker file):
 *
 *   const client = createWorkerClient<Api>(
 *     () => new Worker(new URL('./something.worker.ts', import.meta.url), { type: 'module' }),
 *   );
 *   const result = await client.run((api) => api.heavyThing(input), signal);
 */

// Only re-exports, so that a page takes just the client (Comlink loads with its first run) and a
// worker just exposeWorker (which imports Comlink at once): see worker-comlink.ts.
export { createWorkerClient, type WorkerClient, type WorkerClientOptions } from './worker-client';
export { transfer, workerCallback } from './worker-comlink';
export { exposeWorker } from './worker-expose';
export type { Remote } from 'comlink';
