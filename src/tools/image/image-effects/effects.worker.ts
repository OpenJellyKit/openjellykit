import { exposeWorker, transfer } from '@/lib/worker';
import { runEffect, type Effect, type Pixels } from './logic';

const api = {
  apply(pixels: Pixels, effect: Effect): Pixels {
    const result = runEffect(pixels, effect);
    return transfer(result, [result.data.buffer]);
  },
};

export type EffectsWorkerApi = typeof api;
exposeWorker(api);
