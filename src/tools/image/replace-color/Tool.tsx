'use client';

import type { WorkerClient } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import { fields } from './options';
import type { ReplaceWorkerApi } from './replace.worker';
import { s } from './strings';

let workerClient: WorkerClient<ReplaceWorkerApi> | null = null;

async function getWorker() {
  const workerLib = await import('@/lib/worker');
  workerClient ??= workerLib.createWorkerClient<ReplaceWorkerApi>(
    () => new Worker(new URL('./replace.worker.ts', import.meta.url), { type: 'module' }),
  );
  return { worker: workerClient, transfer: workerLib.transfer };
}

async function describe(file: File) {
  const { imageFacts } = await import('@/engines/pixel-effects');
  const facts = await imageFacts(file);
  return facts.animated
    ? s.dimensionsAnimated(facts.width, facts.height)
    : s.dimensions(facts.width, facts.height);
}

export default function ReplaceColor() {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.action}
      zipName="recolored-images.zip"
      dropTitle={s.dropImages}
      dropHint={s.dropHint}
      describe={describe}
      convert={async (file, options, { signal, progress }) => {
        // The replacing runs in the worker; the page loads the checks, pixel engines, and worker
        // client on first image drop/convert.
        const [
          { assertMatched, KEEP_FORMAT, settingsOf, SUFFIX },
          { supportedEncodeTypes },
          { effectOutputName, effectOutputType, encodePixels, extensionFor, readPixels },
          { worker, transfer },
        ] = await Promise.all([
          import('./logic'),
          import('@/engines/image-canvas'),
          import('@/engines/pixel-effects'),
          getWorker(),
        ]);
        const settings = settingsOf(options);
        const { pixels, format } = await readPixels(file, signal);
        const type = effectOutputType(format, await supportedEncodeTypes(), KEEP_FORMAT);
        signal.throwIfAborted();
        progress(null, s.working);
        const result = await worker.run(
          (api) => api.replace(transfer(pixels, [pixels.data.buffer]), settings),
          signal,
        );
        assertMatched(result.matched, options.from);
        signal.throwIfAborted();
        const blob = await encodePixels(result.pixels, type);
        return { name: effectOutputName(file.name, SUFFIX, extensionFor(type)), blob };
      }}
    />
  );
}
