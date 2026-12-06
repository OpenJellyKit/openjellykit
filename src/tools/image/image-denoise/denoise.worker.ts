import type { Pixels, Progress } from '@/engines/pixel-effects';
import { exposeWorker, transfer } from '@/lib/worker';
import { denoise } from './logic';
import type { Options } from './options';

const api = {
  denoise(pixels: Pixels, options: Options, progress?: Progress): Pixels {
    const out = denoise(pixels, options, progress);
    return transfer(out, [out.data.buffer]);
  },
};

export type DenoiseWorkerApi = typeof api;

exposeWorker(api);
