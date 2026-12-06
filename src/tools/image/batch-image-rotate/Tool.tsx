'use client';

import {
  convertImage,
  decodeImage,
  oneAtATime,
  sniffBlob,
  supportedEncodeTypes,
} from '@/engines/image-canvas';
import { resolveOutputType } from '@/engines/image-output';
import { FileConverterShell } from '@/shells';
import { useWritableFormat, WritableFormatNotice } from '@/ui/image-formats';
import { describeSource, rotatedName, rotationGeometry } from './logic';
import { fields as allFields } from './options';
import { s } from './strings';

const describe = oneAtATime(async (file: File): Promise<string> => {
  const image = await decodeImage(file);
  image.close();
  return describeSource(image, image.animated);
});

/** The format each choice writes (a "keep" choice is not one), for offering only those. */
const TYPE_OF = { same: null, jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;
/** "Same as original" stays the starting choice. */
const PREFERRED: readonly string[] = [];

export default function BatchImageRotate() {
  const format = useWritableFormat(allFields, 'format', TYPE_OF, PREFERRED);
  // A moment on a first visit, while the browser is asked which formats it writes.
  if (!format.fields) return null;
  return (
    <div className="flex flex-col gap-4">
      <WritableFormatNotice format={format} />
      <Rotator fields={format.fields} />
    </div>
  );
}

function Rotator({ fields }: { fields: typeof allFields }) {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.rotateAll}
      zipName="rotated-images.zip"
      dropTitle={s.dropImages}
      dropHint={s.dropHint}
      describe={describe}
      convert={async (file, options, { signal }) => {
        const geometry = rotationGeometry(options);
        const sniffed = await sniffBlob(file);
        const type = resolveOutputType(
          options.format,
          sniffed?.format ?? null,
          await supportedEncodeTypes(),
        );
        const result = await convertImage(file, {
          ...geometry,
          type,
          quality: options.quality,
          signal,
        });
        return { name: rotatedName(file.name, type), blob: result.blob };
      }}
    />
  );
}
