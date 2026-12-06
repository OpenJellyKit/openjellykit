import {
  decodeImage,
  encodeCanvas,
  maxCanvasPixels,
  releaseCanvas,
  renderToCanvas,
  type DecodedImage,
} from '@/engines/image-canvas';
import { context2d, type CanvasLike } from '@/lib/files';

/** RGBA pixels, row by row, four bytes each. */
export type Pixels = { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number };

/** Most pixels a keying tool takes: two full copies of a 40 MP picture are about 320 MB. */
export const MAX_KEYING_PIXELS = 40_000_000;

export type EditPixelsOptions = {
  signal?: AbortSignal;
  /** Called as each stage starts, for a progress label. */
  onStage?: (stage: 'decode' | 'edit' | 'encode') => void;
};

/**
 * Decodes an image (upright, first frame), hands its RGBA pixels to `edit`, which may change them
 * in place or return new ones of the same size (from a worker, say), and saves the result as PNG
 * so transparency survives. Every bitmap and canvas is released on the way out.
 */
export async function editPixels(
  blob: Blob,
  edit: (pixels: Pixels) => Promise<Uint8ClampedArray<ArrayBuffer> | void>,
  options: EditPixelsOptions = {},
): Promise<{ blob: Blob; width: number; height: number; source: DecodedImage['format'] }> {
  const { signal, onStage } = options;
  const maxPixels = Math.min(maxCanvasPixels(), MAX_KEYING_PIXELS);
  onStage?.('decode');
  const image = await decodeImage(blob, { signal, maxPixels });
  let canvas: CanvasLike | null = null;
  try {
    canvas = renderToCanvas(image.bitmap, { maxPixels });
    image.close();
    signal?.throwIfAborted();
    const { width, height } = canvas;
    const context = context2d(canvas);
    const pixels = context.getImageData(0, 0, width, height);
    onStage?.('edit');
    const edited = (await edit({ data: pixels.data, width, height })) ?? pixels.data;
    signal?.throwIfAborted();
    context.putImageData(new ImageData(edited, width, height), 0, 0);
    onStage?.('encode');
    const out = await encodeCanvas(canvas, { type: 'image/png' });
    signal?.throwIfAborted();
    return { blob: out, width, height, source: image.format };
  } finally {
    image.close();
    if (canvas) releaseCanvas(canvas);
  }
}
