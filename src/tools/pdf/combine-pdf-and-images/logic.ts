import { sniffImageType } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

/** Points per millimetre: a point is 1/72 inch. */
const MM = 72 / 25.4;
export const A4 = { width: 595.28, height: 841.89 } as const;
export const LETTER = { width: 612, height: 792 } as const;
/** An image page the image's own size is drawn at 96 pixels per inch. */
export const POINTS_PER_PIXEL = 72 / 96;
/** The page sizes the PDF format allows, in points. */
export const MIN_SIDE = 3;
export const MAX_SIDE = 14_400;
/** The most pages one result may have. */
export const MAX_PAGES = 5000;
/** The most pixels one image may have: the PNG writer holds every one of them in memory. */
export const MAX_IMAGE_PIXELS = 40_000_000;

export type Size = { width: number; height: number };
export type Box = Size & { x: number; y: number };

export type ImageFormat = 'jpeg' | 'png' | 'webp';
export type InputKind = { kind: 'pdf' } | { kind: 'image'; format: ImageFormat; size?: Size };

const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-

/**
 * What a file is, from its first bytes (never its name): a PDF, or a JPEG, PNG
 * or WebP image with its stored pixel size where the header gives it. A PDF's
 * signature may sit up to 1,024 bytes in, as readers allow.
 */
export function classifyFile(head: Uint8Array, name: string): InputKind {
  const limit = Math.min(head.length - PDF_SIGNATURE.length, 1024);
  for (let at = 0; at <= limit; at += 1) {
    if (PDF_SIGNATURE.every((byte, offset) => head[at + offset] === byte)) return { kind: 'pdf' };
  }
  const sniffed = sniffImageType(head);
  if (
    sniffed &&
    (sniffed.format === 'jpeg' || sniffed.format === 'png' || sniffed.format === 'webp')
  ) {
    const size =
      sniffed.width && sniffed.height
        ? { width: sniffed.width, height: sniffed.height }
        : undefined;
    return { kind: 'image', format: sniffed.format, ...(size ? { size } : {}) };
  }
  throw new ToolError(s.notSupported(name), { detail: s.notSupportedDetail });
}

/** Refuses an image whose pixel count is over the limit, naming the file. */
export function checkImagePixels(name: string, size: Size): void {
  if (size.width * size.height > MAX_IMAGE_PIXELS) {
    throw new ToolError(s.imageTooLarge(name, MAX_IMAGE_PIXELS / 1_000_000), {
      detail: s.imageTooLargeDetail,
    });
  }
}

let crcTable: Uint32Array | undefined;

/** CRC-32 as PNG chunks carry it, over bytes[start, end). */
function crc32(bytes: Uint8Array, start: number, end: number): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let bit = 0; bit < 8; bit += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = ~0;
  for (let at = start; at < end; at += 1) {
    crc = (crcTable[(crc ^ (bytes[at] as number)) & 0xff] as number) ^ (crc >>> 8);
  }
  return ~crc >>> 0;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** What a PNG's header says, and where its compressed pixel data lies. */
export type PngLayout = {
  width: number;
  height: number;
  colour: number;
  depth: number;
  interlace: number;
  data: Uint8Array[];
};

/** Samples per pixel, and the bit depths allowed, for each PNG colour type. */
const PNG_CHANNELS: Readonly<Record<number, number>> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const PNG_DEPTHS: Readonly<Record<number, readonly number[]>> = {
  0: [1, 2, 4, 8, 16],
  2: [8, 16],
  3: [1, 2, 4, 8],
  4: [8, 16],
  6: [8, 16],
};
/** Adam7: each pass's first column, first row, column step and row step. */
const ADAM7 = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
] as const;

function pngDamaged(name: string, cause?: unknown): ToolError {
  return new ToolError(s.imageUnreadable(name), { detail: s.imageDamagedDetail, cause });
}

/**
 * Refuses, naming the file, a PNG that is not whole: every chunk must fit and
 * match its checksum, from IHDR through image data to IEND, and the header
 * must describe a PNG that can exist. Returns the header and the image data.
 */
