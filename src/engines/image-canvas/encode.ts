import { ToolError } from '@/lib/errors';
import { assertCanvasTrustworthy, type CanvasLike } from '@/lib/files';
import { sniffImageType } from './sniff';
import { s } from './strings';

/** The formats a canvas may be able to write. */
export type EncodeType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif';

export const ENCODE_TYPES: readonly EncodeType[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
];

export const ENCODE_INFO: Readonly<
  Record<EncodeType, { extension: string; label: string; lossy: boolean; alpha: boolean }>
> = {
  'image/jpeg': { extension: 'jpg', label: s.jpeg, lossy: true, alpha: false },
  'image/png': { extension: 'png', label: s.png, lossy: false, alpha: true },
  'image/webp': { extension: 'webp', label: s.webp, lossy: true, alpha: true },
  'image/avif': { extension: 'avif', label: s.avif, lossy: true, alpha: true },
};

export type EncodeOptions = {
  type: EncodeType;
  /** 1 to 100, for lossy formats. Ignored for PNG. Default 90. */
  quality?: number;
};

/**
 * The best format to write in this browser: WebP where it really writes it, otherwise JPEG for an
 * opaque picture and PNG for one with transparency. `writable` comes from `supportedEncodeTypes()`.
 */
export function preferredEncodeType(
  writable: readonly EncodeType[],
  transparent = false,
): EncodeType {
  if (writable.includes('image/webp')) return 'image/webp';
  return transparent ? 'image/png' : 'image/jpeg';
}

/** The canvas encoder's 0 to 1 quality, or undefined for PNG. */
export function encoderQuality(type: EncodeType, quality = 90): number | undefined {
  if (!ENCODE_INFO[type].lossy) return undefined;
  const q = Number.isFinite(quality) ? quality : 90;
  return Math.min(100, Math.max(1, Math.round(q))) / 100;
}

/**
 * Encodes a canvas and proves the result is the format asked for, by its bytes: browsers that
 * cannot write a format (Safari and WebP, most browsers and AVIF) quietly hand back a PNG. Refuses
 * first when the browser is altering canvas pixels (fingerprinting protection), so noise is never
 * saved as a result.
 */
export async function encodeCanvas(canvas: CanvasLike, options: EncodeOptions): Promise<Blob> {
  assertCanvasTrustworthy();
  return encodeAs(canvas, options);
}

/** `encodeCanvas` without the pixel check: what the format probe uses, which needs no true pixels. */
export async function encodeAs(canvas: CanvasLike, options: EncodeOptions): Promise<Blob> {
  const { type } = options;
  const quality = encoderQuality(type, options.quality);
  let blob: Blob | null;
  if ('convertToBlob' in canvas) {
    blob = await canvas.convertToBlob({ type, quality });
  } else {
    blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  }
  if (!blob || blob.size === 0) throw new ToolError(s.encodeFailed);
  const head = new Uint8Array(await blob.slice(0, 64).arrayBuffer());
  if (sniffImageType(head)?.mime !== type) {
    throw new ToolError(s.cannotWrite(ENCODE_INFO[type].label), { detail: s.cannotWriteDetail });
  }
  return blob.type === type ? blob : new Blob([blob], { type });
}
