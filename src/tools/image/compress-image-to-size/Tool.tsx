'use client';

import {
  decodeImage,
  encodeCanvas,
  oneAtATime,
  releaseCanvas,
  renderToCanvas,
  supportedEncodeTypes,
  type Size,
} from '@/engines/image-canvas';
import { resolveOutputType } from '@/engines/image-output';
import { FileConverterShell } from '@/shells';
import { useWritableFormat, WritableFormatNotice } from '@/ui/image-formats';
import { describeSource, fitToBytes, sizedName, targetBytes } from './logic';
import { fields as allFields } from './options';
import { s } from './strings';

const describe = oneAtATime(async (file: File): Promise<string> => {
  const image = await decodeImage(file);
  image.close();
  return describeSource(image, image.animated);
});

/** The format each choice writes, for offering only those this browser writes. */
const TYPE_OF = { jpeg: 'image/jpeg', webp: 'image/webp' } as const;
const PREFERRED = ['jpeg', 'webp'] as const;

export default function CompressImageToSize() {
  const format = useWritableFormat(allFields, 'format', TYPE_OF, PREFERRED);
  // A moment on a first visit, while the browser is asked which formats it writes.
  if (!format.fields) return null;
  return (
    <div className="flex flex-col gap-4">
      <WritableFormatNotice format={format} />
      <Compressor fields={format.fields} />
    </div>
  );
}

function Compressor({ fields }: { fields: typeof allFields }) {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.action}
      zipName="compressed-images.zip"
      dropTitle={s.dropImages}
      dropHint={s.dropHint}
      describe={describe}
      convert={async (file, options, { signal, progress }) => {
        const maxBytes = targetBytes(options.targetKb);
        const type = resolveOutputType(options.format, null, await supportedEncodeTypes());
        const background = type === 'image/jpeg' ? options.background : '';
        const image = await decodeImage(file, { signal });
        const held: { canvas: ReturnType<typeof renderToCanvas> | null } = { canvas: null };
        try {
          // One drawing per size tried; every quality at that size reuses it.
          const drawnAt = (size: Size) => {
            const current = held.canvas;
            if (current && current.width === size.width && current.height === size.height) {
              return current;
            }
            if (current) releaseCanvas(current);
            held.canvas = null;
            const next = renderToCanvas(image.bitmap, {
              width: size.width,
              height: size.height,
              fit: 'stretch',
              background: background || undefined,
            });
            held.canvas = next;
            return next;
          };
          const result = await fitToBytes(
            image,
            {
              maxBytes,
              minQuality: options.minQuality,
              allowResize: options.allowResize,
            },
            (size, quality) => {
              progress(null, s.trying(size.width, size.height, quality));
              return encodeCanvas(drawnAt(size), { type, quality });
            },
            signal,
          );
          signal.throwIfAborted();
          return { name: sizedName(file.name, type, options.targetKb), blob: result.blob };
        } finally {
          image.close();
          if (held.canvas) releaseCanvas(held.canvas);
        }
      }}
    />
  );
}
