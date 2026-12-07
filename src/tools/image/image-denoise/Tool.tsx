'use client';

import type { WorkerClient } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { DenoiseWorkerApi } from './denoise.worker';
import { fields } from './options';
import { s } from './strings';

let workerClient: WorkerClient<DenoiseWorkerApi> | null = null;

async function getWorker() {
  const workerLib = await import('@/lib/worker');
  workerClient ??= workerLib.createWorkerClient<DenoiseWorkerApi>(
    () => new Worker(new URL('./denoise.worker.ts', import.meta.url), { type: 'module' }),
  );
  return { worker: workerClient, ...workerLib };
}

async function describe(file: File) {
  const { imageFacts } = await import('@/engines/pixel-effects');
  const facts = await imageFacts(file);
  return facts.animated
    ? s.dimensionsAnimated(facts.width, facts.height)
    : s.dimensions(facts.width, facts.height);
}

export default function ImageDenoise() {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.action}
      zipName="denoised-images.zip"
      dropTitle={s.dropImagesHere}
      describe={describe}
      convert={async (file, options, { signal, progress }) => {
        const [
          { supportedEncodeTypes },
          { effectOutputName, effectOutputType, encodePixels, extensionFor, readPixels },
          { SUFFIX },
          { worker, transfer, workerCallback },
        ] = await Promise.all([
          import('@/engines/image-canvas'),
          import('@/engines/pixel-effects'),
          import('./logic'),
          getWorker(),
        ]);
        const { pixels, format } = await readPixels(file, signal);
        // Keep the input's format where this browser writes it, so a JPEG stays a JPEG.
        const type = effectOutputType(format, await supportedEncodeTypes(), true);
        signal.throwIfAborted();
        const out = await worker.run(
          (api) =>
            api.denoise(
              transfer(pixels, [pixels.data.buffer]),
              options,
              workerCallback((fraction: number) => progress(fraction, s.working)),
            ),
          signal,
        );
        signal.throwIfAborted();
        const blob = await encodePixels(out, type);
        return { name: effectOutputName(file.name, SUFFIX, extensionFor(type)), blob };
      }}
    />
  );
}