export function checkPngIntact(bytes: Uint8Array, name: string): PngLayout {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (!PNG_SIGNATURE.every((byte, at) => bytes[at] === byte)) throw pngDamaged(name);
  let at = PNG_SIGNATURE.length;
  let header: Omit<PngLayout, 'data'> | undefined;
  const data: Uint8Array[] = [];
  for (;;) {
    if (at + 12 > bytes.length) throw pngDamaged(name);
    const length = view.getUint32(at);
    const end = at + 8 + length;
    if (end + 4 > bytes.length) throw pngDamaged(name);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (crc32(bytes, at + 4, end) !== view.getUint32(end)) throw pngDamaged(name);
    if (!header) {
      if (type !== 'IHDR' || length !== 13) throw pngDamaged(name);
      header = {
        width: view.getUint32(at + 8),
        height: view.getUint32(at + 12),
        depth: bytes[at + 16] as number,
        colour: bytes[at + 17] as number,
        interlace: bytes[at + 20] as number,
      };
      const depths = PNG_DEPTHS[header.colour];
      if (
        header.width < 1 ||
        header.height < 1 ||
        !depths?.includes(header.depth) ||
        header.interlace > 1
      ) {
        throw pngDamaged(name);
      }
    }
    if (type === 'IDAT') data.push(bytes.subarray(at + 8, end));
    if (type === 'IEND') {
      if (data.length === 0) throw pngDamaged(name);
      return { ...header, data };
    }
    at = end + 4;
  }
}

/** How many bytes a PNG's pixel data inflates to: filter byte plus samples, row by row, per pass. */
export function pngDataLength(png: Omit<PngLayout, 'data'>): number {
  const bits = (PNG_CHANNELS[png.colour] ?? 0) * png.depth;
  const rows = (width: number, height: number) =>
    width > 0 && height > 0 ? height * (1 + Math.ceil((width * bits) / 8)) : 0;
  if (png.interlace === 0) return rows(png.width, png.height);
  return ADAM7.reduce(
    (sum, [x, y, dx, dy]) =>
      sum + rows(Math.ceil((png.width - x) / dx), Math.ceil((png.height - y) / dy)),
    0,
  );
}

/** Input fed to the inflater at a time: at most about 16 MB of output can follow from it. */
const INFLATE_SLICE = 16 * 1024;

/**
 * Refuses, naming the file, a PNG whose pixel data does not inflate to exactly
 * the size its header implies: a stream cut short (on which the PDF writer's
 * own decoder never returns), damaged, or one that inflates to more, which is
 * stopped as soon as it passes the size rather than inflated in full. The
 * output is counted, not kept.
 */
export async function checkPngData(png: PngLayout, name: string): Promise<void> {
  const { Unzlib } = await import('fflate');
  const expected = pngDataLength(png);
  let produced = 0;
  const inflater = new Unzlib((chunk) => {
    produced += chunk.length;
    if (produced > expected) throw pngDamaged(name);
  });
  try {
    for (const part of png.data) {
      for (let at = 0; at < part.length; at += INFLATE_SLICE) {
        inflater.push(part.subarray(at, at + INFLATE_SLICE));
      }
    }
    inflater.push(new Uint8Array(0), true);
  } catch (cause) {
    throw cause instanceof ToolError ? cause : pngDamaged(name, cause);
  }
  if (produced !== expected) throw pngDamaged(name);
}

/** The size a page shows at: its media box, turned when the page is rotated a quarter. */
export function shownSize(page: Size & { rotation: number }): Size {
  const quarter = ((page.rotation % 180) + 180) % 180 === 90;
  return quarter
    ? { width: page.height, height: page.width }
    : { width: page.width, height: page.height };
}

/** An image's upright pixel size: EXIF orientations 5 to 8 swap its sides. */
export function uprightSize(size: Size, orientation = 1): Size {
  return orientation >= 5 && orientation <= 8
    ? { width: size.height, height: size.width }
    : { width: size.width, height: size.height };
}

/** One entry of the list, in order: a PDF's shown page sizes, or an image's upright pixel size. */
export type SequenceItem = { kind: 'pdf'; pages: readonly Size[] } | { kind: 'image'; size: Size };

