import { loadVendorFont } from '@/engines/pdf-compose';
import type { ImageFormat } from '@/engines/pptx-slides';
import { MAX_CANVAS_SIDE, maxCanvasPixels, releaseCanvas } from '@/lib/files';
import { exposeWorker, transfer } from '@/lib/worker';
import { convertPresentation, type Conversion } from './logic';
import type { Options } from './options';

const MIME: Partial<Record<ImageFormat, string>> = {
  gif: 'image/gif',
  bmp: 'image/bmp',
  tiff: 'image/tiff',
  webp: 'image/webp',
};

/** Most pixels a picture may have to be redrawn as PNG: past this, phones run out of memory. */
const MAX_PIXELS = 24_000_000;

/**
 * GIF, BMP, WebP (and TIFF, in Safari) redrawn as PNG for pdf-lib, where the
 * browser can decode them in a worker. Null when it cannot: the picture is
 * then counted in the report instead.
 */
async function toPng(bytes: Uint8Array, format: ImageFormat): Promise<Uint8Array | null> {
  const mime = MIME[format];
  if (
    !mime ||
    typeof createImageBitmap !== 'function' ||
    typeof OffscreenCanvas !== 'function' ||
    typeof OffscreenCanvas.prototype.convertToBlob !== 'function'
  ) {
    return null;
  }
  const bitmap = await createImageBitmap(
    new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime }),
  );
  let canvas: OffscreenCanvas | null = null;
  try {
    const maxPixels = Math.min(MAX_PIXELS, maxCanvasPixels());
    if (
      bitmap.width === 0 ||
      bitmap.height === 0 ||
      bitmap.width > MAX_CANVAS_SIDE ||
      bitmap.height > MAX_CANVAS_SIDE ||
      bitmap.width * bitmap.height > maxPixels
    ) {
      return null;
    }
    canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(bitmap, 0, 0);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    return blob.size > 0 && blob.type === 'image/png'
      ? new Uint8Array(await blob.arrayBuffer())
      : null;
  } finally {
    releaseCanvas(canvas);
    bitmap.close();
  }
}

const api = {
  async convert(
    bytes: Uint8Array,
    options: Options,
    onProgress?: (fraction: number, done: number, total: number) => void,
  ): Promise<Conversion> {
    const result = await convertPresentation(bytes, options, {
      loadFont: (file) => loadVendorFont(file),
      convertImage: toPng,
      onProgress,
    });
    return transfer(result, [result.bytes.buffer]);
  },
};

export type ConvertWorkerApi = typeof api;
exposeWorker(api);
