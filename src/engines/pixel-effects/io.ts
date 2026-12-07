import {
  decodeImage,
  encodeCanvas,
  ENCODE_INFO,
  maxCanvasPixels,
  oneAtATime,
  releaseCanvas,
  renderToCanvas,
  type EncodeType,
  type ImageFormat,
} from '@/engines/image-canvas';
import { context2d, createCanvas, type CanvasLike } from '@/lib/files';
import { EFFECT_MAX_PIXELS, EFFECT_QUALITY } from './limits';
import { flatten, type Pixels } from './pixels';

export type ReadImage = { pixels: Pixels; format: ImageFormat | null; animated: boolean };

/** Decodes the first frame, upright, into straight RGBA. */
export async function readPixels(blob: Blob, signal?: AbortSignal): Promise<ReadImage> {
  const image = await decodeImage(blob, {
    signal,
    maxPixels: Math.min(EFFECT_MAX_PIXELS, maxCanvasPixels()),
  });
  let canvas: CanvasLike | null = null;
  try {
    canvas = renderToCanvas(image.bitmap);
    const data = context2d(canvas).getImageData(0, 0, canvas.width, canvas.height).data;
    return {
      pixels: { data, width: canvas.width, height: canvas.height },
      format: image.format,
      animated: image.animated,
    };
  } finally {
    if (canvas) releaseCanvas(canvas);
    image.close();
  }
}

/** Encodes pixels, flattening onto white for a format with no transparency. */
export async function encodePixels(pixels: Pixels, type: EncodeType): Promise<Blob> {
  const ready = ENCODE_INFO[type].alpha ? pixels : flatten(pixels, [255, 255, 255]);
  const canvas = createCanvas(ready.width, ready.height);
  try {
    context2d(canvas).putImageData(new ImageData(ready.data, ready.width, ready.height), 0, 0);
    return await encodeCanvas(canvas, { type, quality: EFFECT_QUALITY });
  } finally {
    releaseCanvas(canvas);
  }
}

/** Width, height and whether it moves: for a shell's `describe`, one file at a time. */
export const imageFacts = oneAtATime(async (file: Blob) => {
  const image = await decodeImage(file);
  image.close();
  return { width: image.width, height: image.height, animated: image.animated };
});
