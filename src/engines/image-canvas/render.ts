/** Browser decode, canvas render, transparency check and one-shot image conversion. */

import { ToolError } from '@/lib/errors';
import {
  context2d,
  createCanvas,
  createOrientedBitmap,
  knownWritableImageTypes,
  LARGE_CANVAS_PIXELS,
  maxCanvasPixels,
  releaseCanvas,
  SMALL_CANVAS_PIXELS,
  stepDown,
  writableImageTypes,
  type CanvasLike,
} from '@/lib/files';
import { decodeWith, type DecodeEnv, type DecodedImage, type DecodeOptions } from './decode';
import { encodeCanvas, ENCODE_INFO, type EncodeType } from './encode';
import { checkOutputSize, planRender, type RenderGeometry } from './geometry';
import { s } from './strings';

export { LARGE_CANVAS_PIXELS, maxCanvasPixels, releaseCanvas, SMALL_CANVAS_PIXELS };

function attributeNumber(value: number): string {
  return String(Math.round(value * 10_000) / 10_000);
}

/**
 * Normalises an SVG blob so every browser (notably Firefox, which reports `naturalWidth === 0`
 * for viewBox-only `<svg>` roots and rejects SVGs without an `image/svg+xml` MIME type) can draw
 * it through an `<img>` element with explicit pixel `width`, `height`, and `xmlns`.
 */
export async function prepareSvgBlob(
  blob: Blob,
  target?: { width: number; height: number },
): Promise<Blob> {
  const text = await blob.text();
  try {
    const {
      attributeOf,
      intrinsicSize,
      isSvgRoot,
      needsNamespace,
      parseLength,
      parseViewBox,
      readRootTag,
      setRootAttributes,
      SVG_NAMESPACE,
    } = await import('@/engines/svg-document');
    const root = readRootTag(text);
    if (!isSvgRoot(root)) return new Blob([text], { type: 'image/svg+xml' });
    const intrinsic = intrinsicSize(root);
    const hasWidth = parseLength(attributeOf(root, 'width')) !== null;
    const hasHeight = parseLength(attributeOf(root, 'height')) !== null;
    const changes: Record<string, string> = {};
    if (target) {
      changes.width = String(Math.max(1, Math.round(target.width)));
      changes.height = String(Math.max(1, Math.round(target.height)));
      if (!parseViewBox(attributeOf(root, 'viewBox'))) {
        changes.viewBox = `0 0 ${attributeNumber(intrinsic.width)} ${attributeNumber(intrinsic.height)}`;
      }
    } else if (!hasWidth || !hasHeight) {
      changes.width = String(Math.max(1, Math.round(intrinsic.width)));
      changes.height = String(Math.max(1, Math.round(intrinsic.height)));
      if (!parseViewBox(attributeOf(root, 'viewBox'))) {
        changes.viewBox = `0 0 ${attributeNumber(intrinsic.width)} ${attributeNumber(intrinsic.height)}`;
      }
    }
    if (needsNamespace(root)) changes.xmlns = SVG_NAMESPACE;
    const markup = Object.keys(changes).length > 0 ? setRootAttributes(text, root, changes) : text;
    return new Blob([markup], { type: 'image/svg+xml' });
  } catch {
    return new Blob([text], { type: 'image/svg+xml' });
  }
}

async function viaElement(blob: Blob): Promise<ImageBitmap> {
  const source = blob.type === 'image/svg+xml' ? await prepareSvgBlob(blob) : blob;
  const url = URL.createObjectURL(source);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return await createImageBitmap(image);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function viaHeif(
  blob: Blob,
  options: { maxPixels: number; signal?: AbortSignal },
): Promise<ImageBitmap> {
  const [{ decodeHeif }, buffer] = await Promise.all([
    import('@/lib/vendor/heif'),
    blob.arrayBuffer(),
  ]);
  options.signal?.throwIfAborted();
  const [primary] = await decodeHeif(new Uint8Array(buffer), {
    primaryOnly: true,
    maxPixels: options.maxPixels,
    signal: options.signal,
  });
  if (!primary) throw new ToolError(s.damaged(s.heic));
  options.signal?.throwIfAborted();
  const image = new ImageData(primary.data, primary.width, primary.height);
  return await createImageBitmap(image);
}

const browserEnv: DecodeEnv = {
  bitmap: (blob) => createOrientedBitmap(blob),
  get viaElement() {
    return typeof document === 'undefined' || typeof Image === 'undefined' ? null : viaElement;
  },
  viaHeif,
  maxPixels: maxCanvasPixels,
};

/**
 * Decodes the first frame of an image, upright. HEIC/HEIF files that the browser cannot open
 * natively are decoded locally with self-hosted libheif. Throws a `ToolError` that names the
 * problem: a format this browser cannot open (TIFF…), a damaged file, something that is not an
 * image, or a picture over `maxPixels`. Close the result when done.
 */
export function decodeImage(blob: Blob, options: DecodeOptions = {}): Promise<DecodedImage> {
  return decodeWith(blob, options, browserEnv);
}

export type RenderOptions = RenderGeometry & {
  /** Fills the canvas first: shows through transparent pixels and empty corners. */
  background?: string;
  /** High-quality resampling (default true). False keeps hard pixel edges. */
  smoothing?: boolean;
  /** Default: `maxCanvasPixels()`. */
  maxPixels?: number;
};

type Drawable = ImageBitmap | HTMLCanvasElement | OffscreenCanvas | HTMLImageElement;

function sizeOf(source: Drawable): { width: number; height: number } {
  if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
    return { width: source.naturalWidth, height: source.naturalHeight };
  }
  return { width: source.width, height: source.height };
}

