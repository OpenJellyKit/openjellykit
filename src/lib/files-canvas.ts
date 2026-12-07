/** Canvas decode, readback trust probe, encode and smooth downscaling helpers. */
import { ToolError } from './errors';
import { s } from '@/strings/files';

let supportsFromImage: boolean | null = null;
let orientedBitmapImpl: typeof globalThis.createImageBitmap | undefined;

/**
 * Decodes a blob into an upright `ImageBitmap`.
 * Safari 15.0–17.1 throws a `TypeError` for `{ imageOrientation: 'from-image' }` even though its
 * 1-arg default already honours EXIF orientation; remember that fallback once detected so later
 * decodes skip the failing 2-arg call without swallowing non-`TypeError` decode failures.
 */
export async function createOrientedBitmap(blob: Blob): Promise<ImageBitmap> {
  const impl = globalThis.createImageBitmap;
  if (impl !== orientedBitmapImpl) {
    orientedBitmapImpl = impl;
    supportsFromImage = null;
  }
  if (supportsFromImage === false) {
    return await globalThis.createImageBitmap(blob);
  }
  try {
    const bitmap = await globalThis.createImageBitmap(blob, { imageOrientation: 'from-image' });
    if (orientedBitmapImpl === impl) supportsFromImage = true;
    return bitmap;
  } catch (error) {
    const isTypeError =
      error instanceof TypeError ||
      (typeof error === 'object' &&
        error !== null &&
        (error as { name?: unknown }).name === 'TypeError');
    if (supportsFromImage === null && isTypeError && typeof impl === 'function') {
      if (orientedBitmapImpl === impl) supportsFromImage = false;
      return await globalThis.createImageBitmap(blob);
    }
    throw error;
  }
}

/** For tests: forget a remembered `imageOrientation: 'from-image'` capability check. */
export function resetOrientedBitmapSupport(): void {
  supportsFromImage = null;
  orientedBitmapImpl = undefined;
}

/** Decodes an image file. Respects EXIF orientation. Close the bitmap when done. */
export async function decodeImage(file: Blob): Promise<ImageBitmap> {
  try {
    return await createOrientedBitmap(file);
  } catch (cause) {
    throw new ToolError(s.imageUnreadable, {
      detail: s.imageUnreadableDetail,
      cause,
    });
  }
}

export type CanvasLike = HTMLCanvasElement | OffscreenCanvas;

/** A canvas that works on the main thread and in workers. */
export function createCanvas(width: number, height: number): CanvasLike {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

/**
 * Resets a canvas to 0 × 0 so GPU/WebKit backing stores (IOSurfaces) are freed immediately
 * instead of waiting for garbage collection. Safe to call with null or undefined.
 */
export function releaseCanvas(canvas: CanvasLike | null | undefined): void {
  if (!canvas) return;
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // Already detached or read-only in a test stub.
  }
}

export function context2d(
  canvas: CanvasLike,
): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D {
  const context = canvas.getContext('2d') as
    CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!context) throw new ToolError(s.noDrawingSurface);
  return context;
}

/** Side of the square drawn and read back to test the canvas. */
export const PROBE_SIDE = 16;

/** The probe's known pixels: opaque, so no premultiplication can change them, and varied. */
export function probePattern(): Uint8ClampedArray<ArrayBuffer> {
  const data = new Uint8ClampedArray(PROBE_SIDE * PROBE_SIDE * 4);
  for (let y = 0; y < PROBE_SIDE; y += 1) {
    for (let x = 0; x < PROBE_SIDE; x += 1) {
      const at = (y * PROBE_SIDE + x) * 4;
      data[at] = x * 16;
      data[at + 1] = y * 16;
      data[at + 2] = 255 - (x + y) * 8;
      data[at + 3] = 255;
    }
  }
  return data;
}

/**
 * Whether what came back from a canvas is not what was drawn. Brave's default protection nudges a
 * few values by one or two, which no one can see, so small differences are allowed; Firefox's
 * resistFingerprinting (Tor Browser, Mullvad, LibreWolf) hands back noise, which is not.
 */
export function readbackAltered(expected: ArrayLike<number>, actual: ArrayLike<number>): boolean {
  if (actual.length !== expected.length) return true;
  let off = 0;
  for (let index = 0; index < expected.length; index += 1) {
    if (Math.abs((expected[index] ?? 0) - (actual[index] ?? 0)) > 4) off += 1;
  }
  return off > expected.length / 32;
}

let readbackTrusted = false;

