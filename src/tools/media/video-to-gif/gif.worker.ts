import { encodeGif, type GifFrame, type GifOptions } from '@/engines/gif-encode';
import { exposeWorker, transfer } from '@/lib/worker';

/** Quantising and compressing every frame is the slow part, so it runs here, off the page. */
async function encode(
  frames: GifFrame[],
  options: GifOptions,
  onProgress: (fraction: number) => void,
): Promise<Uint8Array> {
  const bytes = await encodeGif(frames, options, {
    onProgress: (fraction) => void onProgress(fraction),
  });
  return transfer(bytes, [bytes.buffer]);
}

const api = { encode };
export type GifWorkerApi = typeof api;
exposeWorker(api);
