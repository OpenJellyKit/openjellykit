/* eslint-disable toolbox/no-hardcoded-strings -- test fixtures: file signatures and field values, never shown to anyone. */
/**
 * Builders for test files: small, structurally valid JPEG, PNG and WebP files carrying chosen
 * metadata. Imported only by tests.
 */
import { crc32 } from './tiff';

export type TiffEntry =
  | { tag: number; type: 'ascii'; value: string }
  | { tag: number; type: 'short' | 'long'; value: number[] }
  | { tag: number; type: 'rational'; value: [number, number][] };

const TYPE_CODE = { ascii: 2, short: 3, long: 4, rational: 5 } as const;

function encodeValue(entry: TiffEntry, little: boolean): Uint8Array {
  if (entry.type === 'ascii') {
    const text = new TextEncoder().encode(entry.value);
    const out = new Uint8Array(text.length + 1);
    out.set(text);
    return out;
  }
  const width = entry.type === 'short' ? 2 : entry.type === 'long' ? 4 : 8;
  const out = new Uint8Array(entry.value.length * width);
  const view = new DataView(out.buffer);
  entry.value.forEach((v, i) => {
    if (entry.type === 'short') view.setUint16(i * 2, v as number, little);
    else if (entry.type === 'long') view.setUint32(i * 4, v as number, little);
    else {
      const [num, den] = v as [number, number];
      view.setUint32(i * 8, num, little);
      view.setUint32(i * 8 + 4, den, little);
    }
  });
  return out;
}

const count = (e: TiffEntry) =>
  e.type === 'ascii' ? new TextEncoder().encode(e.value).length + 1 : e.value.length;

function ifdSize(entries: TiffEntry[], little: boolean) {
  const data = entries.reduce((n, e) => {
    const length = encodeValue(e, little).length;
    return n + (length > 4 ? length + (length % 2) : 0);
  }, 0);
  return 2 + entries.length * 12 + 4 + data;
}

function writeIfd(out: Uint8Array, at: number, entries: TiffEntry[], little: boolean, next = 0) {
  const view = new DataView(out.buffer, out.byteOffset);
  const sorted = [...entries].sort((a, b) => a.tag - b.tag);
  view.setUint16(at, sorted.length, little);
  let data = at + 2 + sorted.length * 12 + 4;
  sorted.forEach((entry, i) => {
    const p = at + 2 + i * 12;
    const bytes = encodeValue(entry, little);
    view.setUint16(p, entry.tag, little);
    view.setUint16(p + 2, TYPE_CODE[entry.type], little);
    view.setUint32(p + 4, count(entry), little);
    if (bytes.length <= 4) out.set(bytes, p + 8);
    else {
      view.setUint32(p + 8, data, little);
      out.set(bytes, data);
      data += bytes.length + (bytes.length % 2);
    }
  });
  view.setUint32(at + 2 + sorted.length * 12, next, little);
}

/** A TIFF structure with IFD0 and optional EXIF, GPS and IFD1 directories. */
export function buildTiff(options: {
  ifd0?: TiffEntry[];
  exif?: TiffEntry[];
  gps?: TiffEntry[];
  ifd1?: TiffEntry[];
  little?: boolean;
}): Uint8Array<ArrayBuffer> {
  const little = options.little ?? false;
  const exif = options.exif ?? [];
  const gps = options.gps ?? [];
  const ifd1 = options.ifd1 ?? [];
  const ifd0 = [...(options.ifd0 ?? [])];
  if (exif.length) ifd0.push({ tag: 0x8769, type: 'long', value: [0] });
  if (gps.length) ifd0.push({ tag: 0x8825, type: 'long', value: [0] });
  const at0 = 8;
  const atExif = at0 + ifdSize(ifd0, little);
  const atGps = atExif + (exif.length ? ifdSize(exif, little) : 0);
  const at1 = atGps + (gps.length ? ifdSize(gps, little) : 0);
  const total = at1 + (ifd1.length ? ifdSize(ifd1, little) : 0);
  for (const entry of ifd0) {
    if (entry.tag === 0x8769) entry.value = [atExif];
    if (entry.tag === 0x8825) entry.value = [atGps];
  }
  const out = new Uint8Array(total);
  out.set(little ? [0x49, 0x49, 42, 0] : [0x4d, 0x4d, 0, 42]);
  new DataView(out.buffer).setUint32(4, at0, little);
  writeIfd(out, at0, ifd0, little, ifd1.length ? at1 : 0);
  if (exif.length) writeIfd(out, atExif, exif, little);
  if (gps.length) writeIfd(out, atGps, gps, little);
  if (ifd1.length) writeIfd(out, at1, ifd1, little);
  return out;
}

