import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** JFIF stores the density as an unsigned 16-bit number, so this is the most it can say. */
export const MIN_DPI = 1;
export const MAX_DPI = 65535;

const INCH_IN_METRES = 0.0254;
const CM_PER_INCH = 2.54;

export type DensityUnit = 'none' | 'inch' | 'cm' | 'metre';

/** A pair of densities as a file stores them, with the unit they are counted in. */
export type Density = { x: number; y: number; unit: DensityUnit };

export type DensityInfo = {
  format: 'jpeg' | 'png';
  /** JPEG: the JFIF (APP0) header's density. */
  jfif: Density | null;
  /** JPEG: XResolution / YResolution from the EXIF block's first directory. */
  exif: Density | null;
  /** PNG: the pHYs chunk. */
  png: Density | null;
};

export type SetResult = {
  bytes: Uint8Array;
  /** Which records were written: an existing one changed, or a new one added. */
  changed: ('jfif' | 'jfif-added' | 'exif' | 'phys' | 'phys-added')[];
};

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function formatOf(bytes: Uint8Array): 'jpeg' | 'png' | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return 'jpeg';
  if (bytes.length >= 8 && PNG_SIGNATURE.every((b, i) => bytes[i] === b)) return 'png';
  return null;
}

export function checkDpi(dpi: number): number {
  if (!Number.isFinite(dpi) || dpi < MIN_DPI || dpi > MAX_DPI)
    throw new ToolError(s.outOfRange(MIN_DPI, MAX_DPI));
  return Math.round(dpi);
}

/* ------------------------------------------------------------------ bytes */

const u16be = (b: Uint8Array, i: number) => ((b[i] ?? 0) << 8) | (b[i + 1] ?? 0);
const u32be = (b: Uint8Array, i: number) =>
  (((b[i] ?? 0) << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)) >>> 0;

function put16be(b: Uint8Array, i: number, v: number) {
  b[i] = (v >>> 8) & 0xff;
  b[i + 1] = v & 0xff;
}
function put32be(b: Uint8Array, i: number, v: number) {
  b[i] = (v >>> 24) & 0xff;
  b[i + 1] = (v >>> 16) & 0xff;
  b[i + 2] = (v >>> 8) & 0xff;
  b[i + 3] = v & 0xff;
}

function startsWith(b: Uint8Array, at: number, ascii: string): boolean {
  for (let i = 0; i < ascii.length; i++) if (b[at + i] !== ascii.charCodeAt(i)) return false;
  return true;
}

let crcTable: Uint32Array | null = null;

