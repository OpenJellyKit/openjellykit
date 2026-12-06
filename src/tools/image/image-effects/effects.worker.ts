import { applyEffect, type Effect, type Pixels } from '@/engines/image-filters';
import { exposeWorker, transfer } from '@/lib/worker';

const api = {
  apply(pixels: Pixels, effect: Effect): Pixels {
    const result = applyEffect(pixels, effect);
    return transfer(result, [result.data.buffer]);
  },
};

export type EffectsWorkerApi = typeof api;
exposeWorker(api);
