import { exposeWorker, transfer } from '@/lib/worker';
import { removeSolid, type SolidResult } from './logic';
import type { Options } from './options';

const api = {
  /** Keys the pixels and hands them back without a copy. */
  key(
    data: Uint8ClampedArray<ArrayBuffer>,
    width: number,
    height: number,
    options: Options,
  ): { data: Uint8ClampedArray<ArrayBuffer>; result: SolidResult } {
    const result = removeSolid(data, width, height, options);
    return transfer({ data, result }, [data.buffer]);
  },
};

export type KeyWorkerApi = typeof api;

exposeWorker(api);