/** CRC-32 as PNG uses it (ISO 3309, reflected, polynomial 0xEDB88320). */
export function crc32(bytes: Uint8Array, start = 0, end = bytes.length): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = start; i < end; i++)
    crc = (crcTable[(crc ^ (bytes[i] ?? 0)) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/* ------------------------------------------------------------------- JPEG */

type Segment = { marker: number; start: number; data: number; end: number };

/** The header segments of a JPEG, up to the start of the compressed picture. */
function jpegSegments(bytes: Uint8Array): Segment[] {
  const segments: Segment[] = [];
  let pos = 2;
  for (;;) {
    if (pos >= bytes.length || bytes[pos] !== 0xff) throw new ToolError(s.damagedJpeg);
    while (bytes[pos] === 0xff) pos++;
    const marker = bytes[pos] ?? -1;
    const start = pos - 1;
    pos++;
    if (marker === 0xd9 || marker === 0xda) return segments;
    // Markers that stand alone, with no length after them.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (pos + 2 > bytes.length) throw new ToolError(s.damagedJpeg);
    const length = u16be(bytes, pos);
    const end = pos + length;
    if (length < 2 || end > bytes.length) throw new ToolError(s.damagedJpeg);
    segments.push({ marker, start, data: pos + 2, end });
    pos = end;
  }
}

const isJfif = (bytes: Uint8Array, seg: Segment) =>
  seg.marker === 0xe0 && seg.end - seg.data >= 14 && startsWith(bytes, seg.data, 'JFIF\0');

const isExif = (bytes: Uint8Array, seg: Segment) =>
  seg.marker === 0xe1 && seg.end - seg.data >= 14 && startsWith(bytes, seg.data, 'Exif\0\0');

const JFIF_UNITS: Record<number, DensityUnit> = { 0: 'none', 1: 'inch', 2: 'cm' };
const EXIF_UNITS: Record<number, DensityUnit> = { 1: 'none', 2: 'inch', 3: 'cm' };
const PHYS_UNITS: Record<number, DensityUnit> = { 0: 'none', 1: 'metre' };
// JFIF unit 0 is the one that says nothing about physical size.
const NO_UNIT = { unit: JFIF_UNITS[0] as DensityUnit };

function readJfif(bytes: Uint8Array, seg: Segment): Density {
  return {
    unit: JFIF_UNITS[bytes[seg.data + 7] ?? 0] ?? NO_UNIT.unit,
    x: u16be(bytes, seg.data + 8),
    y: u16be(bytes, seg.data + 10),
  };
}

type ExifResolution = {
  /** Absolute offsets of the two rationals (8 bytes each) and of the unit's value, if present. */
  x: number | null;
  y: number | null;
  unit: number | null;
  little: boolean;
};

const TAG_X_RESOLUTION = 0x011a;
const TAG_Y_RESOLUTION = 0x011b;
const TAG_RESOLUTION_UNIT = 0x0128;
const TYPE_SHORT = 3;
const TYPE_RATIONAL = 5;

/** Reads 16- and 32-bit numbers in a TIFF block's byte order. */
function reader(bytes: Uint8Array, little: boolean) {
  return {
    r16: (i: number) => (little ? (bytes[i] ?? 0) | ((bytes[i + 1] ?? 0) << 8) : u16be(bytes, i)),
    r32: (i: number) =>
      little
        ? ((bytes[i] ?? 0) |
            ((bytes[i + 1] ?? 0) << 8) |
            ((bytes[i + 2] ?? 0) << 16) |
            ((bytes[i + 3] ?? 0) << 24)) >>>
          0
        : u32be(bytes, i),
  };
}

/** Where IFD0's resolution tags keep their values, or null for an EXIF block it cannot read. */
function exifResolution(bytes: Uint8Array, seg: Segment): ExifResolution | null {
  const tiff = seg.data + 6;
  const end = seg.end;
  if (tiff + 8 > end) return null;
  const little = startsWith(bytes, tiff, 'II');
  if (!little && !startsWith(bytes, tiff, 'MM')) return null;
  const { r16, r32 } = reader(bytes, little);
  if (r16(tiff + 2) !== 42) return null;
  const ifd = tiff + r32(tiff + 4);
  if (ifd + 2 > end || ifd < tiff + 8) return null;
  const count = r16(ifd);
  if (ifd + 2 + count * 12 > end) return null;
  const found: ExifResolution = { x: null, y: null, unit: null, little };
  for (let k = 0; k < count; k++) {
    const entry = ifd + 2 + k * 12;
    const tag = r16(entry);
    const type = r16(entry + 2);
    const n = r32(entry + 4);
    if (
      (tag === TAG_X_RESOLUTION || tag === TAG_Y_RESOLUTION) &&
      type === TYPE_RATIONAL &&
      n >= 1
    ) {
      const at = tiff + r32(entry + 8);
      if (at < tiff + 8 || at + 8 > end) continue;
      if (tag === TAG_X_RESOLUTION) found.x = at;
      else found.y = at;
    } else if (tag === TAG_RESOLUTION_UNIT && type === TYPE_SHORT && n >= 1) {
      found.unit = entry + 8;
    }
  }
  return found;
}

function readExif(bytes: Uint8Array, seg: Segment): Density | null {
  const res = exifResolution(bytes, seg);
  if (!res || res.x === null || res.y === null) return null;
  const { little } = res;
  const { r16, r32 } = reader(bytes, little);
  const rational = (at: number) => {
    const den = r32(at + 4);
    return den === 0 ? 0 : r32(at) / den;
  };
  // TIFF's default unit, when the tag is absent, is the inch.
  const unit = res.unit === null ? 'inch' : (EXIF_UNITS[r16(res.unit)] ?? NO_UNIT.unit);
  return { x: rational(res.x), y: rational(res.y), unit };
}

function writeExif(bytes: Uint8Array, seg: Segment, dpi: number): boolean {
  const res = exifResolution(bytes, seg);
  if (!res || res.x === null || res.y === null) return false;
  const w32 = (i: number, v: number) => {
    if (res.little) {
      bytes[i] = v & 0xff;
      bytes[i + 1] = (v >>> 8) & 0xff;
      bytes[i + 2] = (v >>> 16) & 0xff;
      bytes[i + 3] = (v >>> 24) & 0xff;
    } else put32be(bytes, i, v);
  };
  for (const at of [res.x, res.y]) {
    w32(at, dpi);
    w32(at + 4, 1);
  }
  if (res.unit !== null) {
    // A SHORT is left-justified in the 4-byte value field.
    if (res.little) {
      bytes[res.unit] = 2;
      bytes[res.unit + 1] = 0;
    } else put16be(bytes, res.unit, 2);
  }
  return true;
}

function jfifSegment(dpi: number): Uint8Array {
  const out = new Uint8Array(18);
  out.set([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x02, 0x01]);
  put16be(out, 12, dpi);
  put16be(out, 14, dpi);
  // No thumbnail: width and height 0.
  return out;
}

/* -------------------------------------------------------------------- PNG */

type Chunk = { type: string; start: number; data: number; length: number; end: number };

/** `headersOnly` stops at the first image data, which may run past the bytes read so far. */
function pngChunks(bytes: Uint8Array, headersOnly = false): Chunk[] {
  const chunks: Chunk[] = [];
  let pos = 8;
  while (pos < bytes.length) {
    if (pos + 12 > bytes.length) throw new ToolError(s.damagedPng);
    const length = u32be(bytes, pos);
    const end = pos + 12 + length;
    const type = String.fromCharCode(...bytes.subarray(pos + 4, pos + 8));
    if (headersOnly && type === 'IDAT') break;
    if (end > bytes.length) throw new ToolError(s.damagedPng);
    chunks.push({ type, start: pos, data: pos + 8, length, end });
    pos = end;
    if (type === 'IEND') break;
  }
  return chunks;
}

function readPhys(bytes: Uint8Array, chunk: Chunk): Density {
  return {
    x: u32be(bytes, chunk.data),
    y: u32be(bytes, chunk.data + 4),
    unit: PHYS_UNITS[bytes[chunk.data + 8] ?? 0] ?? NO_UNIT.unit,
  };
}

/** Pixels per metre for a DPI, as PNG records it. */
export const dpiToPpm = (dpi: number) => Math.round(dpi / INCH_IN_METRES);

function physChunk(dpi: number): Uint8Array {
  const out = new Uint8Array(21);
  put32be(out, 0, 9);
  out.set([0x70, 0x48, 0x59, 0x73], 4);
  put32be(out, 8, dpiToPpm(dpi));
  put32be(out, 12, dpiToPpm(dpi));
  out[16] = 1;
  put32be(out, 17, crc32(out, 4, 17));
  return out;
}

/* ------------------------------------------------------------------ public */

/** What a JPEG or PNG says about its density, without changing anything. */
export function readDensity(bytes: Uint8Array): DensityInfo {
  const format = formatOf(bytes);
  if (format === 'jpeg') {
    const segments = jpegSegments(bytes);
    const jfif = segments.find((seg) => isJfif(bytes, seg));
    const exif = segments.find((seg) => isExif(bytes, seg));
    return {
      format,
      jfif: jfif ? readJfif(bytes, jfif) : null,
      exif: exif ? readExif(bytes, exif) : null,
      png: null,
    };
  }
  if (format === 'png') {
    // pHYs must come before the image data, so the header chunks are all that is read.
    const phys = pngChunks(bytes, true).find((c) => c.type === 'pHYs' && c.length >= 9);
    return { format, jfif: null, exif: null, png: phys ? readPhys(bytes, phys) : null };
  }
  throw new ToolError(s.notSupported);
}

/** A density in dots per inch, or null when its unit says nothing about physical size. */
export function toDpi(density: Density | null): { x: number; y: number } | null {
  if (!density || density.x <= 0 || density.y <= 0) return null;
  const factor =
    density.unit === 'inch'
      ? 1
      : density.unit === 'cm'
        ? CM_PER_INCH
        : density.unit === 'metre'
          ? INCH_IN_METRES
          : 0;
  if (!factor) return null;
  const round = (v: number) => Math.round(v * factor * 100) / 100;
  return { x: round(density.x), y: round(density.y) };
}

/** The DPI a typical reader would report: EXIF first, then JFIF, then PNG's pHYs. */
export function effectiveDpi(info: DensityInfo): { x: number; y: number } | null {
  return toDpi(info.exif) ?? toDpi(info.jfif) ?? toDpi(info.png);
}

/**
 * Records a new DPI in a JPEG or PNG without touching the picture. JPEG: the JFIF header (added
 * when there is none and EXIF has no resolution to carry it) and EXIF's XResolution, YResolution
 * and ResolutionUnit where they exist. PNG: the pHYs chunk, replaced or added before the image data.
 */
export function setDpi(input: Uint8Array, dpiValue: number): SetResult {
  const dpi = checkDpi(dpiValue);
  const format = formatOf(input);
  if (format === 'jpeg') {
    const segments = jpegSegments(input);
    const bytes = input.slice();
    const changed: SetResult['changed'] = [];
    for (const seg of segments) {
      if (isExif(bytes, seg) && writeExif(bytes, seg, dpi)) changed.push('exif');
    }
    const jfif = segments.find((seg) => isJfif(bytes, seg));
    if (jfif) {
      bytes[jfif.data + 7] = 1;
      put16be(bytes, jfif.data + 8, dpi);
      put16be(bytes, jfif.data + 10, dpi);
      changed.push('jfif');
      return { bytes, changed };
    }
    if (changed.includes('exif')) return { bytes, changed };
    const segment = jfifSegment(dpi);
    const out = new Uint8Array(bytes.length + segment.length);
    out.set(bytes.subarray(0, 2));
    out.set(segment, 2);
    out.set(bytes.subarray(2), 2 + segment.length);
    return { bytes: out, changed: ['jfif-added'] };
  }
  if (format === 'png') {
    const chunks = pngChunks(input);
    const idat = chunks.find((c) => c.type === 'IDAT');
    if (!idat) throw new ToolError(s.noImageData);
    // Readers ignore a pHYs after the image data, so only one before it is rewritten in place.
    const phys = chunks.find((c) => c.type === 'pHYs' && c.length === 9 && c.start < idat.start);
    if (phys) {
      const bytes = input.slice();
      put32be(bytes, phys.data, dpiToPpm(dpi));
      put32be(bytes, phys.data + 4, dpiToPpm(dpi));
      bytes[phys.data + 8] = 1;
      put32be(bytes, phys.data + 9, crc32(bytes, phys.start + 4, phys.data + 9));
      return { bytes, changed: ['phys'] };
    }
    // A malformed or misplaced pHYs is dropped, and a new one goes in before the image data.
    const drop = chunks.filter((c) => c.type === 'pHYs');
    const chunk = physChunk(dpi);
    const parts: Uint8Array[] = [];
    let pos = 0;
    for (const bad of drop.filter((c) => c.start < idat.start)) {
      parts.push(input.subarray(pos, bad.start));
      pos = bad.end;
    }
    parts.push(input.subarray(pos, idat.start), chunk);
    pos = idat.start;
    for (const bad of drop.filter((c) => c.start > idat.start)) {
      parts.push(input.subarray(pos, bad.start));
      pos = bad.end;
    }
    parts.push(input.subarray(pos));
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const part of parts) {
      out.set(part, at);
      at += part.length;
    }
    return { bytes: out, changed: ['phys-added'] };
  }
  throw new ToolError(s.notSupported);
}

/** "300", "299.99", for a description of the file. */
export function formatDpi(value: number): string {
  return String(Math.round(value * 100) / 100);
}
