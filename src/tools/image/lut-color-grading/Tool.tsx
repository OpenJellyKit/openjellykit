'use client';

import { supportedEncodeTypes } from '@/engines/image-canvas';
import {
  effectOutputName,
  effectOutputType,
  encodePixels,
  extensionFor,
  imageFacts,
  readPixels,
} from '@/engines/pixel-effects';
import { readText, type OutputFile } from '@/lib/files';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import { describeLut, isCubeFile, KEEP_FORMAT, sortInputs, SUFFIX } from './logic';
import type { LutWorkerApi } from './lut.worker';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<LutWorkerApi>(
  () => new Worker(new URL('./lut.worker.ts', import.meta.url), { type: 'module' }),
);

async function describe(file: File) {
  if (isCubeFile(file)) {
    try {
      const text = await readText(file);
      return describeLut(await worker.run((api) => api.parse(text)));
    } catch {
      return s.lutUnreadable;
    }
  }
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
        const { images, cube } = sortInputs(files);
        progress(null, s.readingLut);
        const text = cube ? await readText(cube) : null;
        signal.throwIfAborted();
        const lut = await worker.run(
          (api) => (text === null ? api.look(options.look) : api.parse(text)),
          signal,
        );
        const writable = await supportedEncodeTypes();
        const outputs: OutputFile[] = [];
        for (const [index, image] of images.entries()) {
          const total = images.length;
          progress(index / total, s.grading(index + 1, total));
          const { pixels, format } = await readPixels(image, signal);
          const type = effectOutputType(format, writable, KEEP_FORMAT);
          const graded = await worker.run(
            (api) =>
              api.apply(
                transfer(pixels, [pixels.data.buffer]),
                lut,
                options.intensity,
                workerCallback((fraction: number) =>
                  progress((index + fraction) / total, s.grading(index + 1, total)),
                ),
              ),
            signal,
          );
          signal.throwIfAborted();
          outputs.push({
            name: effectOutputName(image.name, SUFFIX, extensionFor(type)),
            blob: await encodePixels(graded, type),
          });
        }
        return outputs;
      }}
    />
  );
}
