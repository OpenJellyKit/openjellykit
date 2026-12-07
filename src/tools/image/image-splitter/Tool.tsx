'use client';

import { FileConverterShell } from '@/shells';
import { fields } from './options';
import { s } from './strings';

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

export default function ImageSplitter() {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.split}
      zipName="tiles.zip"
      dropTitle={s.dropImageHere}
      describe={describe}
      convert={async (file, options, context) => {
        const { splitImageFile } = await import('./render');
        return splitImageFile(file, options, context);
      }}
    />
  );
}
