import type { ImageCodec, RgbaImage } from '@/engines/pdf-recompress';
import { ToolError } from '@/lib/errors';
import { assertCanvasTrustworthy } from '@/lib/files';
import { s } from './strings';

/*
 * The browser's own JPEG decoder and encoder, for use inside the worker. An
 * error thrown here is not shown: the engine leaves that image as it was and
 * counts it.
 */

/** Whether this worker can decode and encode images (OffscreenCanvas and createImageBitmap). */
export function canvasCodecAvailable(): boolean {
  return (
    typeof OffscreenCanvas === 'function' &&
    typeof createImageBitmap === 'function' &&
    typeof OffscreenCanvas.prototype.convertToBlob === 'function'
  );
}

function context2d(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const context = canvas.getContext('2d');
  if (!context) throw new ToolError(s.noDrawingSurface);
  return context;
}

async function bitmapOf(bytes: Uint8Array): Promise<ImageBitmap> {
  const blob = new Blob([Uint8Array.from(bytes)], { type: 'image/jpeg' });
  try {
    // The pixels must stay in the image's own colour space: the PDF says which it is.
    return await createImageBitmap(blob, {
      colorSpaceConversion: 'none',
      premultiplyAlpha: 'none',
    });
  } catch {
    return createImageBitmap(blob);
  }
}

export const canvasCodec: ImageCodec = {
  async decodeJpeg(bytes: Uint8Array): Promise<RgbaImage> {
    // Fingerprinting protection hands back noise for canvas pixels: refuse, so the image is kept.
    assertCanvasTrustworthy();
    const bitmap = await bitmapOf(bytes);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    try {
      const context = context2d(canvas);
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
      return { width: bitmap.width, height: bitmap.height, data };
    } finally {
      bitmap.close();
      canvas.width = 0;
      canvas.height = 0;
    }
  },

  async encodeJpeg(image: RgbaImage, quality: number): Promise<Uint8Array> {
    assertCanvasTrustworthy();
    const canvas = new OffscreenCanvas(image.width, image.height);
    try {
      const pixels = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height);
      context2d(canvas).putImageData(pixels, 0, 0);
      const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
      if (blob.type !== 'image/jpeg') throw new ToolError(s.noBackgroundCanvas);
      return new Uint8Array(await blob.arrayBuffer());
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  },
};
