import {
  ENCODE_INFO,
  FORMAT_LABEL,
  type EncodeType,
  type ImageFormat,
} from '@/engines/image-canvas';
import { nearestFormatType } from '@/engines/image-output';
import { baseName } from '@/lib/files';
import { s } from './strings';

export type Size = { width: number; height: number };
export type CompressFormat = 'webp' | 'jpeg' | 'png';
/** What "Save as" offers: one format for every file, or each file's own. */
export type SaveAs = CompressFormat | 'same';

const FORMAT_OF_TYPE: Readonly<Record<EncodeType, CompressFormat | null>> = {
  'image/jpeg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': null,
};

/**
 * The format "Same as original" writes a file in: its own where this browser
 * writes it, otherwise the nearest it can (see `nearestFormatType`). This tool
 * does not write AVIF, so an AVIF comes out as WebP or PNG.
 */
export function sameAsOriginal(
  source: ImageFormat | null,
  writable: readonly EncodeType[],
): CompressFormat {
  const type = nearestFormatType(
    source,
    writable.filter((entry) => entry !== 'image/avif'),
  );
  return FORMAT_OF_TYPE[type] ?? 'png';
}

/** The format a file is written in for a "Save as" choice. */
export function chosenFormat(
  choice: SaveAs,
  source: ImageFormat | null,
  writable: readonly EncodeType[],
): CompressFormat {
  return choice === 'same' ? sameAsOriginal(source, writable) : choice;
}

/** Formats a browser may write, unlike HEIC or GIF, which none does. */
const SOMETIMES_WRITTEN: ReadonlySet<ImageFormat> = new Set(['webp', 'avif']);

/**
 * What the file list says when "Same as original" cannot keep a file's format:
 * which format it gets instead, and why. Nothing when the format is kept or the
 * file is not recognised.
 */
export function sameFormatNote(
  source: ImageFormat | null,
  writable: readonly EncodeType[],
): string | undefined {
  if (source === null) return undefined;
  const target = sameAsOriginal(source, writable);
  if (target === source) return undefined;
  const from = FORMAT_LABEL[source];
  const to = ENCODE_INFO[FORMATS[target].mime as EncodeType].label;
  return SOMETIMES_WRITTEN.has(source)
    ? s.sameBecomesHere(from, to)
    : s.sameBecomesEverywhere(from, to);
}

export type CompressOptions = {
  format: CompressFormat;
  /** 1 to 100. Ignored for PNG. */
  quality: number;
  /** Longest side in pixels; 0 keeps the original size. */
  maxSide: number;
  /** Fill for transparent areas when saving as JPEG. */
  background: string;
};

export const FORMATS: Record<
  CompressFormat,
  { mime: string; extension: string; lossy: boolean; alpha: boolean }
> = {
  webp: { mime: 'image/webp', extension: 'webp', lossy: true, alpha: true },
  jpeg: { mime: 'image/jpeg', extension: 'jpg', lossy: true, alpha: false },
  png: { mime: 'image/png', extension: 'png', lossy: false, alpha: true },
};

