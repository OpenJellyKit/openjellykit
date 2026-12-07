import { exposeWorker } from '@/lib/worker';
import { traceImage, type TraceInput, type TraceResult } from './logic';
import type { Options } from './options';

const api = {
  trace(input: TraceInput, options: Options): TraceResult {
    return traceImage(input, options);
  },
};

export type TraceWorkerApi = typeof api;
exposeWorker(api);
