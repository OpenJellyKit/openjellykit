/*
 * The pictures a signature is made of, drawn with the browser's canvas: the
 * strokes of the pad, a typed name, a date, an uploaded scan. Each comes out as
 * a PNG, transparent around the ink and trimmed to it, with its pixel size.
 * No font or picture is fetched: text is drawn with fonts already on the device.
 */
import { decodeBitmap } from '@/engines/image-canvas';
import type { InkBox } from '@/engines/ink-strokes';
import { describeError, isAbortError, ToolError } from '@/lib/errors';
import { canvasToBlob, context2d, createCanvas, type CanvasLike } from '@/lib/files';
import { code } from '@/lib/strings';
import {
  checkImageFile,
  inkBox,
  liftPaper,
  pictureSize,
  SIGNATURE_PIXELS_HIGH,
  SIGNATURE_PIXELS_WIDE,
  workingSize,
} from './logic';
import { s } from './strings';

/** A signature, a date or any other picture ready to place: PNG bytes and their pixel size. */
export type Picture = { png: Uint8Array<ArrayBuffer>; width: number; height: number };

function release(canvas: CanvasLike): void {
  canvas.width = 1;
  canvas.height = 1;
}

async function toPicture(canvas: CanvasLike): Promise<Picture> {
  const blob = await canvasToBlob(canvas, 'image/png');
  return {
    png: new Uint8Array(await blob.arrayBuffer()),
    width: canvas.width,
    height: canvas.height,
  };
}

/** The strokes of the pad (SVG path data, in pad units) as a picture of the ink in `box`. */
export async function strokesPicture(
  paths: readonly string[],
  box: InkBox,
  color: string,
): Promise<Picture> {
  const size = pictureSize(box);
  const canvas = createCanvas(size.width, size.height);
  try {
    const context = context2d(canvas);
    context.setTransform(size.scale, 0, 0, size.scale, -box.x * size.scale, -box.y * size.scale);
    context.fillStyle = color;
    for (const d of paths) context.fill(new Path2D(d));
    return await toPicture(canvas);
  } finally {
    release(canvas);
  }
}

/**
 * A line of text as a picture, in the font `fontAt` gives for a size in
 * pixels. The canvas is sized from the measured ink with room to spare (script
 * fonts swing past the box they report), then trimmed to what was drawn.
 */
export async function textPicture(
  text: string,
  fontAt: (pixels: number) => string,
  color: string,
): Promise<Picture> {
  const measure = (pixels: number) => {
    const probe = context2d(createCanvas(1, 1));
    probe.font = fontAt(pixels);
    const metrics = probe.measureText(text);
    const pad = Math.ceil(pixels * 0.35);
    const left = Math.ceil(Math.max(0, metrics.actualBoundingBoxLeft || 0));
    const right = Math.ceil(Math.max(metrics.width, metrics.actualBoundingBoxRight || 0));
    const ascent = Math.ceil(metrics.actualBoundingBoxAscent || pixels * 0.8);
    const descent = Math.ceil(metrics.actualBoundingBoxDescent || pixels * 0.25);
    return {
      pixels,
      x: pad + left,
      y: pad + ascent,
      width: left + right + 2 * pad,
      height: ascent + descent + 2 * pad,
    };
  };
  // Letters about two thirds of the picture's height; a long name is set smaller to fit.
  let plan = measure(Math.round(SIGNATURE_PIXELS_HIGH * 0.66));
  if (plan.width > SIGNATURE_PIXELS_WIDE) {
    plan = measure(Math.max(8, Math.floor((plan.pixels * SIGNATURE_PIXELS_WIDE) / plan.width)));
  }
  const canvas = createCanvas(plan.width, plan.height);
  let trimmed: CanvasLike | null = null;
  try {
    const context = context2d(canvas);
    context.font = fontAt(plan.pixels);
    context.textBaseline = 'alphabetic';
    context.fillStyle = color;
    context.fillText(text, plan.x, plan.y);
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const box = inkBox(image.data, canvas.width, canvas.height, Math.ceil(plan.pixels * 0.06));
    if (!box) throw new ToolError(s.blankImage);
    trimmed = createCanvas(box.width, box.height);
    context2d(trimmed).putImageData(image, -box.x, -box.y);
    return await toPicture(trimmed);
  } finally {
    release(canvas);
    if (trimmed) release(trimmed);
  }
}

/** The plain upright face a date is set in, whatever the signature looks like. */
export const dateFont = (pixels: number) =>
  code`400 ${pixels}px "Helvetica Neue", "Segoe UI", "Roboto", Arial, sans-serif`;

/**
 * A photo or scan of a signature as a picture: decoded (HEIC too, through the
 * site's own decoder where the browser has none), scaled down if it is very
 * large, its light paper made transparent when asked, and trimmed to the ink.
 */
export async function uploadedPicture(
  file: File,
  removeBackground: boolean,
  signal?: AbortSignal,
): Promise<Picture> {
  checkImageFile(file.name, file.size);
  let bitmap: ImageBitmap;
  try {
    bitmap = await decodeBitmap(file, { signal });
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new ToolError(s.imageUnreadable(file.name), {
      detail: describeError(error).message,
      cause: error,
    });
  }
  let canvas: CanvasLike | null = null;
  let trimmed: CanvasLike | null = null;
  try {
    signal?.throwIfAborted();
    const size = workingSize(bitmap.width, bitmap.height);
    canvas = createCanvas(size.width, size.height);
    const context = context2d(canvas);
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    const image = context.getImageData(0, 0, size.width, size.height);
    if (removeBackground) liftPaper(image.data, size.width, size.height);
    const box = inkBox(image.data, size.width, size.height, 2);
    if (!box) {
      throw removeBackground
        ? new ToolError(s.noInkFound, { detail: s.noInkFoundDetail })
        : new ToolError(s.blankImage);
    }
    trimmed = createCanvas(box.width, box.height);
    context2d(trimmed).putImageData(image, -box.x, -box.y);
    return await toPicture(trimmed);
  } finally {
    bitmap.close();
    if (canvas) release(canvas);
    if (trimmed) release(trimmed);
  }
}