/** The format each choice writes, for narrowing the choice to what this browser can write. */
export const TYPE_OF: Readonly<Record<SaveAs, EncodeType | null>> = {
  same: null,
  webp: 'image/webp',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

/** Where the choice starts: Same as original, which every browser can follow. */
export const PREFERRED: readonly SaveAs[] = ['same', 'webp', 'jpeg', 'png'];

/**
 * Where a preset that names a format starts when this browser cannot write it: the next format
 * it can (WebP, else JPEG), so a preset for small web images stays one.
 */
export const PRESET_PREFERRED: readonly SaveAs[] = ['webp', 'jpeg', 'png', 'same'];

/** Scales a size down so its longest side is at most `maxSide`. Never enlarges. */
export function fitLongestSide(size: Size, maxSide: number): Size {
  const longest = Math.max(size.width, size.height);
  if (!(maxSide > 0) || longest <= maxSide) return { width: size.width, height: size.height };
  const factor = maxSide / longest;
  return {
    width: Math.max(1, Math.round(size.width * factor)),
    height: Math.max(1, Math.round(size.height * factor)),
  };
}

/** Canvas quality argument (0 to 1), or undefined for lossless output. */
export function encoderQuality(format: CompressFormat, quality: number): number | undefined {
  if (!FORMATS[format].lossy) return undefined;
  return Math.min(100, Math.max(1, Math.round(quality))) / 100;
}

/** "photo.png" -> "photo.webp". If the extension is unchanged, "-min" is added. */
export function outputName(inputName: string, format: CompressFormat): string {
  const { extension } = FORMATS[format];
  const base = baseName(inputName) || 'image';
  const current = inputName.slice(base.length + 1).toLowerCase();
  const same = current === extension || (extension === 'jpg' && current === 'jpeg');
  return `${base}${same ? '-min' : ''}.${extension}`;
}

/** Fraction of the original size that was saved. Negative if the file grew. */
export function savedFraction(before: number, after: number): number {
  return before > 0 ? (before - after) / before : 0;
}

function tag(bytes: Uint8Array, offset: number, length = 4): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

/** A 32-bit length. Bytes past the end of the file count as zero. */
function uint32(bytes: Uint8Array, offset: number, littleEndian: boolean): number {
  const at = (index: number) => bytes[offset + (littleEndian ? 3 - index : index)] ?? 0;
  return ((at(0) << 24) | (at(1) << 16) | (at(2) << 8) | at(3)) >>> 0;
}

/** Bytes taken by a GIF color table, from the packed field that announces it. */
function gifColorTable(packed: number): number {
  return packed & 0x80 ? 3 * 2 ** ((packed & 0x07) + 1) : 0;
}

/** Steps over a run of GIF data sub-blocks, including the empty one that ends it. */
function skipGifSubBlocks(bytes: Uint8Array, start: number): number {
  let offset = start;
  while (offset < bytes.length) {
    const size = bytes[offset] ?? 0;
    offset += size + 1;
    if (size === 0) break;
  }
  return offset;
}

function isAnimatedGif(bytes: Uint8Array): boolean {
  // The header and screen descriptor, then the global color table if there is one.
  let offset = 13 + gifColorTable(bytes[10] ?? 0);
  let frames = 0;
  while (offset < bytes.length) {
    const block = bytes[offset];
    if (block === 0x2c) {
      frames += 1;
      if (frames > 1) return true;
      // An image: its descriptor, a local color table, the code size, then pixel data.
      offset = skipGifSubBlocks(bytes, offset + 10 + gifColorTable(bytes[offset + 9] ?? 0) + 1);
    } else if (block === 0x21) {
      // An extension: its label, then data.
      offset = skipGifSubBlocks(bytes, offset + 2);
    } else {
      // The trailer, or damage.
      break;
    }
  }
  return false;
}

function isAnimatedPng(bytes: Uint8Array): boolean {
  // Chunks follow the 8-byte signature: length, name, data, checksum.
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const name = tag(bytes, offset + 4);
    // The animation header counts the frames, and must come before the image data.
    if (name === 'acTL') return uint32(bytes, offset + 8, false) > 1;
    if (name === 'IDAT') return false;
    offset += 12 + uint32(bytes, offset, false);
  }
  return false;
}

function isAnimatedWebp(bytes: Uint8Array): boolean {
  // Chunks follow the 12-byte header: name, length, data padded to an even length.
  let frames = 0;
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    if (tag(bytes, offset) === 'ANMF') {
      frames += 1;
      if (frames > 1) return true;
    }
    const length = uint32(bytes, offset + 4, true);
    offset += 8 + length + (length % 2);
  }
  return false;
}

function isAvifSequence(bytes: Uint8Array): boolean {
  // The first box names a major brand at 8 and, after a version number,
  // compatible brands from 16. "avis" marks an image sequence.
  const end = Math.min(uint32(bytes, 0, false), bytes.length);
  for (let offset = 8; offset + 4 <= end; offset += 4) {
    if (offset !== 12 && tag(bytes, offset) === 'avis') return true;
  }
  return false;
}

/**
 * Whether an image file holds an animation: a GIF, WebP or PNG with more than
 * one frame, or an AVIF image sequence. Only the file's structure is read; no
 * pixels are decoded. Any other file, including a damaged one, is not animated.
 */
export function isAnimated(bytes: Uint8Array): boolean {
  const signature = tag(bytes, 0, 6);
  if (signature === 'GIF87a' || signature === 'GIF89a') return isAnimatedGif(bytes);
  if (tag(bytes, 0, 8) === '\x89PNG\r\n\x1a\n') return isAnimatedPng(bytes);
  if (tag(bytes, 0) === 'RIFF' && tag(bytes, 8) === 'WEBP') return isAnimatedWebp(bytes);
  if (tag(bytes, 4) === 'ftyp') return isAvifSequence(bytes);
  return false;
}

/**
 * The line shown beside a file in the list. A browser decodes only the first
 * frame of an animation, so the result is a still picture. This says so next
 * to the sizes, which would otherwise read as a saving on the animation. A
 * picture this device opened at a reduced size (`openedAt`) says so too, with
 * its real size first.
 */
export function describeImage(
  size: Size,
  animated: boolean,
  openedAt?: Size | null,
  note?: string,
): string {
  const real = s.dimensions(size.width, size.height);
  const dimensions = openedAt ? s.openedAt(real, openedAt.width, openedAt.height) : real;
  const line = animated ? s.animatedFirstFrameOnly(dimensions) : dimensions;
  return note ? s.withNote(line, note) : line;
}
