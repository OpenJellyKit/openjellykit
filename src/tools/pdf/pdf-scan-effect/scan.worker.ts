import { exposeWorker, transfer } from '@/lib/worker';
import { roughen, type PagePlacement, type ScanSettings } from './logic';
import type { Pixels } from '@/engines/image-filters';

// Blur, grain and tone touch every pixel of every page; here they cannot freeze the page.
const api = {
  roughen(pixels: Pixels, settings: ScanSettings, placement: PagePlacement, seed: number): Pixels {
    const out = roughen(pixels, settings, placement, seed);
    return transfer(out, [out.data.buffer]);
  },
};

export type ScanWorkerApi = typeof api;

exposeWorker(api);
