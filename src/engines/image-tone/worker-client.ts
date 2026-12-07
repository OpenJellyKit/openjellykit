import { createWorkerClient, transfer } from '@/lib/worker';
import type { ChannelLuts, Pixels } from './tone';
import type { ToneWorkerApi } from './tone.worker';

export const toneWorker = createWorkerClient<ToneWorkerApi>(
  () => new Worker(new URL('./tone.worker.ts', import.meta.url), { type: 'module' }),
);

/** Tables applied in the worker. The pixels are handed over: do not use them afterwards. */
export function applyLutsInWorker(
  pixels: Pixels,
  luts: ChannelLuts,
  signal?: AbortSignal,
): Promise<Pixels> {
  return toneWorker.run(
    (api) => api.applyLuts(transfer(pixels, [pixels.data.buffer]), luts),
    signal,
  );
}
