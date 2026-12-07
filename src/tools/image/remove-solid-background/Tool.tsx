'use client';

import type { WorkerClient } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { KeyWorkerApi } from './key.worker';
import { fields } from './options';
import { s } from './strings';

let workerClient: WorkerClient<KeyWorkerApi> | null = null;

async function getWorker() {
  const workerLib = await import('@/lib/worker');
  workerClient ??= workerLib.createWorkerClient<KeyWorkerApi>(
    () => new Worker(new URL('./key.worker.ts', import.meta.url), { type: 'module' }),
  );
  return { worker: workerClient, transfer: workerLib.transfer };
}

let describeChain: Promise<unknown> = Promise.resolve();

function describe(file: File, { signal }: { signal: AbortSignal }): Promise<string | undefined> {
  const next = describeChain.then(async () => {
    if (signal.aborted) return undefined;
    const { decodeImage } = await import('@/engines/image-canvas');
    if (signal.aborted) return undefined;
    const image = await decodeImage(file, { signal });
    image.close();
    return image.animated
      ? s.dimensionsAnimated(image.width, image.height)
      : s.dimensions(image.width, image.height);
  });
  describeChain = next.catch(() => undefined);
  return next;
}

const STAGE_LABEL = { decode: s.decoding, edit: s.keying, encode: s.encoding } as const;

export default function RemoveSolidBackground() {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.action}
      zipName="transparent-images.zip"
      dropTitle={s.dropImagesHere}
      describe={describe}
      convert={async (file, options, { signal, progress }) => {
        const [{ editPixels }, { outputName }, { worker, transfer }] = await Promise.all([
          import('@/engines/image-keying'),
          import('./logic'),
          getWorker(),
        ]);
        const result = await editPixels(
          file,
          async ({ data, width, height }) => {
            const keyed = await worker.run(
              (api) => api.key(transfer(data, [data.buffer]), width, height, options),
              signal,
            );
            return keyed.data;
          },
          { signal, onStage: (stage) => progress(null, STAGE_LABEL[stage]) },
        );
        return { name: outputName(file.name), blob: result.blob };
      }}
    />
  );
}
