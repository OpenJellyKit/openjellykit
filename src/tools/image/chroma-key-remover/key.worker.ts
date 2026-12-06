import type { KeyStats } from '@/engines/image-keying';
import { exposeWorker, transfer } from '@/lib/worker';
import { removeScreen } from './logic';
import type { Options } from './options';

const api = {
  /** Keys the pixels and hands them back without a copy. */
  key(
    data: Uint8ClampedArray<ArrayBuffer>,
    width: number,
    height: number,
    options: Options,
  ): { data: Uint8ClampedArray<ArrayBuffer>; stats: KeyStats } {
    const stats = removeScreen(data, width, height, options);
    return transfer({ data, stats }, [data.buffer]);
  },
};

export type KeyWorkerApi = typeof api;

exposeWorker(api);
