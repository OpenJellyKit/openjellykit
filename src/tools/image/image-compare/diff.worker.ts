import { diffPixels } from '@/engines/image-diff';
import { exposeWorker, transfer } from '@/lib/worker';

const api = {
  diff(
    a: Uint8ClampedArray,
    b: Uint8ClampedArray,
    width: number,
    height: number,
    tolerance: number,
    onProgress?: (fraction: number) => void,
  ) {
    const result = diffPixels(a, b, width, height, { tolerance, onProgress });
    return transfer(result, [result.map.buffer]);
  },
};

export type DiffWorkerApi = typeof api;
exposeWorker(api);
