'use client';

import type { DecodedImage } from '@/engines/image-canvas';
import type { WorkerClient } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { LayoutWorkerApi } from './layout.worker';
import { fields } from './options';
import { s } from './strings';

let workerClient: WorkerClient<LayoutWorkerApi> | null = null;

async function getWorker() {
  const { createWorkerClient } = await import('@/lib/worker');
  workerClient ??= createWorkerClient<LayoutWorkerApi>(
    () => new Worker(new URL('./layout.worker.ts', import.meta.url), { type: 'module' }),
  );
  return workerClient;
}

let describeChain: Promise<unknown> = Promise.resolve();

function describe(file: File, { signal }: { signal: AbortSignal }): Promise<string | undefined> {
  const next = describeChain.then(async () => {
    if (signal.aborted) return undefined;
    const { decodeImage } = await import('@/engines/image-canvas');
    if (signal.aborted) return undefined;
    const image = await decodeImage(file, { signal });
    image.close();
    return s.dimensions(image.width, image.height);
  });
  describeChain = next.catch(() => undefined);
  return next;
}

export default function SpriteSheetGenerator() {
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
        const [
          { decodeImage, encodeCanvas, releaseCanvas },
          { context2d, createCanvas },
          { checkArea, classNames, sheetPrefix, spriteCss, spriteJson },
          worker,
        ] = await Promise.all([
          import('@/engines/image-canvas'),
          import('@/lib/files'),
          import('./logic'),
          getWorker(),
        ]);
        const images: DecodedImage[] = [];
        try {
          for (const [index, file] of files.entries()) {
            progress((0.6 * index) / files.length, s.decoding(index + 1, files.length));
            images.push(await decodeImage(file, { signal }));
            checkArea(images);
          }
          const sizes = images.map((image) => ({ width: image.width, height: image.height }));
          const sheet = await worker.run((api) => api.layoutSheet(sizes, options), signal);
          progress(0.8, s.drawing);
          const canvas = createCanvas(sheet.width, sheet.height);
          try {
            const context = context2d(canvas);
            images.forEach((image, index) => {
              const frame = sheet.frames[index];
              if (frame) context.drawImage(image.bitmap, frame.x, frame.y);
            });
            signal.throwIfAborted();
            const png = await encodeCanvas(canvas, { type: 'image/png' });
            const names = files.map((file) => file.name);
            const prefix = sheetPrefix(options.prefix);
            const css = spriteCss(sheet, classNames(names, options.prefix), options.prefix);
            const json = spriteJson(sheet, names, options.prefix);
            return [
              { name: `${prefix}.png`, blob: png },
              { name: `${prefix}.css`, blob: new Blob([css], { type: 'text/css' }) },
              { name: `${prefix}.json`, blob: new Blob([json], { type: 'application/json' }) },
            ];
          } finally {
            releaseCanvas(canvas);
          }
        } finally {
          images.forEach((image) => image.close());
        }
      }}
    />
  );
}
