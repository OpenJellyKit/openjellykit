/**
 * Recognises an image by its first bytes, never by its name or its declared type, and reads the
 * pixel size from the header where the format makes that cheap. Works on a prefix of the file:
 * a truncated buffer gives a partial answer (no size, or `animated: false`), never an exception.
 */

export type ImageFormat =
  'jpeg' | 'png' | 'gif' | 'webp' | 'avif' | 'heic' | 'tiff' | 'bmp' | 'ico' | 'svg' | 'jxl';

export type SniffResult = {
  format: ImageFormat;
  /** The canonical MIME type of the format. */
  mime: string;
  /** True when the file holds more than one frame (GIF, APNG, animated WebP, AVIF sequence). */
  animated: boolean;
  /** Stored pixel size, before any EXIF rotation, when the header gives it. */
  width?: number;
  height?: number;
};

export const MIME_OF: Readonly<Record<ImageFormat, string>> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  heic: 'image/heic',
  tiff: 'image/tiff',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  svg: 'image/svg+xml',
  jxl: 'image/jxl',
};

function ascii(bytes: Uint8Array, start: number, length: number): string {
  if (start + length > bytes.length) return '';
  let out = '';
  for (let i = start; i < start + length; i++) out += String.fromCharCode(bytes[i] as number);
  return out;
}

const u16be = (b: Uint8Array, i: number) => ((b[i] ?? 0) << 8) | (b[i + 1] ?? 0);
const u16le = (b: Uint8Array, i: number) => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8);
const u24le = (b: Uint8Array, i: number) => u16le(b, i) | ((b[i + 2] ?? 0) << 16);
const u32be = (b: Uint8Array, i: number) => u16be(b, i) * 0x10000 + u16be(b, i + 2);
const u32le = (b: Uint8Array, i: number) => u16le(b, i) + u16le(b, i + 2) * 0x10000;
const i32le = (b: Uint8Array, i: number) => u32le(b, i) | 0;

function result(
  format: ImageFormat,
  animated = false,
  size?: { width: number; height: number } | null,
): SniffResult {
  const out: SniffResult = { format, mime: MIME_OF[format], animated };
  if (size && size.width > 0 && size.height > 0) {
    out.width = size.width;
    out.height = size.height;
  }
  return out;
}

function png(bytes: Uint8Array): SniffResult {
  const size =
    ascii(bytes, 12, 4) === 'IHDR' && bytes.length >= 24
      ? { width: u32be(bytes, 16), height: u32be(bytes, 20) }
      : null;
  // APNG announces itself with an acTL chunk, which must come before the first IDAT.
  let animated = false;
  let at = 8;
  while (at + 8 <= bytes.length) {
    const length = u32be(bytes, at);
    const type = ascii(bytes, at + 4, 4);
    if (type === 'acTL') animated = true;
    if (type === 'acTL' || type === 'IDAT' || type === 'IEND') break;
    at += 12 + length;
  }
  return result('png', animated, size);
}

/** Counts GIF image descriptors, stopping at two or wherever the buffer ends. */
function gifFrames(bytes: Uint8Array): number {
  let at = 13;
  const flags = bytes[10] ?? 0;
  if (flags & 0x80) at += 3 * 2 ** ((flags & 7) + 1);
  let frames = 0;
  const skipSubBlocks = () => {
    while (at < bytes.length) {
      const size = bytes[at] as number;
      at += 1 + size;
      if (size === 0) return true;
    }
    return false;
  };
  while (at < bytes.length && frames < 2) {
    const block = bytes[at];
    if (block === 0x21) {
      at += 2;
      if (!skipSubBlocks()) break;
    } else if (block === 0x2c) {
      frames++;
      const local = bytes[at + 9] ?? 0;
      at += 10;
      if (local & 0x80) at += 3 * 2 ** ((local & 7) + 1);
      at += 1; // LZW minimum code size
      if (!skipSubBlocks()) break;
    } else {
      break;
    }
  }
  return frames;
}

