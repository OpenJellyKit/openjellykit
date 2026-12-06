import type { Deficiency } from '@/engines/color-vision';
import { exposeWorker, transfer } from '@/lib/worker';
import { simulateViews } from './logic';

const api = {
  simulate(rgba: Uint8ClampedArray, kinds: Deficiency[], severity: number) {
    const views = simulateViews(rgba, kinds, severity);
    return transfer(
      views,
      views.map((view) => view.buffer),
    );
  },
};

export type SimulateWorkerApi = typeof api;

exposeWorker(api);
