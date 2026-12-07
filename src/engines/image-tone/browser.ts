import { supportedEncodeTypes, type EncodeType } from '@/engines/image-canvas';
import { effectOutputType, encodePixels, extensionFor, readPixels } from '@/engines/pixel-effects';
import { transfer } from '@/lib/worker';
import type { Balance, Gains } from './balance';
import type { Histogram } from './tone';
import { applyLutsInWorker, toneWorker } from './worker-client';

export { applyLutsInWorker };

export type FileHistogram = {
  histogram: Histogram;
  width: number;
  height: number;
  animated: boolean;
};

/** Decodes the first frame of a picture, upright, and counts its tones in the worker. */
export async function fileHistogram(file: Blob, signal?: AbortSignal): Promise<FileHistogram> {
  const { pixels, animated } = await readPixels(file, signal);
  const { width, height } = pixels;
  signal?.throwIfAborted();
  const result = await toneWorker.run(
    (api) => api.histogram(transfer(pixels, [pixels.data.buffer])),
    signal,
  );
  return { histogram: result, width, height, animated };
}

export type ToneFile = { blob: Blob; type: EncodeType; extension: string; gains: Gains };

/**
 * Decode, correct the colour balance in the worker, encode. `keepFormat` saves in the input's
 * format where the browser writes it, otherwise PNG. Aborting the signal stops the worker at once.
 */
export async function whiteBalanceFile(
  file: Blob,
  balance: Balance,
  options: { keepFormat: boolean; signal?: AbortSignal },
): Promise<ToneFile> {
  const { signal } = options;
  const { pixels, format } = await readPixels(file, signal);
  const type = effectOutputType(format, await supportedEncodeTypes(), options.keepFormat);
  signal?.throwIfAborted();
  const result = await toneWorker.run(
    (api) => api.whiteBalance(transfer(pixels, [pixels.data.buffer]), balance),
    signal,
  );
  signal?.throwIfAborted();
  return {
    blob: await encodePixels(result.pixels, type),
    type,
    extension: extensionFor(type),
    gains: result.gains,
  };
}
