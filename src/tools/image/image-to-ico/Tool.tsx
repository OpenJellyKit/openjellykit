'use client';

import {
  decodeImage,
  encodeCanvas,
  oneAtATime,
  prepareSvgBlob,
  releaseCanvas,
  type Size,
} from '@/engines/image-canvas';
import { context2d, createCanvas, readBytes, type CanvasLike } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { buildIco, chosenSizes, halvingSteps, outputName, placement, type IcoImage } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

type Drawable = ImageBitmap | HTMLImageElement | CanvasLike;
type Source = Size & { drawable: Drawable; vector: boolean; close: () => void };

/*
 * Icons are at most 256 px, so a phone that opens a very large photo at a reduced size (Chrome on
 * Android) still has more than enough pixels: such a decode is accepted, and the real size shown.
 */
const DECODE = { allowReduced: true } as const;

const describe = oneAtATime(async (file: File) => {
  const image = await decodeImage(file, DECODE);
  image.close();
  const { width, height } = image.reducedFrom ?? image;
  return s.dimensions(width, height);
});

/** An SVG drawn from its element is rasterised at each icon size, so small icons stay sharp. */
async function svgElement(
  file: File,
): Promise<{ image: HTMLImageElement; close: () => void } | null> {
  if (typeof Image === 'undefined') return null;
  let url: string | null = null;
  try {
    const blob = await prepareSvgBlob(file);
    url = URL.createObjectURL(blob);
    const image = new Image();
    image.src = url;
    await image.decode();
    if (image.naturalWidth > 0 && image.naturalHeight > 0) {
      const owned = url;
      url = null;
      return { image, close: () => URL.revokeObjectURL(owned) };
    }
    return null;
  } catch {
    return null;
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}

async function openSource(file: File, signal: AbortSignal): Promise<Source> {
  const decoded = await decodeImage(file, { ...DECODE, signal });
  if (decoded.format === 'svg') {
    const vector = await svgElement(file);
    if (vector) {
      decoded.close();
      return {
        drawable: vector.image,
        width: vector.image.naturalWidth,
        height: vector.image.naturalHeight,
        vector: true,
        close: vector.close,
      };
    }
  }
  return {
    drawable: decoded.bitmap,
    width: decoded.width,
    height: decoded.height,
    vector: false,
    close: decoded.close,
  };
}

function drawIcon(source: Source, size: number, fit: Options['fit']): CanvasLike {
  const p = placement(source, size, fit);
  let current: Drawable = source.drawable;
  let rect = { x: p.sx, y: p.sy, w: p.sw, h: p.sh };
  const steps: CanvasLike[] = [];
  try {
    if (!source.vector) {
      for (const step of halvingSteps(
        { width: p.sw, height: p.sh },
        { width: p.dw, height: p.dh },
      )) {
        const canvas = createCanvas(step.width, step.height);
        const context = context2d(canvas);
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'high';
        context.drawImage(current, rect.x, rect.y, rect.w, rect.h, 0, 0, step.width, step.height);
        steps.push(canvas);
        current = canvas;
        rect = { x: 0, y: 0, w: step.width, h: step.height };
      }
    }
    const icon = createCanvas(size, size);
    const context = context2d(icon);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(current, rect.x, rect.y, rect.w, rect.h, p.dx, p.dy, p.dw, p.dh);
    return icon;
  } finally {
    steps.forEach(releaseCanvas);
  }
}

export default function ImageToIco() {
  return (
    <FileConverterShell
      fields={fields}
      thumbnails
      actionLabel={s.makeIcons}
      zipName="icons.zip"
      dropTitle={s.dropImagesHere}
      describe={describe}
      convert={async (file, options, { signal, progress }) => {
        const sizes = chosenSizes(options);
        progress(null, s.decoding);
        const source = await openSource(file, signal);
        try {
          const images: IcoImage[] = [];
          for (const [index, size] of sizes.entries()) {
            progress(index / sizes.length, s.drawing(size));
            const canvas = drawIcon(source, size, options.fit);
            try {
              const blob = await encodeCanvas(canvas, { type: 'image/png' });
              images.push({ size, png: await readBytes(blob) });
            } finally {
              releaseCanvas(canvas);
            }
            signal.throwIfAborted();
          }
          return {
            name: outputName(file.name),
            blob: new Blob([buildIco(images)], { type: 'image/x-icon' }),
          };
        } finally {
          source.close();
        }
      }}
    />
  );
}
