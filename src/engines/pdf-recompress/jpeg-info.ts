/**
 * Reads what a JPEG says about itself from its markers, without decoding it:
 * size, sample precision, component count, the coding process and any EXIF
 * orientation. Pure. Stops at the first scan.
 */

export type JpegInfo = {
  width: number;
  height: number;
  precision: number;
  components: number;
  /** Baseline, extended or progressive Huffman: the processes every browser decodes. */
  common: boolean;
  /** EXIF orientation, 1 to 8; 0 when there is none. */
  orientation: number;
};

const COMMON_FRAMES = new Set([0xc0, 0xc1, 0xc2]);
const OTHER_FRAMES = new Set([0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function u16(bytes: Uint8Array, at: number, little = false): number {
  const a = bytes[at] ?? 0;
  const b = bytes[at + 1] ?? 0;
  return little ? a | (b << 8) : (a << 8) | b;
}

function u32(bytes: Uint8Array, at: number, little: boolean): number {
  const high = u16(bytes, little ? at + 2 : at, little);
  const low = u16(bytes, little ? at : at + 2, little);
  return high * 0x10000 + low;
}

/** The orientation tag of an EXIF block (the bytes after "Exif\0\0"), or 0. */
function exifOrientation(bytes: Uint8Array, start: number, end: number): number {
  if (end - start < 8) return 0;
  const order = u16(bytes, start);
  const little = order === 0x4949;
  if (!little && order !== 0x4d4d) return 0;
  const ifd = start + u32(bytes, start + 4, little);
  if (ifd + 2 > end) return 0;
  const count = u16(bytes, ifd, little);
  for (let i = 0; i < count; i += 1) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > end) return 0;
    if (u16(bytes, entry, little) === 0x0112) return u16(bytes, entry + 8, little);
  }
  return 0;
}

/** The facts of a JPEG's frame, or null if the bytes are not a readable JPEG. */
export function readJpegInfo(bytes: Uint8Array): JpegInfo | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let at = 2;
  let orientation = 0;
  let frame: Omit<JpegInfo, 'orientation'> | null = null;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null;
    let marker = bytes[at + 1] ?? 0;
    // Any number of 0xFF fill bytes may precede a marker.
    while (marker === 0xff && at + 2 < bytes.length) {
      at += 1;
      marker = bytes[at + 1] ?? 0;
    }
    if (marker === 0x00 || marker === 0xff) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2;
      continue;
    }
    if (marker === 0xd9) break;
    if (at + 4 > bytes.length) return null;
    const length = u16(bytes, at + 2);
    if (length < 2 || at + 2 + length > bytes.length) return null;
    const body = at + 4;
    const end = at + 2 + length;
    if (marker === 0xda) break;
    if (COMMON_FRAMES.has(marker) || OTHER_FRAMES.has(marker)) {
      if (length < 8) return null;
      frame = {
        precision: bytes[body] ?? 0,
        height: u16(bytes, body + 1),
        width: u16(bytes, body + 3),
        components: bytes[body + 5] ?? 0,
        common: COMMON_FRAMES.has(marker),
      };
    } else if (
      marker === 0xe1 &&
      end - body >= 6 &&
      bytes[body] === 0x45 &&
      bytes[body + 1] === 0x78 &&
      bytes[body + 2] === 0x69 &&
      bytes[body + 3] === 0x66 &&
      bytes[body + 4] === 0 &&
      bytes[body + 5] === 0
    ) {
      orientation = exifOrientation(bytes, body + 6, end);
    }
    at = end;
  }
  return frame ? { ...frame, orientation } : null;
}
