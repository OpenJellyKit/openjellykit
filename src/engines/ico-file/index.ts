/**
 * ICO file engine: writes Windows icon files whose images are stored as PNG (supported by every
 * browser and by Windows since Vista), and reads the directory of any icon file. Pure bytes in and
 * out; no DOM. See README.md.
 */

import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** One image to store: PNG bytes and the pixel size they encode. */
export type IcoImage = { width: number; height: number; png: Uint8Array };

/** One entry of an icon file's directory. */
export type IcoEntry = {
  width: number;
  height: number;
  bitCount: number;
  /** True when the image data is a PNG; false for the older BMP-style (DIB) form. */
  png: boolean;
  offset: number;
  length: number;
};

/** The ICO header stores the count in 16 bits; real favicons hold a handful. */
export const MAX_ICO_IMAGES = 64;
export const MAX_ICO_SIDE = 256;

const HEADER = 6;
const ENTRY = 16;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Whether `bytes` start with the PNG signature. */
export function isPng(bytes: Uint8Array): boolean {
  return PNG_SIGNATURE.every((value, index) => bytes[index] === value);
}

function validSide(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= MAX_ICO_SIDE;
}

/**
 * Builds an .ico file from PNG images, smallest first (the order Windows and browsers expect).
 * Throws a `ToolError` for no images, too many, a size outside 1 to 256, a repeated size or data
 * that is not PNG.
 */
export function writeIco(images: readonly IcoImage[]): Uint8Array {
  if (images.length === 0) throw new ToolError(s.noImages);
  if (images.length > MAX_ICO_IMAGES) throw new ToolError(s.tooManyImages(MAX_ICO_IMAGES));
  const seen = new Set<string>();
  for (const image of images) {
    if (!validSide(image.width) || !validSide(image.height)) {
      throw new ToolError(s.badSize(image.width, image.height));
    }
    if (!isPng(image.png)) throw new ToolError(s.notPng);
    const key = `${image.width}x${image.height}`;
    if (seen.has(key)) throw new ToolError(s.duplicateSize(image.width, image.height));
    seen.add(key);
  }
  const sorted = [...images].sort((a, b) => a.width * a.height - b.width * b.height);
  const dataStart = HEADER + ENTRY * sorted.length;
  const total = sorted.reduce((sum, image) => sum + image.png.length, dataStart);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint16(0, 0, true);
  view.setUint16(2, 1, true);
  view.setUint16(4, sorted.length, true);
  let offset = dataStart;
  sorted.forEach((image, index) => {
    const at = HEADER + ENTRY * index;
    // 256 is written as 0: the field is one byte.
    out[at] = image.width % 256;
    out[at + 1] = image.height % 256;
    out[at + 2] = 0;
    out[at + 3] = 0;
    view.setUint16(at + 4, 1, true);
    view.setUint16(at + 6, 32, true);
    view.setUint32(at + 8, image.png.length, true);
    view.setUint32(at + 12, offset, true);
    out.set(image.png, offset);
    offset += image.png.length;
  });
  return out;
}

/** Reads the directory of an .ico file. Throws a `ToolError` if it is not one or is truncated. */
export function readIcoDirectory(bytes: Uint8Array): IcoEntry[] {
  if (bytes.length < HEADER) throw new ToolError(s.notIco);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint16(4, true);
  if (view.getUint16(0, true) !== 0 || view.getUint16(2, true) !== 1 || count === 0) {
    throw new ToolError(s.notIco);
  }
  if (bytes.length < HEADER + ENTRY * count) throw new ToolError(s.damaged);
  const entries: IcoEntry[] = [];
  for (let index = 0; index < count; index += 1) {
    const at = HEADER + ENTRY * index;
    const length = view.getUint32(at + 8, true);
    const offset = view.getUint32(at + 12, true);
    if (offset + length > bytes.length) throw new ToolError(s.damaged);
    entries.push({
      width: bytes[at] || 256,
      height: bytes[at + 1] || 256,
      bitCount: view.getUint16(at + 6, true),
      png: isPng(bytes.subarray(offset, offset + 8)),
      offset,
      length,
    });
  }
  return entries;
}