function webp(bytes: Uint8Array): SniffResult {
  const chunk = ascii(bytes, 12, 4);
  if (chunk === 'VP8X') {
    const animated = ((bytes[20] ?? 0) & 0x02) !== 0;
    const size =
      bytes.length >= 30 ? { width: u24le(bytes, 24) + 1, height: u24le(bytes, 27) + 1 } : null;
    return result('webp', animated, size);
  }
  if (chunk === 'VP8L' && bytes[20] === 0x2f && bytes.length >= 25) {
    const bits = u32le(bytes, 21);
    return result('webp', false, {
      width: (bits & 0x3fff) + 1,
      height: ((bits >>> 14) & 0x3fff) + 1,
    });
  }
  if (chunk === 'VP8 ' && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
    return result('webp', false, {
      width: u16le(bytes, 26) & 0x3fff,
      height: u16le(bytes, 28) & 0x3fff,
    });
  }
  return result('webp');
}

const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1] as number;
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      at += 2;
      continue;
    }
    const length = u16be(bytes, at + 2);
    if (SOF.has(marker)) {
      if (at + 9 > bytes.length) return null;
      return { height: u16be(bytes, at + 5), width: u16be(bytes, at + 7) };
    }
    if (length < 2) return null;
    at += 2 + length;
  }
  return null;
}

function bmp(bytes: Uint8Array): SniffResult | null {
  const header = u32le(bytes, 14);
  if (header === 12)
    return result('bmp', false, { width: u16le(bytes, 18), height: u16le(bytes, 20) });
  if (![40, 52, 56, 64, 108, 124].includes(header)) return null;
  return result('bmp', false, {
    width: Math.abs(i32le(bytes, 18)),
    height: Math.abs(i32le(bytes, 22)),
  });
}

function isoBrands(bytes: Uint8Array): string[] {
  const boxSize = Math.min(u32be(bytes, 0), bytes.length, 4096);
  const brands = [ascii(bytes, 8, 4)];
  for (let at = 16; at + 4 <= boxSize; at += 4) brands.push(ascii(bytes, at, 4));
  return brands;
}

const AVIF_BRANDS = new Set(['avif', 'avis']);
const HEIC_BRANDS = new Set([
  'heic',
  'heix',
  'hevc',
  'hevx',
  'heim',
  'heis',
  'hevm',
  'hevs',
  'mif1',
  'mif2',
  'mif3',
  'msf1',
  'miaf',
]);
const SEQUENCE_BRANDS = new Set(['avis', 'hevc', 'hevx', 'hevm', 'hevs', 'msf1']);

function isSvg(bytes: Uint8Array): boolean {
  let text = ascii(bytes, 0, Math.min(bytes.length, 2048));
  if (!text) return false;
  text = text.replace(/^\xef\xbb\xbf/, '').trimStart();
  if (!text.startsWith('<')) return false;
  return /<svg[\s>/]/i.test(text);
}

/** What kind of image these bytes start, or null when they are not a recognised image. */
export function sniffImageType(bytes: Uint8Array): SniffResult | null {
  if (bytes.length < 4) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return result('jpeg', false, jpegSize(bytes));
  }
  if (ascii(bytes, 0, 8) === '\x89PNG\r\n\x1a\n') return png(bytes);
  const gif = ascii(bytes, 0, 6);
  if (gif === 'GIF87a' || gif === 'GIF89a') {
    const size = bytes.length >= 10 ? { width: u16le(bytes, 6), height: u16le(bytes, 8) } : null;
    return result('gif', gifFrames(bytes) > 1, size);
  }
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return webp(bytes);
  if (ascii(bytes, 4, 4) === 'ftyp') {
    const brands = isoBrands(bytes);
    const animated = brands.some((brand) => SEQUENCE_BRANDS.has(brand));
    if (brands.some((brand) => AVIF_BRANDS.has(brand))) return result('avif', animated);
    if (brands.some((brand) => HEIC_BRANDS.has(brand))) return result('heic', animated);
    return null;
  }
  const four = ascii(bytes, 0, 4);
  if (four === 'II*\0' || four === 'MM\0*') return result('tiff');
  if (bytes[0] === 0xff && bytes[1] === 0x0a) return result('jxl');
  if (ascii(bytes, 4, 8) === 'JXL \r\n\x87\n') return result('jxl');
  if (bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0 && u16le(bytes, 4) > 0) {
    return result('ico', false, {
      width: bytes[6] === 0 ? 256 : (bytes[6] as number),
      height: bytes[7] === 0 ? 256 : (bytes[7] as number),
    });
  }
  if (bytes[0] === 0x42 && bytes[1] === 0x4d && bytes.length >= 26) {
    const found = bmp(bytes);
    if (found) return found;
  }
  if (isSvg(bytes)) return result('svg');
  return null;
}
