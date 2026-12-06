import { exposeWorker, transfer } from '@/lib/worker';
import { extractSignature, type ExtractOptions } from './logic';

const api = {
  extract(rgba: Uint8ClampedArray, width: number, height: number, options: ExtractOptions) {
    const result = extractSignature(rgba, width, height, options);
    return transfer(result, [result.data.buffer]);
  },
};

export type ExtractWorkerApi = typeof api;

exposeWorker(api);
