'use client';

import type { CanvasLike, context2d as Context2dFn } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import type { Rect } from './logic';
import { fields } from './options';
import { s } from './strings';

type Context = ReturnType<typeof Context2dFn>;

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

/** A rounded rectangle path, drawn with arcs so every browser takes it. */
function roundedRect(context: Context, rect: Rect, radius: number) {
  const r = Math.max(0, Math.min(radius, rect.width / 2, rect.height / 2));
  const { x, y, width, height } = rect;
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

export default function PhotoCollageMaker() {
  return (
    <FileConverterShell
      mode="combine"
      fields={fields}
      thumbnails
      actionLabel={s.action}
      dropTitle={s.dropImagesHere}
      dropHint={s.dropHint}
      describe={describe}
      combine={async (files, options, { signal, progress }) => {
        const [
          { checkOutputSize, decodeImage, encodeCanvas, maxCanvasPixels, releaseCanvas },
          { context2d, createCanvas },
          { backgroundFor, outputName, outputType, planCollage },
        ] = await Promise.all([
          import('@/engines/image-canvas'),
          import('@/lib/files'),
          import('./logic'),
        ]);
        const total = files.length;
        // Measure first and decode again to draw, so only one photo is in memory at a time.
        const sizes = [];
        for (const [index, file] of files.entries()) {
          progress((index / total) * 0.3, s.measuring(index + 1, total));
          const image = await decodeImage(file, { signal });
          sizes.push({ width: image.width, height: image.height });
          image.close();
        }
        const plan = planCollage(sizes, options);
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
          const border = Math.max(0, Math.round(options.border));
          const radius = Math.max(0, Math.round(options.radius));
          for (const [index, file] of files.entries()) {
            progress(0.3 + (index / total) * 0.6, s.drawing(index + 1, total));
            const place = plan.placements[index]!;
            const image = await decodeImage(file, { signal });
            try {
              const { frame, photo, crop } = place;
              context.save();
              context.translate(frame.x + frame.width / 2, frame.y + frame.height / 2);
              context.rotate((place.rotation * Math.PI) / 180);
              context.translate(-(frame.x + frame.width / 2), -(frame.y + frame.height / 2));
              if (border > 0) {
                roundedRect(context, frame, radius);
                context.fillStyle = options.borderColor;
                context.fill();
              }
              roundedRect(context, photo, border > 0 ? Math.max(0, radius - border) : radius);
              context.clip();
              context.drawImage(
                image.bitmap,
                crop.x,
                crop.y,
                crop.width,
                crop.height,
                photo.x,
                photo.y,
                photo.width,
                photo.height,
              );
              context.restore();
            } finally {
              image.close();
            }
          }
          progress(0.9, s.saving);
          const blob = await encodeCanvas(canvas, {
            type: outputType(options.format),
            quality: options.quality,
          });
          signal.throwIfAborted();
          return { name: outputName(options), blob };
        } finally {
          if (canvas) releaseCanvas(canvas);
        }
      }}
    />
  );
}
