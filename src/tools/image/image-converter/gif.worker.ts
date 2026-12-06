import { exposeWorker, transfer } from '@/lib/worker';
import { encodeStillGif, type StillGif, type StillGifOptions } from './gif';

async function encode(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: StillGifOptions,
): Promise<StillGif> {
  const result = await encodeStillGif(rgba, width, height, options);
  return transfer(result, [result.bytes.buffer]);
}

const api = { encode };
export type GifWorkerApi = typeof api;
exposeWorker(api);
