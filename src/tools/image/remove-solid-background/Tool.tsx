'use client';

import { decodeImage, oneAtATime } from '@/engines/image-canvas';
import { editPixels } from '@/engines/image-keying';
import { createWorkerClient, transfer } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { KeyWorkerApi } from './key.worker';
import { outputName } from './logic';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<KeyWorkerApi>(
  () => new Worker(new URL('./key.worker.ts', import.meta.url), { type: 'module' }),
);

const describe = oneAtATime(async (file: File) => {
  const image = await decodeImage(file);
  image.close();
  return image.animated
    ? s.dimensionsAnimated(image.width, image.height)
    : s.dimensions(image.width, image.height);
});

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
