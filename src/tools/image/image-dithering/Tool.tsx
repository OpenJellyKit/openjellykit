'use client';

import { effectOutputName, encodePixels, imageFacts, readPixels } from '@/engines/pixel-effects';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { DitherWorkerApi } from './dither.worker';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<DitherWorkerApi>(
  () => new Worker(new URL('./dither.worker.ts', import.meta.url), { type: 'module' }),
);

async function describe(file: File) {
  const facts = await imageFacts(file);
  return facts.animated
    ? s.dimensionsAnimated(facts.width, facts.height)
    : s.dimensions(facts.width, facts.height);
}

export default function ImageDithering() {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.action}
      zipName="dithered-images.zip"
      dropTitle={s.dropImagesHere}
      describe={describe}
      convert={async (file, options, { signal, progress }) => {
        // The dithering itself runs in the worker: the page needs only the palette check
        // and the file name from logic.ts, so it loads them (and the quantizer they sit
        // beside, about 6 KB gzip) with the first image instead of with the page.
        const { parsePalette, SUFFIX } = await import('./logic');
        // Checked here first so a mistyped colour is reported before any decoding.
        if (options.palette === 'custom') parsePalette(options.custom);
        const { pixels } = await readPixels(file, signal);
        signal.throwIfAborted();
        const out = await worker.run(
          (api) =>
            api.dither(
              transfer(pixels, [pixels.data.buffer]),
              options,
              workerCallback((fraction: number) => progress(fraction, s.working)),
            ),
          signal,
        );
        signal.throwIfAborted();
        const blob = await encodePixels(out, 'image/png');
        return { name: effectOutputName(file.name, SUFFIX, 'png'), blob };
      }}
    />
  );
}
