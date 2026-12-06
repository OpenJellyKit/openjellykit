import { exposeWorker, transfer } from '@/lib/worker';
import { changeSpeed } from './logic';
import type { Options } from './options';

/** Rebuilding frames is a pixel loop over the whole animation, so it runs here, off the page. */
async function change(
  bytes: Uint8Array,
  options: Options,
  onProgress: (done: number, total: number) => void,
): Promise<Uint8Array> {
  const out = await changeSpeed(bytes, options, {
    onProgress: (done, total) => void onProgress(done, total),
  });
  return transfer(out, [out.buffer]);
}

const api = { change };
export type SpeedWorkerApi = typeof api;
exposeWorker(api);
