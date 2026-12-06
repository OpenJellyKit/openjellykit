/**
 * Images ready to embed: JPEG kept byte for byte (with its EXIF orientation
 * noted, so it is drawn upright), PNG as it is, anything else the browser can
 * open redrawn through image-canvas. Conversion needs a browser.
 */
import {
  convertImage,
  sniffImageType,
  type ImageFormat as SniffedFormat,
} from '@/engines/image-canvas';
import { readMetadata } from '@/engines/image-metadata';
import { readBytes } from '@/lib/files';
import type { ImageBlock } from './model';

/** Lossy sources go to JPEG, which keeps them small; the rest to PNG, which loses nothing. */
const TO_JPEG: ReadonlySet<SniffedFormat> = new Set(['heic', 'avif', 'webp', 'jxl']);

export type ImageInput = { alt?: string; width?: number; signal?: AbortSignal };

/** JPEG orientation from EXIF, 1 when absent or unreadable. */
export async function jpegOrientation(data: Uint8Array): Promise<number> {
  try {
    const orientation = (await readMetadata(data)).orientation;
    return orientation && orientation >= 1 && orientation <= 8 ? orientation : 1;
  } catch {
    return 1;
  }
}

/**
 * An image block from the bytes of any image this browser can open. Throws
 * image-canvas's ToolError for what it cannot (TIFF outside Safari, a
 * damaged file, not an image). HEIC opens everywhere, through the HEIF engine.
 */
export async function imageBlock(data: Uint8Array, input: ImageInput = {}): Promise<ImageBlock> {
  const sniffed = sniffImageType(data);
  const extra = {
    ...(input.alt ? { alt: input.alt } : {}),
    ...(input.width ? { width: input.width } : {}),
  };
  if (sniffed?.format === 'jpeg' && sniffed.width && sniffed.height) {
    return {
      type: 'image',
      data,
      format: 'jpeg',
      pixelWidth: sniffed.width,
      pixelHeight: sniffed.height,
      orientation: await jpegOrientation(data),
      ...extra,
    };
  }
  if (sniffed?.format === 'png' && sniffed.width && sniffed.height && !sniffed.animated) {
    return {
      type: 'image',
      data,
      format: 'png',
      pixelWidth: sniffed.width,
      pixelHeight: sniffed.height,
      ...extra,
    };
  }
  const jpeg = sniffed ? TO_JPEG.has(sniffed.format) : false;
  const converted = await convertImage(new Blob([data as Uint8Array<ArrayBuffer>]), {
    type: jpeg ? 'image/jpeg' : 'image/png',
    quality: 92,
    signal: input.signal,
  });
  return {
    type: 'image',
    data: await readBytes(converted.blob),
    format: jpeg ? 'jpeg' : 'png',
    pixelWidth: converted.width,
    pixelHeight: converted.height,
    ...extra,
  };
}

/** The bytes of a `data:image/…` URL, or null for anything else. */
export function dataUrlBytes(url: string): Uint8Array | null {
  const match = /^data:(image\/[\w.+-]+)?((?:;[\w-]+=[^;,]*)*)(;base64)?,(.*)$/is.exec(url.trim());
  if (!match || !match[1]) return null;
  const payload = match[4] ?? '';
  try {
    if (match[3]) {
      const binary = atob(payload.replace(/\s+/g, ''));
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1)
        bytes[index] = binary.charCodeAt(index);
      return bytes;
    }
    const bytes: number[] = [];
    for (let index = 0; index < payload.length; index += 1) {
      const hex = payload.slice(index + 1, index + 3);
      if (payload[index] === '%' && /^[0-9a-f]{2}$/i.test(hex)) {
        bytes.push(parseInt(hex, 16));
        index += 2;
      } else bytes.push(payload.charCodeAt(index) & 0xff);
    }
    return Uint8Array.from(bytes);
  } catch {
    return null;
  }
}
