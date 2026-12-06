'use client';

import {
  convertImage,
  decodeImage,
  oneAtATime,
  sniffBlob,
  supportedEncodeTypes,
} from '@/engines/image-canvas';
import { FileConverterShell } from '@/shells';
import { flips, outputName, outputType, QUALITY } from './logic';
import { fields } from './options';
import { s } from './strings';

const describe = oneAtATime(async (file: File) => {
  const image = await decodeImage(file);
  image.close();
  return image.animated
    ? s.dimensionsAnimated(image.width, image.height)
    : s.dimensions(image.width, image.height);
});

export default function ImageFlipper() {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.flipImages}
      zipName="flipped-images.zip"
      dropTitle={s.dropImagesHere}
      describe={describe}
      convert={async (file, options, { signal }) => {
        const sniffed = await sniffBlob(file);
        const type = outputType(sniffed?.format ?? null, await supportedEncodeTypes());
        const result = await convertImage(file, {
          type,
          quality: QUALITY,
          ...flips(options.direction),
          signal,
        });
        return { name: outputName(file.name, options.direction, type), blob: result.blob };
      }}
    />
  );
}
