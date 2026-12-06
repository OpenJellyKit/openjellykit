import { quantizePixels, type QuantizeOptions } from '@/engines/color-quantize';
import { exposeWorker } from '@/lib/worker';

const api = {
  quantize(rgba: Uint8ClampedArray, options: QuantizeOptions) {
    return quantizePixels(rgba, options);
  },
};

export type QuantizeWorkerApi = typeof api;

exposeWorker(api);