/** Where an image goes: the page made for it and the box it is drawn in, in points. */
export type ImagePage = { page: Size; box: Box };

/** `inner` scaled to fit inside `outer` with its proportions kept, centred. */
export function fitInside(inner: Size, outer: Box): Box {
  const scale = Math.min(outer.width / inner.width, outer.height / inner.height);
  const width = inner.width * scale;
  const height = inner.height * scale;
  return {
    x: outer.x + (outer.width - width) / 2,
    y: outer.y + (outer.height - height) / 2,
    width,
    height,
  };
}

/** A page exactly the image's size at 96 pixels per inch, kept within what a PDF allows. */
function imageOwnPage(size: Size): Size {
  let width = size.width * POINTS_PER_PIXEL;
  let height = size.height * POINTS_PER_PIXEL;
  const down = Math.min(1, MAX_SIDE / Math.max(width, height));
  width *= down;
  height *= down;
  // A sliver of an image keeps its proportions in the box; only the page is widened.
  return {
    width: Math.min(MAX_SIDE, Math.max(MIN_SIDE, width)),
    height: Math.min(MAX_SIDE, Math.max(MIN_SIDE, height)),
  };
}

/** The paper size an image takes before turning, under each setting. */
function paperFor(items: readonly SequenceItem[], index: number, options: Options): Size {
  if (options.pageSize === 'a4') return A4;
  if (options.pageSize === 'letter') return LETTER;
  for (let at = index - 1; at >= 0; at -= 1) {
    const item = items[at];
    const last = item?.kind === 'pdf' ? item.pages[item.pages.length - 1] : undefined;
    if (last) return last;
  }
  for (let at = index + 1; at < items.length; at += 1) {
    const item = items[at];
    const first = item?.kind === 'pdf' ? item.pages[0] : undefined;
    if (first) return first;
  }
  return A4;
}

/**
 * The page and box of every image in the list (null for a PDF), under the
 * stated rule: the paper size chosen (or that of the nearest PDF page before
 * the image, else the first after it, else A4), turned to the image's
 * orientation when asked, with the image fitted inside the margin, proportions
 * kept and centred; or a page exactly the image's size. A margin is held to a
 * quarter of the page's shorter side so a small page keeps room for its image.
 * Refuses a result of more than MAX_PAGES pages.
 */
export function planImagePages(
  items: readonly SequenceItem[],
  options: Options,
): (ImagePage | null)[] {
  if (items.length === 0) throw new ToolError(s.nothingToCombine);
  const total = items.reduce((sum, item) => sum + (item.kind === 'pdf' ? item.pages.length : 1), 0);
  if (total > MAX_PAGES) {
    throw new ToolError(s.tooManyPages(total, MAX_PAGES), { detail: s.tooManyPagesDetail });
  }
  return items.map((item, index) => {
    if (item.kind === 'pdf') return null;
    const image = {
      width: Math.max(1, item.size.width),
      height: Math.max(1, item.size.height),
    };
    if (options.pageSize === 'image') {
      const page = imageOwnPage(image);
      return { page, box: fitInside(image, { x: 0, y: 0, ...page }) };
    }
    const paper = paperFor(items, index, options);
    const paperLandscape = paper.width > paper.height;
    const imageLandscape = image.width > image.height;
    const turn =
      options.turnToFit &&
      image.width !== image.height &&
      paperLandscape !== imageLandscape &&
      paper.width !== paper.height;
    const page = turn
      ? { width: paper.height, height: paper.width }
      : { width: paper.width, height: paper.height };
    const margin = Math.min(
      Math.max(0, options.margin) * MM,
      Math.min(page.width, page.height) / 4,
    );
    const area = {
      x: margin,
      y: margin,
      width: page.width - 2 * margin,
      height: page.height - 2 * margin,
    };
    return { page, box: fitInside(image, area) };
  });
}

/** "scan.pdf" first in the list gives "scan-combined.pdf"; an image first keeps its base name. */
export function combinedName(firstName: string | undefined): string {
  const base = (firstName ?? '').replace(/\.[^./\\]*$/, '').trim() || 'document';
  return `${base}-${s.suffix}.pdf`;
}
