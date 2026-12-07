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

/** The format each choice writes, for offering only those this browser writes. */
const TYPE_OF = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' } as const;
/** The field's own default (PNG) stays the starting choice. */
const PREFERRED: readonly string[] = [];

export default function ImageCombiner() {
  const format = useWritableFormat(allFields, 'format', TYPE_OF, PREFERRED);
  // A moment on a first visit, while the browser is asked which formats it writes.
  if (!format.fields) return null;
  return (
    <div className="flex flex-col gap-4">
      <WritableFormatNotice format={format} />
      <Combiner fields={format.fields} />
    </div>
  );
}

function Combiner({ fields }: { fields: typeof allFields }) {
  return (
    <FileConverterShell
      mode="combine"
      fields={fields}
      thumbnails
      actionLabel={s.combine}
      dropTitle={s.dropImagesHere}
      dropHint={s.dropHint}
      describe={describe}
      combine={async (files, options, { signal, progress }) => {
        const [
          {
            checkOutputSize,
            decodeImage,
            drawSmooth,
            encodeCanvas,
            maxCanvasPixels,
            releaseCanvas,
          },
          { context2d, createCanvas },
          { backgroundFor, outputName, outputType, planFor },
        ] = await Promise.all([
          import('@/engines/image-canvas'),
          import('@/lib/files'),
          import('./logic'),
        ]);
        const total = files.length;
        // Measure first and decode again to draw, so only one picture is in memory at a time.
        const sizes = [];
        for (const [index, file] of files.entries()) {
          progress((index / total) * 0.3, s.measuring(index + 1, total));
          const image = await decodeImage(file, { signal });
          sizes.push({ width: image.width, height: image.height });
          image.close();
        }
        const plan = planFor(sizes, options);
        checkOutputSize(plan, maxCanvasPixels());
        let canvas: CanvasLike | null = null;
        try {
          canvas = createCanvas(plan.width, plan.height);
          const context = context2d(canvas);
          const background = backgroundFor(options);
          if (background) {
            context.fillStyle = background;
            context.fillRect(0, 0, plan.width, plan.height);
          }
          context.imageSmoothingEnabled = true;
          context.imageSmoothingQuality = 'high';
          for (const [index, file] of files.entries()) {
            progress(0.3 + (index / total) * 0.6, s.drawing(index + 1, total));
            const image = await decodeImage(file, { signal });
            const place = plan.placements[index]!;
            try {
              // Halves a large photo first, so it is not aliased in Firefox.
              drawSmooth(context, image.bitmap, place.x, place.y, place.width, place.height);
            } finally {
              image.close();
            }
          }
          progress(0.9, s.saving);
          const type = outputType(options.format);
          const blob = await encodeCanvas(canvas, { type, quality: options.quality });
          signal.throwIfAborted();
          return { name: outputName(options.layout, options.format), blob };
        } finally {
          if (canvas) releaseCanvas(canvas);
        }
      }}
    />
  );
}
