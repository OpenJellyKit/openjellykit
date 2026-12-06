'use client';

import { oneAtATime } from '@/engines/image-canvas';
import type { ImageBlock } from '@/engines/pdf-compose';
import { canRetry, describeError, isAbortError, ToolError } from '@/lib/errors';
import { bytesToBlob, readBytes } from '@/lib/files';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { ImagesWorkerApi } from './images.worker';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<ImagesWorkerApi>(
  () => new Worker(new URL('./images.worker.ts', import.meta.url), { type: 'module' }),
);

const describe = oneAtATime(async (file: File) => {
  const { sniffBlob } = await import('@/engines/image-canvas');
  const sniffed = await sniffBlob(file);
  return sniffed?.width && sniffed.height ? s.dimensions(sniffed.width, sniffed.height) : undefined;
});

export default function ImagesToPdf() {
  return (
    <FileConverterShell
      mode="combine"
      fields={fields}
      thumbnails
      actionLabel={s.makePdf}
      dropTitle={s.dropImages}
      dropHint={s.dropHint}
      describe={describe}
      combine={async (files, options, { signal, progress }) => {
        // Decoding needs the page's canvas (HEIC, WebP and the rest are redrawn there);
        // JPEG and PNG pass through untouched. pdf-lib then runs in a worker.
        // Loaded on first use: decoding pulls in the image and metadata engines.
        const [{ imageBlock }, { checkImage, imageBuffers, pdfName, planPages, uprightSize }] =
          await Promise.all([import('@/engines/pdf-compose'), import('./logic')]);
        const images: ImageBlock[] = [];
        for (const [index, file] of files.entries()) {
          signal.throwIfAborted();
          progress((index / files.length) * 0.5, s.reading(index + 1, files.length));
          let image: ImageBlock;
          try {
            image = await imageBlock(await readBytes(file), { signal });
          } catch (error) {
            if (isAbortError(error) || canRetry(error)) throw error;
            throw new ToolError(s.unreadable(file.name), {
              detail: describeError(error).message,
              cause: error,
            });
          }
          checkImage(image, file.name);
          images.push(image);
        }
        const plan = planPages(images.map(uprightSize), options);
        progress(0.5, s.writing);
        const bytes = await worker.run(
          (api) =>
            api.build(
              // Moved, not copied; each run reads the files again.
              transfer(images, imageBuffers(images)),
              plan,
              workerCallback((fraction: number) => progress(0.5 + fraction * 0.5, s.writing)),
            ),
          signal,
        );
        return {
          name: pdfName(files.map((file) => file.name)),
          blob: bytesToBlob(bytes, 'application/pdf'),
        };
      }}
    />
  );
}
