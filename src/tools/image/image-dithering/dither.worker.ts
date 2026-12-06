import type { Pixels, Progress } from '@/engines/pixel-effects';
import { exposeWorker, transfer } from '@/lib/worker';
import { ditherImage } from './logic';
import type { Options } from './options';

const api = {
  dither(pixels: Pixels, options: Options, progress?: Progress): Pixels {
    const out = ditherImage(pixels, options, progress);
    return transfer(out, [out.data.buffer]);
  },
};

export type DitherWorkerApi = typeof api;

exposeWorker(api);
