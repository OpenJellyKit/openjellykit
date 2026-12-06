'use client';

import { decodeImage, oneAtATime, releaseCanvas, renderToCanvas } from '@/engines/image-canvas';
import type { GifFrame } from '@/engines/gif-encode';
import { assertCanvasTrustworthy, context2d } from '@/lib/files';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { GifWorkerApi } from './gif.worker';
import { checkMemory, frameDelays, gifOptions, outputSize, type Size } from './logic';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<GifWorkerApi>(
  () => new Worker(new URL('./gif.worker.ts', import.meta.url), { type: 'module' }),
);

/*
 * A GIF is at most 1024 px, so a phone that opens a very large photo at a reduced size (Chrome on
 * Android) still has more than enough pixels: such a decode is accepted, and the real size shown.
 */
const DECODE = { allowReduced: true } as const;

const describe = oneAtATime(async (file: File): Promise<string> => {
  const image = await decodeImage(file, DECODE);
  image.close();
  const { width, height } = image.reducedFrom ?? image;
  return s.dimensions(width, height);
});

export default function GifMaker() {
  return (
    <FileConverterShell
      mode="combine"
      fields={fields}
      thumbnails
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      describe={describe}
      combine={async (files, options, { signal, progress }) => {
        // Fingerprinting protection would hand back noise for every frame: refuse before the work.
        assertCanvasTrustworthy();
        const delays = frameDelays(options.delays, files.length, options.delay);
        const frames: GifFrame[] = [];
        let size: Size | null = null;
        for (const [index, file] of files.entries()) {
          progress((0.4 * index) / files.length, s.reading(index + 1, files.length));
          const image = await decodeImage(file, { ...DECODE, signal });
          try {
            if (!size) {
              size = outputSize(image.reducedFrom ?? image, options.size);
              checkMemory(files.length, size);
            }
            const canvas = renderToCanvas(image.bitmap, {
              ...size,
              fit: options.fit,
              background: options.background,
            });
            const { data } = context2d(canvas).getImageData(0, 0, size.width, size.height);
            releaseCanvas(canvas);
            frames.push({ rgba: data, delayMs: delays[index] ?? options.delay });
          } finally {
            image.close();
          }
        }
        // With no frames there is no size; the encoder then says a frame is needed.
        const gifSize = size ?? { width: 1, height: 1 };
        progress(0.4, s.encoding);
        const bytes = await worker.run(
          (api) =>
            api.encode(
              transfer(
                frames,
                frames.map((frame) => frame.rgba.buffer as ArrayBuffer),
              ),
              gifOptions(options, gifSize),
              workerCallback((fraction: number) => progress(0.4 + 0.6 * fraction, s.encoding)),
            ),
          signal,
        );
        return {
          name: 'animation.gif',
          blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/gif' }),
        };
      }}
    />
  );
}
