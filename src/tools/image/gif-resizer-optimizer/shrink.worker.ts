import { exposeWorker, transfer } from '@/lib/worker';
import { shrinkGif, type Progress, type Stage } from './logic';
import type { Options } from './options';

/** Rebuilds the GIF off the page, reporting progress at most once per percent and per stage. */
async function shrink(bytes: Uint8Array, options: Options, onProgress: Progress) {
  let last = -1;
  let lastStage: Stage | null = null;
  const outcome = await shrinkGif(bytes, options, {
    onProgress: (fraction, stage, done, total) => {
      if (stage === lastStage && fraction - last < 0.01 && fraction < 1) return;
      last = fraction;
      lastStage = stage;
      void onProgress(fraction, stage, done, total);
    },
  });
  return transfer(outcome, [outcome.bytes.buffer]);
}

const api = { shrink };
export type ShrinkWorkerApi = typeof api;
exposeWorker(api);
