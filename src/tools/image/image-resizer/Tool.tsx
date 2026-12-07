'use client';

import { useMemo } from 'react';
import type {
  checkOutputSize as CheckOutputSize,
  maxCanvasPixels as MaxCanvasPixels,
} from '@/engines/image-canvas';
import type {
  CanvasImageType as EncodeType,
  CanvasLike,
  context2d as Context2d,
  createCanvas as CreateCanvas,
} from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { formatLabel, useWritableFormat, WritableFormatNotice } from '@/ui/image-formats';
import type {
  background as BackgroundFn,
  OutputFormat,
  placement as PlacementFn,
  ResizeOptions,
  ShapeFit,
  Size,
} from './logic';
import { fields } from './options';
import { s } from './strings';

const TYPE_OF: Readonly<Record<OutputFormat, EncodeType | null>> = {
  same: null,
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const PREFERRED: readonly OutputFormat[] = ['same'];

export default function ImageResizer() {
  const format = useWritableFormat(fields, 'format', TYPE_OF, PREFERRED);
  const narrowed = format.fields;
  const shown = useMemo(() => {
    if (!narrowed || !format.unwritable.includes('image/webp')) return narrowed;
    // "Same as original" cannot keep WebP here; say what it writes instead, under the choice.
    const help = s.sameFallback(formatLabel('image/webp'));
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
          const { decodeImage, LARGE_CANVAS_PIXELS } = await import('@/engines/image-canvas');
          const image = await decodeImage(file, {
            allowReduced: true,
            maxPixels: LARGE_CANVAS_PIXELS,
          });
          image.close();
          const real = image.reducedFrom ?? image;
          const text = s.dimensions(real.width, real.height);
          return image.reducedFrom ? s.openedAt(text, image.width, image.height) : text;
        }}
        convert={async (file, options, { signal }) => {
          const [
            {
              assertDecodedCovers,
              checkOutputSize,
              decodeImage,
              encodeCanvas,
              hasTransparency,
              LARGE_CANVAS_PIXELS,
              maxCanvasPixels,
              releaseCanvas,
              renderToCanvas,
              supportedEncodeTypes,
            },
            { context2d, createCanvas },
            { background, outputFormat, outputName, placement, targetSize },
          ] = await Promise.all([
            import('@/engines/image-canvas'),
            import('@/lib/files'),
            import('./logic'),
          ]);
          const writable = await supportedEncodeTypes();
          const image = await decodeImage(file, {
            allowReduced: true,
            maxPixels: LARGE_CANVAS_PIXELS,
            signal,
          });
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
                ? drawPlaced(image.bitmap, size, fallback ? 'image/png' : asked.mime, options, {
                    checkOutputSize,
                    maxCanvasPixels,
                    createCanvas,
                    context2d,
                    placement,
                    background,
                  })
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
  deps: {
    checkOutputSize: typeof CheckOutputSize;
    maxCanvasPixels: typeof MaxCanvasPixels;
    createCanvas: typeof CreateCanvas;
    context2d: typeof Context2d;
    placement: typeof PlacementFn;
    background: typeof BackgroundFn;
  },
): CanvasLike {
  deps.checkOutputSize(size, deps.maxCanvasPixels());
  const { from, to } = deps.placement(bitmap, size, options.fit);
  const canvas = deps.createCanvas(size.width, size.height);
  const context = deps.context2d(canvas);
  const fill = deps.background(mime, size, to, options);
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
