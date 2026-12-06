'use client';

import { useMemo } from 'react';
import {
  assertDecodedCovers,
  checkOutputSize,
  decodeImage,
  ENCODE_INFO,
  encodeCanvas,
  hasTransparency,
  LARGE_CANVAS_PIXELS,
  maxCanvasPixels,
  releaseCanvas,
  renderToCanvas,
  supportedEncodeTypes,
} from '@/engines/image-canvas';
import { context2d, createCanvas, type CanvasLike } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { useWritableFormat, WritableFormatNotice } from '@/ui/image-formats';
import {
  background,
  outputFormat,
  outputName,
  placement,
  PREFERRED,
  targetSize,
  TYPE_OF,
  type ResizeOptions,
  type ShapeFit,
  type Size,
} from './logic';
import { s } from './strings';
import { fields } from './options';

/*
 * The decode is bounded by memory, not by this browser's canvas: a large photo can still be made
 * smaller here. The canvas limit is checked when the result is drawn. A phone may open a very
 * large photo at a reduced size; the real size is what the list shows and what sizes are
 * worked out from.
 */
const DECODE = { allowReduced: true, maxPixels: LARGE_CANVAS_PIXELS } as const;

export default function ImageResizer() {
  const format = useWritableFormat(fields, 'format', TYPE_OF, PREFERRED);
  const narrowed = format.fields;
  const shown = useMemo(() => {
    if (!narrowed || !format.unwritable.includes('image/webp')) return narrowed;
    // "Same as original" cannot keep WebP here; say what it writes instead, under the choice.
    const help = s.sameFallback(ENCODE_INFO['image/webp'].label);
    return { ...narrowed, format: { ...narrowed.format, help } };
  }, [narrowed, format.unwritable]);
  // A moment on a first visit, while the browser is asked which formats it writes.
  if (!shown) return null;
  return (
    <div className="flex flex-col gap-4">
      <WritableFormatNotice format={format} />
      <FileConverterShell
        fields={shown}
        thumbnails
        actionLabel={s.resizeImages}
        zipName="resized-images.zip"
        dropTitle={s.dropImagesHere}
        describe={async (file) => {
          const image = await decodeImage(file, DECODE);
          image.close();
          const real = image.reducedFrom ?? image;
          const text = s.dimensions(real.width, real.height);
          return image.reducedFrom ? s.openedAt(text, image.width, image.height) : text;
        }}
        convert={async (file, options, { signal }) => {
          const writable = await supportedEncodeTypes();
          const image = await decodeImage(file, { ...DECODE, signal });
          let canvas: CanvasLike | null = null;
          try {
            const size = targetSize(image.reducedFrom ?? image, options);
            assertDecodedCovers(image, size);
            const asked = outputFormat(file.type, options.format, writable, () => false);
            // A JPEG chosen by the person is laid on white; one that stands in for a format this
            // browser cannot write is chosen only for a picture with no transparency.
            const fallback = asked.mime !== outputFormat(file.type, options.format).mime;
            canvas =
              options.mode === 'exact' && options.fit !== 'stretch'
                ? drawPlaced(image.bitmap, size, fallback ? 'image/png' : asked.mime, options)
                : renderToCanvas(image.bitmap, {
                    width: size.width,
                    height: size.height,
                    background: asked.mime === 'image/jpeg' && !fallback ? '#ffffff' : undefined,
                  });
            const drawn = canvas;
            const resolved = outputFormat(file.type, options.format, writable, () =>
              hasTransparency(drawn),
            );
            signal.throwIfAborted();
            const blob = await encodeCanvas(canvas, {
              type: resolved.mime,
              quality: options.quality,
            });
            return { name: outputName(file.name, size, resolved.extension), blob };
          } finally {
            image.close();
            if (canvas) releaseCanvas(canvas);
          }
        }}
      />
    </div>
  );
}

/** Exact size by fill or pad: the part of the picture `placement` chooses, on painted borders. */
function drawPlaced(
  bitmap: ImageBitmap,
  size: Size,
  mime: string,
  options: ResizeOptions & { fit: ShapeFit; padColor: string; transparentPad: boolean },
): CanvasLike {
  checkOutputSize(size, maxCanvasPixels());
  const { from, to } = placement(bitmap, size, options.fit);
  const canvas = createCanvas(size.width, size.height);
  const context = context2d(canvas);
  const fill = background(mime, size, to, options);
  if (fill) {
    context.fillStyle = fill.color;
    for (const r of fill.rects) context.fillRect(r.x, r.y, r.width, r.height);
  }
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    bitmap,
    from.x,
    from.y,
    from.width,
    from.height,
    to.x,
    to.y,
    to.width,
    to.height,
  );
  return canvas;
}
