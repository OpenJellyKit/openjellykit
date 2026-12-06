/**
 * The `ImageCodec` made of the browser's own JPEG decoder and encoder, for a
 * worker. Nothing else in this engine touches a canvas; callers that run
 * elsewhere (the tests, Node) inject a codec of their own. A failure here is
 * never shown: the engine leaves that image as it was and counts it.
 */
import { canvasToBlob, context2d, createCanvas, type CanvasLike } from '@/lib/files';
import type { ImageCodec, RgbaImage } from './images';

/** Whether this context, a worker included, can decode and encode JPEG with the browser. */
export function browserCodecAvailable(): boolean {
  return (
    typeof createImageBitmap === 'function' &&
    typeof OffscreenCanvas === 'function' &&
    typeof OffscreenCanvas.prototype.convertToBlob === 'function'
  );
}

function release(canvas: CanvasLike): void {
  canvas.width = 1;
  canvas.height = 1;
}

/** Decodes without colour management: the PDF, not the browser, says what the samples mean. */
async function decodeRaw(bytes: Uint8Array): Promise<ImageBitmap> {
  const blob = new Blob([Uint8Array.from(bytes)], { type: 'image/jpeg' });
  try {
    return await createImageBitmap(blob, {
      colorSpaceConversion: 'none',
      premultiplyAlpha: 'none',
    });
  } catch {
    // Older engines reject an option they do not know; decode with their defaults.
    return createImageBitmap(blob);
  }
}

export const browserCodec: ImageCodec = {
  async decodeJpeg(bytes) {
    const bitmap = await decodeRaw(bytes);
    const canvas = createCanvas(bitmap.width, bitmap.height);
    try {
      const context = context2d(canvas);
      context.drawImage(bitmap, 0, 0);
      const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height);
      return { width: pixels.width, height: pixels.height, data: pixels.data } satisfies RgbaImage;
    } finally {
      bitmap.close();
      release(canvas);
    }
  },

  async encodeJpeg(image, quality) {
    const canvas = createCanvas(image.width, image.height);
    try {
      const pixels = new ImageData(Uint8ClampedArray.from(image.data), image.width, image.height);
      context2d(canvas).putImageData(pixels, 0, 0);
      const blob = await canvasToBlob(canvas, 'image/jpeg', quality);
      return new Uint8Array(await blob.arrayBuffer());
    } finally {
      release(canvas);
    }
  },
};
