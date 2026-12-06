import { exposeWorker, transfer } from '@/lib/worker';
import { whiteBalance, type Balance } from './balance';
import { applyLuts, histogram, type ChannelLuts, type Pixels } from './tone';

const api = {
  applyLuts(pixels: Pixels, luts: ChannelLuts): Pixels {
    const out = applyLuts(pixels, luts);
    return transfer(out, [out.data.buffer]);
  },
  whiteBalance(pixels: Pixels, balance: Balance) {
    const result = whiteBalance(pixels, balance);
    return transfer(result, [result.pixels.data.buffer]);
  },
  histogram(pixels: Pixels) {
    return histogram(pixels);
  },
};

export type ToneWorkerApi = typeof api;

exposeWorker(api);
