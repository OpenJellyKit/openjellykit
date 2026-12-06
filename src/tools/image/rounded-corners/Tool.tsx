'use client';

import {
  checkOutputSize,
  decodeImage,
  encodeCanvas,
  maxCanvasPixels,
  oneAtATime,
  releaseCanvas,
} from '@/engines/image-canvas';
import { context2d, createCanvas, type CanvasLike } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { useWritableFormat, WritableFormatNotice } from '@/ui/image-formats';
import { outputName, outputType, radiusFor, roundedRectPath, WEBP_QUALITY } from './logic';
import { fields as allFields } from './options';
import { s } from './strings';

const describe = oneAtATime(async (file: File) => {
  const image = await decodeImage(file);
  image.close();
  return image.animated
    ? s.dimensionsAnimated(image.width, image.height)
    : s.dimensions(image.width, image.height);
});

/** The format each choice writes, for offering only those this browser writes. */
const TYPE_OF = { png: 'image/png', webp: 'image/webp' } as const;
/** The field's own default (PNG) stays the starting choice. */
const PREFERRED: readonly string[] = [];

export default function RoundedCorners() {
  const format = useWritableFormat(allFields, 'format', TYPE_OF, PREFERRED);
  // A moment on a first visit, while the browser is asked which formats it writes.
  if (!format.fields) return null;
  return (
    <div className="flex flex-col gap-4">
      <WritableFormatNotice format={format} />
      <Rounder fields={format.fields} />
    </div>
  );
}

function Rounder({ fields }: { fields: typeof allFields }) {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.roundCorners}
      zipName="rounded-images.zip"
      dropTitle={s.dropImagesHere}
      describe={describe}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.decoding);
        const image = await decodeImage(file, { signal });
        let canvas: CanvasLike | null = null;
        try {
          const { width, height } = image;
          const radius = radiusFor(image, options);
          checkOutputSize(image, maxCanvasPixels());
          canvas = createCanvas(width, height);
          const context = context2d(canvas);
          context.drawImage(image.bitmap, 0, 0, width, height);
          // Masking with a filled shape is antialiased in every browser; a clip path is not.
          context.globalCompositeOperation = 'destination-in';
          context.beginPath();
          roundedRectPath(context, width, height, radius);
          context.fill();
          signal.throwIfAborted();
          progress(null, s.encoding);
          const type = outputType(options);
          const blob = await encodeCanvas(canvas, { type, quality: WEBP_QUALITY });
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
