'use client';

import type { OutputFile } from '@/lib/files';
import type { WorkerClient } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { LutWorkerApi } from './lut.worker';
import { fields } from './options';
import { s } from './strings';

let workerClient: WorkerClient<LutWorkerApi> | null = null;

async function getWorker() {
  const workerLib = await import('@/lib/worker');
  workerClient ??= workerLib.createWorkerClient<LutWorkerApi>(
    () => new Worker(new URL('./lut.worker.ts', import.meta.url), { type: 'module' }),
  );
  return { worker: workerClient, ...workerLib };
}

async function describe(file: File) {
  const { describeLut, isCubeFile } = await import('./logic');
  if (isCubeFile(file)) {
    try {
      const [{ readText }, { worker }] = await Promise.all([import('@/lib/files'), getWorker()]);
      const text = await readText(file);
      return describeLut(await worker.run((api) => api.inspect(text)));
    } catch {
      return s.lutUnreadable;
    }
  }
  const { imageFacts } = await import('@/engines/pixel-effects');
  const facts = await imageFacts(file);
  return facts.animated
    ? s.dimensionsAnimated(facts.width, facts.height)
    : s.dimensions(facts.width, facts.height);
}

export default function LutColorGrading() {
  return (
    <FileConverterShell
      mode="combine"
      fields={fields}
      thumbnails
      actionLabel={s.action}
      zipName="graded-images.zip"
      dropTitle={s.dropFiles}
      dropHint={s.dropHint}
      describe={describe}
      combine={async (files, options, { signal, progress }) => {
        const [
          { supportedEncodeTypes },
          { effectOutputName, effectOutputType, encodePixels, extensionFor, readPixels },
          { ToolError },
          { readText },
          { KEEP_FORMAT, sortInputs, SUFFIX },
          { worker, transfer, workerCallback },
        ] = await Promise.all([
          import('@/engines/image-canvas'),
          import('@/engines/pixel-effects'),
          import('@/lib/errors'),
          import('@/lib/files'),
          import('./logic'),
          getWorker(),
        ]);
        const { images, cube } = sortInputs(files);
        progress(null, s.readingLut);
        const text = cube ? await readText(cube) : null;
        signal.throwIfAborted();
        const prepare = () =>
          worker.run(
            (api) => (text === null ? api.prepareLook(options.look) : api.prepareCube(text)),
            signal,
          );
        let { id: lutId } = await prepare();
        const writable = await supportedEncodeTypes();
        const outputs: OutputFile[] = [];
        for (const [index, image] of images.entries()) {
          const total = images.length;
          progress(index / total, s.grading(index + 1, total));
          const { pixels, format } = await readPixels(image, signal);
          const type = effectOutputType(format, writable, KEEP_FORMAT);
          const onProgress = workerCallback((fraction: number) =>
            progress((index + fraction) / total, s.grading(index + 1, total)),
          );
          let result = await worker.run(
            (api) =>
              api.apply(
                transfer(pixels, [pixels.data.buffer]),
                lutId,
                options.intensity,
                onProgress,
              ),
            signal,
          );
          if (!result.hit) {
            // Worker restarted and dropped its LUT cache; re-prepare and retry with returned pixels.
            ({ id: lutId } = await prepare());
            const returned = result.pixels;
            result = await worker.run(
              (api) =>
                api.apply(
                  transfer(returned, [returned.data.buffer]),
                  lutId,
                  options.intensity,
                  onProgress,
                ),
              signal,
            );
            if (!result.hit) throw new ToolError(s.lutUnreadable);
          }
          signal.throwIfAborted();
          outputs.push({
            name: effectOutputName(image.name, SUFFIX, extensionFor(type)),
            blob: await encodePixels(result.pixels, type),
          });
        }
        return outputs;
      }}
    />
  );
}
