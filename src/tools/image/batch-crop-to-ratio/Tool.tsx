'use client';

import type { CanvasLike } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { useWritableFormat, WritableFormatNotice } from '@/ui/image-formats';
import { fields as allFields } from './options';
import { s } from './strings';

let describeChain: Promise<unknown> = Promise.resolve();

function describe(file: File, { signal }: { signal: AbortSignal }): Promise<string | undefined> {
  const next = describeChain.then(async () => {
    if (signal.aborted) return undefined;
    const [{ decodeImage }, { describeSource }] = await Promise.all([
      import('@/engines/image-canvas'),
      import('./logic'),
    ]);
    if (signal.aborted) return undefined;
    const image = await decodeImage(file, { signal });
    image.close();
    return describeSource(image, image.animated);
  });
  describeChain = next.catch(() => undefined);
  return next;
}

/** The format each choice writes (a "keep" choice is not one), for offering only those. */
const TYPE_OF = { same: null, jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;
/** "Same as original" stays the starting choice. */
const PREFERRED: readonly string[] = [];

export default function BatchCropToRatio() {
  const format = useWritableFormat(allFields, 'format', TYPE_OF, PREFERRED);
  // A moment on a first visit, while the browser is asked which formats it writes.
  if (!format.fields) return null;
  return (
    <div className="flex flex-col gap-4">
      <WritableFormatNotice format={format} />
      <Cropper fields={format.fields} />
    </div>
  );
}

function Cropper({ fields }: { fields: typeof allFields }) {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.cropAll}
      zipName="cropped-images.zip"
      dropTitle={s.dropImages}
      dropHint={s.dropHint}
      describe={describe}
      convert={async (file, options, { signal }) => {
        const [
          { decodeImage, encodeCanvas, releaseCanvas, renderToCanvas, supportedEncodeTypes },
          { resolveOutputType },
          { croppedName, cropRect, ratioOf },
        ] = await Promise.all([
          import('@/engines/image-canvas'),
          import('@/engines/image-output'),
          import('./logic'),
        ]);
        const ratio = ratioOf(options);
        const writable = await supportedEncodeTypes();
        const image = await decodeImage(file, { signal });
        let cropped: ImageBitmap | null = null;
        let canvas: CanvasLike | null = null;
        try {
          const type = resolveOutputType(options.format, image.format, writable);
          const rect = cropRect(image, ratio, options.focusX, options.focusY);
          // Cropping the bitmap keeps the drawing in the engine, which has no source rectangle.
          cropped = await createImageBitmap(image.bitmap, rect.x, rect.y, rect.width, rect.height);
          image.close();
          signal.throwIfAborted();
          canvas = renderToCanvas(cropped, {
            background: type === 'image/jpeg' ? '#ffffff' : undefined,
          });
          const blob = await encodeCanvas(canvas, { type, quality: options.quality });
          signal.throwIfAborted();
          return { name: croppedName(file.name, type), blob };
        } finally {
          image.close();
          cropped?.close();
          if (canvas) releaseCanvas(canvas);
        }
      }}
    />
  );
}
