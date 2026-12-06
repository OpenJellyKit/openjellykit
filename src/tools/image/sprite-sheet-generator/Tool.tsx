'use client';

import {
  decodeImage,
  encodeCanvas,
  oneAtATime,
  releaseCanvas,
  type DecodedImage,
} from '@/engines/image-canvas';
import { context2d, createCanvas } from '@/lib/files';
import { createWorkerClient } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { LayoutWorkerApi } from './layout.worker';
import { checkArea, classNames, sheetPrefix, spriteCss, spriteJson } from './logic';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<LayoutWorkerApi>(
  () => new Worker(new URL('./layout.worker.ts', import.meta.url), { type: 'module' }),
);

const describe = oneAtATime(async (file: File): Promise<string> => {
  const image = await decodeImage(file);
  image.close();
  return s.dimensions(image.width, image.height);
});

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