/** Draws `source` onto a new canvas, resized, rotated and mirrored as asked. */
export function renderToCanvas(source: Drawable, options: RenderOptions = {}): CanvasLike {
  const size = sizeOf(source);
  const plan = planRender(size, options);
  checkOutputSize(plan, options.maxPixels ?? maxCanvasPixels());
  const canvas = createCanvas(plan.width, plan.height);
  try {
    const context = context2d(canvas);
    if (options.background) {
      context.fillStyle = options.background;
      context.fillRect(0, 0, plan.width, plan.height);
    }
    const smoothing = options.smoothing ?? true;
    context.imageSmoothingEnabled = smoothing;
    if (smoothing) context.imageSmoothingQuality = 'high';
    context.setTransform(...plan.matrix);
    // A large reduction is drawn from a copy halved to within 2x, so every browser averages it
    // evenly; the transform still maps the original size.
    const [a, b, c, d] = plan.matrix;
    const { image, release } = smoothing
      ? stepDown(source, {
          width: size.width * Math.hypot(a, b),
          height: size.height * Math.hypot(c, d),
        })
      : { image: source, release: () => undefined };
    try {
      context.drawImage(image, 0, 0, size.width, size.height);
    } finally {
      release();
    }
    context.setTransform(1, 0, 0, 1, 0, 0);
    return canvas;
  } catch (error) {
    releaseCanvas(canvas);
    throw error;
  }
}

/**
 * The formats this browser really writes, found once per visit by writing a tiny canvas in each
 * and checking the bytes that come back (`writableImageTypes` from `@/lib/files`).
 */
export function supportedEncodeTypes(): Promise<EncodeType[]> {
  return writableImageTypes();
}

/** What `supportedEncodeTypes()` found, once it has: lets an interface start from the answer. */
export function knownEncodeTypes(): readonly EncodeType[] | null {
  return knownWritableImageTypes();
}

/** Whether any alpha value is below 255, read in strips so a large canvas is never copied whole. */
export function hasTransparency(canvas: CanvasLike): boolean {
  const context = context2d(canvas);
  const { width, height } = canvas;
  const rows = Math.max(1, Math.floor(1_048_576 / Math.max(1, width)));
  for (let y = 0; y < height; y += rows) {
    const data = context.getImageData(0, y, width, Math.min(rows, height - y)).data;
    for (let index = 3; index < data.length; index += 4) {
      if (data[index] !== 255) return true;
    }
  }
  return false;
}

export type ConvertOptions = RenderOptions & {
  type: EncodeType;
  /** 1 to 100 for JPEG, WebP and AVIF. */
  quality?: number;
  /** Colour under transparent pixels. Always applied for JPEG (default white), which has no alpha. */
  background?: string;
  signal?: AbortSignal;
};

export type Converted = {
  blob: Blob;
  width: number;
  height: number;
  source: Pick<DecodedImage, 'width' | 'height' | 'format' | 'animated'>;
};

/** Decode, redraw and encode one file, releasing every bitmap and canvas on the way out. */
export async function convertImage(blob: Blob, options: ConvertOptions): Promise<Converted> {
  const { type, quality, signal, ...render } = options;
  const image = await decodeImage(blob, { signal, maxPixels: options.maxPixels });
  let canvas: CanvasLike | null = null;
  try {
    const background = ENCODE_INFO[type].alpha
      ? render.background
      : (render.background ?? '#ffffff');
    canvas = renderToCanvas(image.bitmap, { ...render, background });
    signal?.throwIfAborted();
    const out = await encodeCanvas(canvas, { type, quality });
    signal?.throwIfAborted();
    return {
      blob: out,
      width: canvas.width,
      height: canvas.height,
      source: {
        width: image.width,
        height: image.height,
        format: image.format,
        animated: image.animated,
      },
    };
  } finally {
    image.close();
    releaseCanvas(canvas);
  }
}