const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));

export function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export function segment(marker: number, data: Uint8Array): Uint8Array {
  return concat(
    Uint8Array.of(0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 0xff),
    data,
  );
}

/** The compressed part of the test JPEG, with stuffed bytes and a restart marker in it. */
export const JPEG_SCAN = Uint8Array.of(0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56, 0x78);

export const JPEG_IMAGE_SEGMENTS = concat(
  segment(0xdb, new Uint8Array(65)), // DQT
  segment(0xc0, Uint8Array.of(8, 0, 1, 0, 1, 1, 1, 0x11, 0)), // SOF0, 1x1
  segment(0xc4, new Uint8Array(20)), // DHT
);

export function buildJpeg(options: {
  tiff?: Uint8Array;
  jfif?: boolean;
  extra?: Uint8Array[];
  trailer?: Uint8Array;
}): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [Uint8Array.of(0xff, 0xd8)];
  if (options.jfif)
    parts.push(segment(0xe0, concat(ascii('JFIF\0'), Uint8Array.of(1, 1, 0, 0, 1, 0, 1, 0, 0))));
  if (options.tiff) parts.push(segment(0xe1, concat(ascii('Exif\0\0'), options.tiff)));
  parts.push(...(options.extra ?? []));
  parts.push(JPEG_IMAGE_SEGMENTS);
  parts.push(
    segment(0xda, Uint8Array.of(1, 1, 0, 0, 0x3f, 0)),
    JPEG_SCAN,
    Uint8Array.of(0xff, 0xd9),
  );
  if (options.trailer) parts.push(options.trailer);
  return concat(...parts);
}

export function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const body = concat(ascii(type), data);
  const out = new Uint8Array(4 + body.length + 4);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(body, 4);
  view.setUint32(4 + body.length, crc32(body));
  return out;
}

export const PNG_IHDR = pngChunk('IHDR', Uint8Array.of(0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0));
export const PNG_IDAT = pngChunk(
  'IDAT',
  Uint8Array.of(0x78, 0x9c, 0x63, 0xf8, 0xcf, 0xc0, 0, 0, 3, 1, 1, 0),
);

export function buildPng(
  chunks: Uint8Array[],
  beforeIdat: Uint8Array[] = [],
): Uint8Array<ArrayBuffer> {
  return concat(
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    PNG_IHDR,
    ...beforeIdat,
    PNG_IDAT,
    ...chunks,
    pngChunk('IEND', new Uint8Array(0)),
  );
}

export function webpChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + data.length + (data.length % 2));
  out.set(ascii(type));
  new DataView(out.buffer).setUint32(4, data.length, true);
  out.set(data, 8);
  return out;
}

export function buildWebp(chunks: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const body = concat(ascii('WEBP'), ...chunks);
  const header = concat(ascii('RIFF'), new Uint8Array(4));
  new DataView(header.buffer).setUint32(4, body.length, true);
  return concat(header, body);
}

export function vp8x(flags: number): Uint8Array {
  return webpChunk('VP8X', Uint8Array.of(flags, 0, 0, 0, 0, 0, 0, 0, 0, 0));
}

export const ASCII = ascii;
