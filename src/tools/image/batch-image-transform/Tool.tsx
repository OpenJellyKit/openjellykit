'use client';

import {
  checkOutputSize,
  decodeImage,
  encodeCanvas,
  maxCanvasPixels,
  oneAtATime,
  releaseCanvas,
  supportedEncodeTypes,
} from '@/engines/image-canvas';
import { context2d, createCanvas, type CanvasLike } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { useWritableFormat, WritableFormatNotice } from '@/ui/image-formats';
import { fillFor, outputName, outputType, planTransform, qualityFor } from './logic';
import { fields as allFields } from './options';
import { s } from './strings';

const describe = oneAtATime(async (file: File) => {
  const image = await decodeImage(file);
  image.close();
  return image.animated
    ? s.dimensionsAnimated(image.width, image.height)
    : s.dimensions(image.width, image.height);
});

/** The format each choice writes (a "keep" choice is not one), for offering only those. */
const TYPE_OF = { keep: null, png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' } as const;
/** "Keep format" stays the starting choice. */
const PREFERRED: readonly string[] = [];

export default function BatchImageTransform() {
  const format = useWritableFormat(allFields, 'format', TYPE_OF, PREFERRED);
  // A moment on a first visit, while the browser is asked which formats it writes.
  if (!format.fields) return null;
  return (
    <div className="flex flex-col gap-4">
      <WritableFormatNotice format={format} />
      <Transformer fields={format.fields} />
    </div>
  );
}

function Transformer({ fields }: { fields: typeof allFields }) {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.transformImages}
      zipName="transformed-images.zip"
      dropTitle={s.dropImagesHere}
      describe={describe}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.decoding);
        const image = await decodeImage(file, { signal });
        let canvas: CanvasLike | null = null;
        try {
          const type = outputType(options, image.format, await supportedEncodeTypes());
          const plan = planTransform(image, options);
          checkOutputSize(plan, maxCanvasPixels());
          canvas = createCanvas(plan.width, plan.height);
          const context = context2d(canvas);
          const fill = fillFor(plan, options, type);
          if (fill) {
            context.fillStyle = fill.color;
            for (const r of fill.rects) context.fillRect(r.x, r.y, r.width, r.height);
          }
          context.imageSmoothingEnabled = true;
          context.imageSmoothingQuality = 'high';
          context.setTransform(...plan.matrix);
          context.drawImage(image.bitmap, 0, 0, image.width, image.height);
          context.setTransform(1, 0, 0, 1, 0, 0);
          signal.throwIfAborted();
          progress(null, s.encoding);
          const blob = await encodeCanvas(canvas, { type, quality: qualityFor(options) });
          signal.throwIfAborted();
          return { name: outputName(file.name, type), blob };
        } finally {
          image.close();
          if (canvas) releaseCanvas(canvas);
        }
      }}
    />
  );
}
