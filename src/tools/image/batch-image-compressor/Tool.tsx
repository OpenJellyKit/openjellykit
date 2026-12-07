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
    const [{ decodeImage, supportedEncodeTypes }, { describeSource, sameFormatNote }] =
      await Promise.all([import('@/engines/image-canvas'), import('./logic')]);
    if (signal.aborted) return undefined;
    const image = await decodeImage(file, { signal });
    image.close();
    if (signal.aborted) return undefined;
    const note = sameFormatNote(image.format, await supportedEncodeTypes());
    return describeSource(image, image.animated, note);
  });
  describeChain = next.catch(() => undefined);
  return next;
}

/** The format each choice writes ("Same as original" is not one), for offering only those. */
const TYPE_OF = { same: null, jpeg: 'image/jpeg', webp: 'image/webp', png: 'image/png' } as const;
/** The field's own default (Same as original) stays the starting choice: every browser follows it. */
const PREFERRED: readonly string[] = [];

export default function BatchImageCompressor() {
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
      actionLabel={s.compressAll}
      zipName="compressed-images.zip"
      dropTitle={s.dropImages}
      dropHint={s.dropHint}
      describe={describe}
      convert={async (file, options, { signal, progress }) => {
        const [
          { decodeImage, encodeCanvas, releaseCanvas, renderToCanvas, supportedEncodeTypes },
          { searchQualityForBytes },
          { compressedName, planCompression },
        ] = await Promise.all([
          import('@/engines/image-canvas'),
          import('@/engines/image-output'),
          import('./logic'),
        ]);
        const writable = await supportedEncodeTypes();
        const image = await decodeImage(file, { signal });
        let canvas: CanvasLike | null = null;
        try {
          const plan = planCompression(image, options, writable);
          canvas = renderToCanvas(image.bitmap, {
            width: plan.size.width,
            height: plan.size.height,
            background: plan.background,
          });
          image.close();
          signal.throwIfAborted();
          const drawn = canvas;
          let blob: Blob;
          if (plan.aim === 'size') {
            progress(null, s.searching);
            const found = await searchQualityForBytes(
              (quality) => encodeCanvas(drawn, { type: plan.type, quality }),
              plan.maxBytes,
              signal,
            );
            blob = found.blob;
          } else {
            blob = await encodeCanvas(drawn, { type: plan.type, quality: plan.quality });
          }
          signal.throwIfAborted();
          return { name: compressedName(file.name, plan.type), blob };
        } finally {
          image.close();
          if (canvas) releaseCanvas(canvas);
        }
      }}
    />
  );
}
