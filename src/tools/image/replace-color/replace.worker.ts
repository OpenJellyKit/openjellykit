import type { Pixels } from '@/engines/pixel-effects';
import { exposeWorker, transfer } from '@/lib/worker';
import { replaceColor, type ReplaceSettings } from './logic';

const api = {
  replace(pixels: Pixels, settings: ReplaceSettings) {
    const { matched } = replaceColor(pixels, settings);
    return transfer({ pixels, matched }, [pixels.data.buffer]);
  },
};

export type ReplaceWorkerApi = typeof api;

exposeWorker(api);
