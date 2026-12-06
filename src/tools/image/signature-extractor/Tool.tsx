'use client';

import {
  decodeImage,
  encodeCanvas,
  oneAtATime,
  releaseCanvas,
  renderToCanvas,
} from '@/engines/image-canvas';
import { context2d, createCanvas } from '@/lib/files';
import { createWorkerClient, transfer } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { ExtractWorkerApi } from './extract.worker';
import { outputName, workingSize } from './logic';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<ExtractWorkerApi>(
  () => new Worker(new URL('./extract.worker.ts', import.meta.url), { type: 'module' }),
);

const describe = oneAtATime(async (file: File) => {
  const image = await decodeImage(file);
  image.close();
  return s.dimensions(image.width, image.height);
});

export default function SignatureExtractor() {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      describe={describe}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.decoding);
        const image = await decodeImage(file, { signal });
        const size = workingSize(image.width, image.height);
        let pixels: Uint8ClampedArray;
        try {
          const canvas = renderToCanvas(image.bitmap, { ...size, fit: 'stretch' });
          pixels = context2d(canvas).getImageData(0, 0, size.width, size.height).data;
          releaseCanvas(canvas);
        } finally {
          image.close();
        }
        progress(null, s.extracting);
        const result = await worker.run(
          (api) =>
            api.extract(transfer(pixels, [pixels.buffer]), size.width, size.height, {
              sensitivity: options.sensitivity,
              ink: options.ink,
              color: options.color,
              despeckle: options.despeckle,
              trim: options.trim,
              padding: options.padding,
            }),
          signal,
        );
        progress(null, s.saving);
        const out = createCanvas(result.width, result.height);
        try {
          context2d(out).putImageData(
            new ImageData(new Uint8ClampedArray(result.data), result.width, result.height),
            0,
            0,
          );
          const blob = await encodeCanvas(out, { type: 'image/png' });
          return { name: outputName(file.name), blob };
        } finally {
          releaseCanvas(out);
        }
      }}
    />
  );
}
