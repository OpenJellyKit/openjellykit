import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** pdf.js image kinds (its `ImageKind`): how decoded pixels are packed. */
export const IMAGE_KIND = { gray1bpp: 1, rgb24: 2, rgba32: 3 } as const;

/** What pdf.js hands back for an image: raw pixels, or an ImageBitmap where the browser has one. */
export type DecodedImage = {
  width: number;
  height: number;
  kind?: number;
  data?: ArrayLike<number> | null;
  bitmap?: unknown;
};

export type ImageRef = { kind: 'object'; id: string } | { kind: 'inline'; image: DecodedImage };

export type ImageOps = {
  paintImageXObject: number;
  paintImageXObjectRepeat: number;
  paintInlineImageXObject: number;
};

export const MIN_SIDE = 16;
export const MAX_SIDE = 16_384;
export const MAX_AREA = 100_000_000;
export const MAX_IMAGES = 5_000;

/**
 * The images a page paints, in drawing order, each object once. Stencil masks
 * (shapes painted in the fill color) and groups of tiny inline images are not
 * pictures, so they are left out.
 */
export function findImageOps(
  fnArray: ArrayLike<number>,
  argsArray: ArrayLike<unknown>,
  ops: ImageOps,
): ImageRef[] {
  const refs: ImageRef[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < fnArray.length; i += 1) {
    const fn = fnArray[i];
    const args = argsArray[i];
    const first = Array.isArray(args) ? (args[0] as unknown) : undefined;
    if (fn === ops.paintImageXObject || fn === ops.paintImageXObjectRepeat) {
      if (typeof first === 'string' && !seen.has(first)) {
        seen.add(first);
        refs.push({ kind: 'object', id: first });
      }
    } else if (fn === ops.paintInlineImageXObject && isDecodedImage(first)) {
      refs.push({ kind: 'inline', image: first });
    }
  }
  return refs;
}

export function isDecodedImage(value: unknown): value is DecodedImage {
  if (typeof value !== 'object' || value === null) return false;
  const { width, height } = value as { width?: unknown; height?: unknown };
  return (
    typeof width === 'number' &&
    typeof height === 'number' &&
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    width > 0 &&
    height > 0
  );
}

export function isTiny(width: number, height: number): boolean {
  return width < MIN_SIDE || height < MIN_SIDE;
}

/** Whether this browser can hold the image on a canvas. */
export function fitsCanvas(width: number, height: number, maxArea = MAX_AREA): boolean {
  return width <= MAX_SIDE && height <= MAX_SIDE && width * height <= maxArea;
}

/** pdf.js pixel data to RGBA, as a canvas wants it. 1-bit rows are padded to whole bytes; a set bit is white. */
export function toRgba(image: DecodedImage): Uint8ClampedArray<ArrayBuffer> {
  const { width, height, kind, data } = image;
  const pixels = width * height;
  const out = new Uint8ClampedArray(pixels * 4);
  if (!data) throw new ToolError(s.badImageData);
  if (kind === IMAGE_KIND.rgba32) {
    if (data.length < pixels * 4) throw new ToolError(s.badImageData);
    for (let i = 0; i < pixels * 4; i += 1) out[i] = data[i] as number;
  } else if (kind === IMAGE_KIND.rgb24) {
    if (data.length < pixels * 3) throw new ToolError(s.badImageData);
    for (let p = 0, i = 0, o = 0; p < pixels; p += 1, i += 3, o += 4) {
      out[o] = data[i] as number;
      out[o + 1] = data[i + 1] as number;
      out[o + 2] = data[i + 2] as number;
      out[o + 3] = 255;
    }
  } else if (kind === IMAGE_KIND.gray1bpp) {
    const rowBytes = Math.ceil(width / 8);
    if (data.length < rowBytes * height) throw new ToolError(s.badImageData);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const bit = ((data[y * rowBytes + (x >> 3)] as number) >> (7 - (x & 7))) & 1;
        const o = (y * width + x) * 4;
        const value = bit ? 255 : 0;
        out[o] = value;
        out[o + 1] = value;
        out[o + 2] = value;
        out[o + 3] = 255;
      }
    }
  } else {
    throw new ToolError(s.badImageData);
  }
  return out;
}

/** Composites RGBA onto white, in place: JPEG has no transparency, and paper is white. */
export function flattenOnWhite<T extends Uint8ClampedArray>(rgba: T): T {
  for (let i = 0; i < rgba.length; i += 4) {
    const alpha = rgba[i + 3] as number;
    if (alpha === 255) continue;
    const keep = alpha / 255;
    const white = 255 * (1 - keep);
    rgba[i] = Math.round((rgba[i] as number) * keep + white);
    rgba[i + 1] = Math.round((rgba[i + 1] as number) * keep + white);
    rgba[i + 2] = Math.round((rgba[i + 2] as number) * keep + white);
    rgba[i + 3] = 255;
  }
  return rgba;
}

/** A 32-bit FNV-1a hash of size and pixels, to save an image repeated under different names once. */
export function fingerprint(width: number, height: number, rgba: ArrayLike<number>): string {
  let hash = 0x811c9dc5;
  const mix = (byte: number) => {
    hash ^= byte & 255;
    hash = Math.imul(hash, 0x01000193);
  };
  for (const value of [width, height])
    for (let shift = 0; shift < 32; shift += 8) mix(value >> shift);
  for (let i = 0; i < rgba.length; i += 1) mix(rgba[i] as number);
  return `${width}x${height}:${(hash >>> 0).toString(16)}`;
}

/** "report.pdf", page 3 of 120, second image, 640 × 480 -> "report-p003-02-640x480.png". */
export function imageFileName(
  pdfName: string,
  page: number,
  pageCount: number,
  index: number,
  width: number,
  height: number,
  format: 'png' | 'jpeg',
): string {
  const base = pdfName.replace(/\.pdf$/i, '') || 'document';
  const digits = Math.max(2, String(pageCount).length);
  const extension = format === 'jpeg' ? 'jpg' : 'png';
  return `${base}-p${String(page).padStart(digits, '0')}-${String(index).padStart(2, '0')}-${width}x${height}.${extension}`;
}

export function reportFileName(pdfName: string): string {
  return `${pdfName.replace(/\.pdf$/i, '') || 'document'}-not-saved.txt`;
}

export function reportText(pdfName: string, lines: string[]): string {
  return [s.reportTitle(pdfName), '', ...lines, ''].join('\n');
}

/** Canvas quality argument (0 to 1) for JPEG; undefined for PNG. */
export function encoderQuality(format: 'png' | 'jpeg', quality: number): number | undefined {
  return format === 'jpeg' ? Math.min(100, Math.max(1, Math.round(quality))) / 100 : undefined;
}
