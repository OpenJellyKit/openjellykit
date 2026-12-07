import { exposeWorker, transfer } from '@/lib/worker';
import type { Effect, Pixels } from './logic';
import { runEffect } from './run';

const api = {
  apply(pixels: Pixels, effect: Effect): Pixels {
    const result = runEffect(pixels, effect);
    return transfer(result, [result.data.buffer]);
  },
};

export type EffectsWorkerApi = typeof api;
exposeWorker(api);
