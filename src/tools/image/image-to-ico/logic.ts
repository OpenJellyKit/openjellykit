import type { Size } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export const ICON_SIZES = [16, 24, 32, 48, 64, 128, 256] as const;
export type IconSize = (typeof ICON_SIZES)[number];

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const HEADER_BYTES = 6;
const ENTRY_BYTES = 16;

/** The sizes switched on, smallest first. */
export function chosenSizes(options: Options): IconSize[] {
  const sizes = ICON_SIZES.filter((size) => options[`s${size}`]);
  if (sizes.length === 0) throw new ToolError(s.noSizes);
  return sizes;
}

export type Placement = {
  /** Source rectangle, in source pixels. */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** Destination rectangle on the square icon. */
  dx: number;
  dy: number;
  dw: number;
  dh: number;
};

/**
 * Where a picture goes on a square icon. `contain` shows all of it, centred, with transparent bars;
 * `cover` fills the square and trims the longer sides equally.
 */
export function placement(source: Size, size: number, fit: Options['fit']): Placement {
  const { width, height } = source;
  if (fit === 'cover') {
    const side = Math.min(width, height);
    return {
      sx: (width - side) / 2,
      sy: (height - side) / 2,
      sw: side,
      sh: side,
      dx: 0,
      dy: 0,
      dw: size,
      dh: size,
    };
  }
  const scale = size / Math.max(width, height);
  const dw = width * scale;
  const dh = height * scale;
  return { sx: 0, sy: 0, sw: width, sh: height, dx: (size - dw) / 2, dy: (size - dh) / 2, dw, dh };
}

/**
 * Intermediate sizes for shrinking `from` towards `to` by halves. Canvas resampling in one large
 * step skips pixels and leaves a small icon jagged; halving until within a factor of two keeps
 * every source pixel contributing.
 */
export function halvingSteps(from: Size, to: Size): Size[] {
  const steps: Size[] = [];
  let { width, height } = from;
  while (width / 2 >= to.width * 1.0001 && height / 2 >= to.height * 1.0001) {
    width = Math.max(1, Math.round(width / 2));
    height = Math.max(1, Math.round(height / 2));
    steps.push({ width, height });
  }
  return steps;
}

export type IcoImage = { size: number; png: Uint8Array };

/**
 * Writes an ICO file whose images are stored as PNG, which Windows has read since Vista and every
 * current browser reads for favicons. In the directory, a width or height of 256 is written as 0.
 */
export function buildIco(images: readonly IcoImage[]): Uint8Array<ArrayBuffer> {
  if (images.length === 0) throw new ToolError(s.noSizes);
  const sorted = [...images].sort((a, b) => a.size - b.size);
  let offset = HEADER_BYTES + ENTRY_BYTES * sorted.length;
  let total = offset;
  for (const image of sorted) {
    if (!Number.isInteger(image.size) || image.size < 1 || image.size > 256) {
      throw new ToolError(s.badSize);
    }
    if (!PNG_SIGNATURE.every((byte, i) => image.png[i] === byte)) throw new ToolError(s.notPng);
    total += image.png.length;
  }
  if (total > 0xffffffff) throw new ToolError(s.tooLarge);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint16(0, 0, true);
  view.setUint16(2, 1, true);
  view.setUint16(4, sorted.length, true);
  sorted.forEach((image, index) => {
    const at = HEADER_BYTES + ENTRY_BYTES * index;
    const side = image.size === 256 ? 0 : image.size;
    view.setUint8(at, side);
    view.setUint8(at + 1, side);
    view.setUint8(at + 2, 0);
    view.setUint8(at + 3, 0);
    view.setUint16(at + 4, 1, true);
    view.setUint16(at + 6, 32, true);
    view.setUint32(at + 8, image.png.length, true);
    view.setUint32(at + 12, offset, true);
    out.set(image.png, offset);
    offset += image.png.length;
  });
  return out;
}

/** "Logo final.svg" -> "Logo final.ico". */
export function outputName(inputName: string): string {
  const stem = baseName(inputName.trim()) || code`favicon`;
  return code`${stem}.ico`;
}
