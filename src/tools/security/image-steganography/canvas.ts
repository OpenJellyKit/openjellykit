import { decodeImage, maxCanvasPixels } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import { canvasToBlob, context2d, createCanvas, releaseCanvas } from '@/lib/files';
import { s } from './strings';

export type LoadedImage = { width: number; height: number; pixels: Uint8ClampedArray };

/*
 * Some browsers add noise to pixels read back from a canvas, to frustrate
 * fingerprinting (Safari's private windows, Firefox with resistFingerprinting,
 * Brave). That would corrupt every hidden bit, so it is detected first and
 * reported in words instead of producing a damaged image or a false "no message".
 */
function assertExactCanvas(): void {
  const size = 8;
  const pattern = new Uint8ClampedArray(size * size * 4);
  for (let index = 0; index < pattern.length; index += 1) {
    pattern[index] = index % 4 === 3 ? 255 : (index * 37) & 0xff;
  }
  const canvas = createCanvas(size, size);
  try {
    const context = context2d(canvas);
    context.putImageData(new ImageData(pattern, size, size), 0, 0);
    const back = context.getImageData(0, 0, size, size).data;
    for (let index = 0; index < pattern.length; index += 1) {
      if (back[index] !== pattern[index]) throw new ToolError(s.canvasNoisy);
    }
  } finally {
    releaseCanvas(canvas);
  }
}

/** Decodes an image file into its RGBA pixels, upright, within this browser's canvas limit. */
export async function readPixels(file: Blob, signal?: AbortSignal): Promise<LoadedImage> {
  assertExactCanvas();
  const image = await decodeImage(file, { maxPixels: maxCanvasPixels(), signal });
  try {
    const canvas = createCanvas(image.width, image.height);
    try {
      const context = context2d(canvas);
      context.drawImage(image.bitmap, 0, 0);
      const pixels = context.getImageData(0, 0, image.width, image.height).data;
      return { width: image.width, height: image.height, pixels };
    } finally {
      releaseCanvas(canvas);
    }
  } finally {
    image.close();
  }
}

/** Writes RGBA pixels to a lossless PNG. */
export async function writePng(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<Blob> {
  const canvas = createCanvas(width, height);
  try {
    context2d(canvas).putImageData(
      new ImageData(new Uint8ClampedArray(pixels), width, height),
      0,
      0,
    );
    return await canvasToBlob(canvas, 'image/png');
  } finally {
    releaseCanvas(canvas);
  }
}