/**
 * Throws a `ToolError` when the browser is replacing what a canvas holds with other pixels, which
 * fingerprinting protection does: anything saved would be noise. Draws a small known pattern and
 * reads it back. A pass is remembered for the visit; a failure is not, so allowing canvas access
 * and trying again works.
 */
export function assertCanvasTrustworthy(make: (w: number, h: number) => CanvasLike = createCanvas) {
  if (readbackTrusted) return;
  const expected = probePattern();
  let actual: Uint8ClampedArray;
  let canvas: CanvasLike | null = null;
  try {
    canvas = make(PROBE_SIDE, PROBE_SIDE);
    const context = context2d(canvas);
    const drawn = context.createImageData(PROBE_SIDE, PROBE_SIDE);
    drawn.data.set(expected);
    context.putImageData(drawn, 0, 0);
    actual = context.getImageData(0, 0, PROBE_SIDE, PROBE_SIDE).data;
  } catch {
    // Nothing to compare (no canvas here): the encode that follows reports its own failure.
    return;
  } finally {
    releaseCanvas(canvas);
  }
  if (readbackAltered(expected, actual)) {
    throw new ToolError(s.canvasAltered, { detail: s.canvasAlteredDetail });
  }
  readbackTrusted = true;
}

/** For tests: forget a remembered pass. */
export function resetCanvasTrust(): void {
  readbackTrusted = false;
}

/**
 * Encodes a canvas. `quality` (0 to 1) applies to JPEG, WebP and AVIF. Refuses, with a message,
 * when the browser is altering canvas pixels (see `assertCanvasTrustworthy`).
 */
export async function canvasToBlob(
  canvas: CanvasLike,
  type = 'image/png',
  quality?: number,
): Promise<Blob> {
  assertCanvasTrustworthy();
  let blob: Blob | null;
  if ('convertToBlob' in canvas) {
    blob = await canvas.convertToBlob({ type, quality });
  } else {
    blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  }
  if (!blob || blob.size === 0) throw new ToolError(s.encodeFailed);
  // Browsers silently fall back to PNG for formats they cannot encode.
  if (blob.type && blob.type !== type) {
    throw new ToolError(s.formatUnsupported(type.replace('image/', '').toUpperCase()));
  }
  return blob;
}

/** Browsers refuse canvases beyond roughly these limits. */
export const MAX_CANVAS_SIDE = 16_384;
export const MAX_CANVAS_AREA = 268_000_000;
/** iOS Safari's canvas area cap (4096 × 4096). A bigger canvas silently draws nothing there. */
export const SMALL_CANVAS_PIXELS = 4096 * 4096;
/** Elsewhere the canvas itself allows far more; this bounds memory (about 400 MB of RGBA). */
export const LARGE_CANVAS_PIXELS = 100_000_000;

let canvasPixels: number | undefined;

/** Whether a canvas just over iOS Safari's cap really holds a pixel at its far corner. */
function probeLargeCanvas(): boolean {
  const side = 4097;
  let canvas: CanvasLike | null = null;
  try {
    canvas = createCanvas(side, side);
    const context = canvas.getContext('2d') as
      CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!context) return false;
    context.fillStyle = '#000';
    context.fillRect(side - 1, side - 1, 1, 1);
    return context.getImageData(side - 1, side - 1, 1, 1).data[3] === 255;
  } catch {
    return false;
  } finally {
    releaseCanvas(canvas);
  }
}

/** Most pixels this browser can draw on one canvas: detected once, never assumed. */
export function maxCanvasPixels(): number {
  canvasPixels ??= probeLargeCanvas() ? LARGE_CANVAS_PIXELS : SMALL_CANVAS_PIXELS;
  return canvasPixels;
}

/** For tests: forget a remembered canvas pixel cap probe. */
export function resetCanvasPixels(): void {
  canvasPixels = undefined;
}

type PixelSize = { width: number; height: number };

/**
 * The canvases to halve through before the final draw, so that no single draw shrinks either side
 * by more than 2x. Firefox's drawImage reads at most 2 × 2 source pixels for each output pixel
 * (and ignores `imageSmoothingQuality`), so one draw that shrinks 3x or more throws most of the
 * picture away and aliases fine detail. Halving first averages every pixel in every browser.
 * No copy is larger than `STEP_PIXELS`: iOS Safari leaves a larger canvas blank, so a source
 * past it is drawn straight to the first halving that fits.
 */
export function halvingSteps(from: PixelSize, to: PixelSize): PixelSize[] {
  return halvings(from, to).filter((step) => step.width * step.height <= STEP_PIXELS);
}

