import { exposeWorker } from '@/lib/worker';
import { createAnalyzer } from './logic';
import type { Options } from './options';

const analyze = createAnalyzer();

const api = {
  async analyze(input: string | Blob, options: Options) {
    return analyze(typeof input === 'string' ? input : await input.text(), options);
  },
};

export type AnalyzeWorkerApi = typeof api;

exposeWorker(api);
