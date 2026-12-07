import {
  assertDecodedCovers,
  decodeImage,
  hasTransparency,
  LARGE_CANVAS_PIXELS,
  MIME_OF,
} from '@/engines/image-canvas';
import { canvasToBlob, releaseCanvas, renderScaled } from '@/lib/files';
import {
  encoderQuality,
  outputFormat,
  outputName,
  targetSize,
  type PipelineOptions,
} from './logic';

/*
 * One image through the pipeline: decode, scale, encode. `writable` is what this browser's canvas
 * writes, from `supportedEncodeTypes()`; left out, every format is assumed writable. It runs in a worker
 * where the browser can draw off the main thread, and on the page otherwise;
 * the code is the same because the canvas helpers pick OffscreenCanvas when
 * it exists.
 */
export async function processImage(
  file: File,
  options: PipelineOptions,
  writable?: readonly string[],
  signal?: AbortSignal,
): Promise<{ name: string; blob: Blob }> {
  signal?.throwIfAborted();
  // A phone may open a very large photo at a reduced size. Sizes are worked out from the real one,
  // and a result that needs more pixels than were opened is refused, naming the size that works.
  const image = await decodeImage(file, { allowReduced: true, maxPixels: LARGE_CANVAS_PIXELS });
  const bitmap = image.bitmap;
  try {
    signal?.throwIfAborted();
    const size = targetSize(image.reducedFrom ?? image, options);
    assertDecodedCovers(image, size);
    const sourceType = image.format ? MIME_OF[image.format] : file.type;
    // A JPEG that stands in for a format this browser cannot write is chosen only for a picture
    // with no transparency, so only a JPEG the person chose is laid on white.
    const chosen = outputFormat(sourceType, options.format);
    const canvas = renderScaled(bitmap, size.width, size.height, {
      background: chosen.mime === 'image/jpeg' ? '#ffffff' : undefined,
    });
    try {
      signal?.throwIfAborted();
      const format = outputFormat(sourceType, options.format, writable, () =>
        hasTransparency(canvas),
      );
      const blob = await canvasToBlob(
        canvas,
        format.mime,
        encoderQuality(format.mime, options.quality),
      );
      signal?.throwIfAborted();
      return { name: outputName(file.name, format.extension), blob };
    } finally {
      releaseCanvas(canvas);
    }
  } finally {
    image.close();
  }
}

/** Whether a worker can draw: OffscreenCanvas with a 2D context (Safari 16.4 and later). */
export function canDrawOffMainThread(): boolean {
  try {
    return (
      typeof OffscreenCanvas === 'function' &&
      typeof createImageBitmap === 'function' &&
      new OffscreenCanvas(1, 1).getContext('2d') !== null
    );
  } catch {
    return false;
  }
}