/** The largest canvas iOS Safari draws on (4096 × 4096 pixels). */
const STEP_PIXELS = SMALL_CANVAS_PIXELS;

function halvings(from: PixelSize, to: PixelSize): PixelSize[] {
  const steps: PixelSize[] = [];
  const targetWidth = Math.max(1, Math.abs(to.width));
  const targetHeight = Math.max(1, Math.abs(to.height));
  let width = Math.round(from.width);
  let height = Math.round(from.height);
  if (!(width > 0 && height > 0)) return steps;
  for (;;) {
    const nextWidth = width > targetWidth * 2 ? Math.ceil(width / 2) : width;
    const nextHeight = height > targetHeight * 2 ? Math.ceil(height / 2) : height;
    if (nextWidth === width && nextHeight === height) return steps;
    width = nextWidth;
    height = nextHeight;
    steps.push({ width, height });
  }
}

/** Pixel size of anything a canvas can draw, or null where it cannot be told. */
export function drawableSize(source: CanvasImageSource): PixelSize | null {
  if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
    return { width: source.naturalWidth, height: source.naturalHeight };
  }
  if (typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement) {
    return { width: source.videoWidth, height: source.videoHeight };
  }
  if (typeof VideoFrame !== 'undefined' && source instanceof VideoFrame) {
    return { width: source.displayWidth, height: source.displayHeight };
  }
  const { width, height } = source as { width: unknown; height: unknown };
  return typeof width === 'number' && typeof height === 'number' ? { width, height } : null;
}

/**
 * `source`, or a copy of it shrunk by halving to within 2x of `target` (see `halvingSteps`).
 * Draw the returned image at the target size, then call `release` to free the copy.
 */
export function stepDown(
  source: CanvasImageSource,
  target: PixelSize,
): { image: CanvasImageSource; release: () => void } {
  const size = drawableSize(source);
  const steps = size ? halvingSteps(size, target) : [];
  let image: CanvasImageSource = source;
  let made: CanvasLike | null = null;
  for (const step of steps) {
    let canvas: CanvasLike | null = null;
    try {
      canvas = createCanvas(step.width, step.height);
      const context = context2d(canvas);
      context.imageSmoothingEnabled = true;
      // Intermediate 2x halvings should average 2x2 blocks cleanly rather than apply
      // sharpening bicubic lobes (WebKitGTK Skia's 'high' uses Catmull-Rom, whose
      // negative lobes compound ringing across multiple halvings). The final draw
      // still uses 'high'.
      context.imageSmoothingQuality = 'medium';
      context.drawImage(image, 0, 0, step.width, step.height);
    } catch (error) {
      releaseCanvas(canvas);
      releaseCanvas(made);
      throw error;
    }
    releaseCanvas(made);
    made = canvas;
    image = canvas;
  }
  const last = made;
  return { image, release: () => releaseCanvas(last) };
}

/**
 * `context.drawImage(source, x, y, width, height)` with smooth, even downscaling in every
 * browser: a large reduction goes through `stepDown` first. The context's current scale counts.
 */
export function drawSmooth(
  context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  source: CanvasImageSource,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  const m = context.getTransform();
  const target = {
    width: Math.abs(width) * Math.hypot(m.a, m.b),
    height: Math.abs(height) * Math.hypot(m.c, m.d),
  };
  const { image, release } = stepDown(source, target);
  try {
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, x, y, width, height);
  } finally {
    release();
  }
}

/**
 * Draws an image scaled to `width` x `height` on a new canvas, using the
 * browser's best resampling (in halving steps for a large reduction, see
 * `stepDown`). Pass `background` for formats without transparency (JPEG),
 * otherwise transparent pixels would turn black.
 */
export function renderScaled(
  source: CanvasImageSource,
  width: number,
  height: number,
  options: { background?: string } = {},
): CanvasLike {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const maxArea = Math.min(MAX_CANVAS_AREA, maxCanvasPixels());
  if (w > MAX_CANVAS_SIDE || h > MAX_CANVAS_SIDE || w * h > maxArea) {
    throw new ToolError(s.canvasTooLarge, {
      detail: s.canvasLimit(MAX_CANVAS_SIDE),
    });
  }
  const canvas = createCanvas(w, h);
  try {
    const context = context2d(canvas);
    if (options.background) {
      context.fillStyle = options.background;
      context.fillRect(0, 0, w, h);
    }
    drawSmooth(context, source, 0, 0, w, h);
    return canvas;
  } catch (error) {
    releaseCanvas(canvas);
    throw error;
  }
}
