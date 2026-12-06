/* eslint-disable toolbox/no-hardcoded-strings -- every string here is a marker, chunk or block name from the file formats, not text anyone reads. */
import { ToolError } from '@/lib/errors';
import { s } from './strings';
import { crc32, orientationOnlyTiff, readOrientation, tiffPayload, withExifHeader } from './tiff';

export type ImageContainer = 'jpeg' | 'png' | 'webp' | 'heic' | 'tiff';

/**
 * What a piece of a file holds. `image` and `structure` are the picture itself; `color` is the
 * colour profile; the rest is metadata.
 */
export type BlockKind =
  | 'image'
  | 'structure'
  | 'color'
  | 'exif'
  | 'xmp'
  | 'iptc'
  | 'comment'
  | 'text'
  | 'time'
  | 'thumbnail'
  | 'trailer'
  | 'other';

export type Block = { kind: BlockKind; start: number; end: number; label: string };

const ascii = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, start + length));

export function detectContainer(bytes: Uint8Array): ImageContainer | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (ascii(bytes, 0, 8) === '\x89PNG\r\n\x1a\n') return 'png';
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return 'webp';
  if (ascii(bytes, 0, 4) === 'II*\0' || ascii(bytes, 0, 4) === 'MM\0*') return 'tiff';
  if (ascii(bytes, 4, 4) === 'ftyp') {
    const brand = ascii(bytes, 8, 4);
    if (/^(heic|heix|hevc|hevx|heim|heis|mif1|msf1|avif)$/.test(brand)) return 'heic';
  }
  return null;
}

const damaged = () => new ToolError(s.damaged);

function startsWith(bytes: Uint8Array, at: number, text: string): boolean {
  return ascii(bytes, at, text.length) === text;
}

function classifyJpeg(bytes: Uint8Array, marker: number, data: number): [BlockKind, string] {
  if (marker === 0xe0) {
    return startsWith(bytes, data, 'JFIF\0') ? ['structure', 'JFIF'] : ['thumbnail', 'JFXX'];
  }
  if (marker === 0xe1) {
    if (startsWith(bytes, data, 'Exif\0')) return ['exif', 'EXIF'];
    if (startsWith(bytes, data, 'http://ns.adobe.com/')) return ['xmp', 'XMP'];
    return ['other', 'APP1'];
  }
  if (marker === 0xe2 && startsWith(bytes, data, 'ICC_PROFILE\0')) return ['color', 'ICC'];
  if (marker === 0xed) return ['iptc', 'IPTC'];
  // APP14 "Adobe" says how the colour channels are encoded; decoders need it.
  if (marker === 0xee) return ['structure', 'Adobe'];
  if (marker === 0xfe) return ['comment', 'COM'];
  if (marker >= 0xe0 && marker <= 0xef) return ['other', `APP${marker - 0xe0}`];
  return ['structure', `FF${marker.toString(16).toUpperCase()}`];
}

/** Every segment of a JPEG up to its end-of-image marker, and whatever follows it. */
export function jpegBlocks(bytes: Uint8Array): Block[] {
  const blocks: Block[] = [{ kind: 'structure', start: 0, end: 2, label: 'SOI' }];
  let at = 2;
  let inScan = false;
  let scanStart = 0;
  while (at < bytes.length) {
    if (bytes[at] !== 0xff) {
      if (!inScan) throw damaged();
      at++;
      continue;
    }
    const marker = bytes[at + 1];
    if (marker === undefined) throw damaged();
    // Stuffed zero bytes, restart markers and fill bytes belong to the compressed data.
    if (inScan && (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7))) {
      at += 2;
      continue;
    }
    if (marker === 0xff) {
      at++;
      continue;
    }
    if (inScan) {
      blocks.push({ kind: 'image', start: scanStart, end: at, label: 'scan' });
      inScan = false;
    }
    if (marker === 0xd9) {
      blocks.push({ kind: 'structure', start: at, end: at + 2, label: 'EOI' });
      at += 2;
      if (at < bytes.length) {
        blocks.push({ kind: 'trailer', start: at, end: bytes.length, label: 'trailer' });
      }
      return blocks;
    }
    if (at + 4 > bytes.length) throw damaged();
    const length = ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0);
    const end = at + 2 + length;
    if (length < 2 || end > bytes.length) throw damaged();
    const [kind, label] = classifyJpeg(bytes, marker, at + 4);
    blocks.push({ kind, start: at, end, label });
    at = end;
    if (marker === 0xda) {
      inScan = true;
      scanStart = at;
    }
  }
  // A file cut off before its end marker: keep what there is of the picture.
  if (inScan) blocks.push({ kind: 'image', start: scanStart, end: bytes.length, label: 'scan' });
  return blocks;
}

const PNG_KEEP = new Set([
  'IHDR',
  'PLTE',
  'IDAT',
  'IEND',
  'tRNS',
  'gAMA',
  'sBIT',
  'bKGD',
  'pHYs',
  'acTL',
  'fcTL',
  'fdAT',
]);
const PNG_COLOR = new Set(['iCCP', 'sRGB', 'cHRM', 'cICP', 'mDCV', 'cLLI']);

export function pngBlocks(bytes: Uint8Array): Block[] {
  const blocks: Block[] = [{ kind: 'structure', start: 0, end: 8, label: 'signature' }];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 8;
  while (at < bytes.length) {
    if (at + 12 > bytes.length) throw damaged();
    const length = view.getUint32(at);
    const type = ascii(bytes, at + 4, 4);
    const end = at + 12 + length;
    if (end > bytes.length) throw damaged();
    let kind: BlockKind;
    if (type === 'IDAT' || type === 'fdAT') kind = 'image';
    else if (PNG_KEEP.has(type)) kind = 'structure';
    else if (PNG_COLOR.has(type)) kind = 'color';
    else if (type === 'eXIf') kind = 'exif';
    else if (type === 'iTXt' && startsWith(bytes, at + 8, 'XML:com.adobe.xmp\0')) kind = 'xmp';
    else if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') kind = 'text';
    else if (type === 'tIME') kind = 'time';
    else kind = 'other';
    blocks.push({ kind, start: at, end, label: type });
    at = end;
    if (type === 'IEND') {
      if (at < bytes.length) {
        blocks.push({ kind: 'trailer', start: at, end: bytes.length, label: 'trailer' });
      }
      break;
    }
  }
  return blocks;
}

export function webpBlocks(bytes: Uint8Array): Block[] {
  const blocks: Block[] = [{ kind: 'structure', start: 0, end: 12, label: 'RIFF' }];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riffEnd = Math.min(bytes.length, 8 + view.getUint32(4, true));
  let at = 12;
  while (at < riffEnd) {
    if (at + 8 > riffEnd) throw damaged();
    const type = ascii(bytes, at, 4);
    const size = view.getUint32(at + 4, true);
    const end = at + 8 + size + (size % 2);
    if (at + 8 + size > riffEnd) throw damaged();
    let kind: BlockKind;
    if (type === 'VP8 ' || type === 'VP8L' || type === 'ALPH' || type === 'ANMF') kind = 'image';
    else if (type === 'VP8X' || type === 'ANIM') kind = 'structure';
    else if (type === 'ICCP') kind = 'color';
    else if (type === 'EXIF') kind = 'exif';
    else if (type === 'XMP ') kind = 'xmp';
    else kind = 'other';
    blocks.push({ kind, start: at, end: Math.min(end, riffEnd), label: type });
    at = end;
  }
  if (riffEnd < bytes.length) {
    blocks.push({ kind: 'trailer', start: riffEnd, end: bytes.length, label: 'trailer' });
  }
  return blocks;
}

export function blocksOf(bytes: Uint8Array, container: ImageContainer): Block[] | null {
  if (container === 'jpeg') return jpegBlocks(bytes);
  if (container === 'png') return pngBlocks(bytes);
  if (container === 'webp') return webpBlocks(bytes);
  return null;
}

/** The TIFF data of the file's EXIF block, if it has one this engine can locate. */
export function exifTiff(bytes: Uint8Array, blocks: Block[], container: ImageContainer) {
  const block = blocks.find((b) => b.kind === 'exif');
  if (!block) return null;
  const offset = container === 'jpeg' ? 4 : 8;
  return tiffPayload(
    bytes.subarray(block.start + offset, block.end - (container === 'png' ? 4 : 0)),
  );
}

export type StripOptions = { keepOrientation: boolean; keepColorProfile: boolean };
export type StripResult = {
  bytes: Uint8Array<ArrayBuffer>;
  removed: BlockKind[];
  orientation: number | null;
};

const METADATA: ReadonlySet<BlockKind> = new Set([
  'exif',
  'xmp',
  'iptc',
  'comment',
  'text',
  'time',
  'thumbnail',
  'trailer',
  'other',
]);

function concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function jpegSegment(marker: number, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(4 + data.length);
  out.set([0xff, marker, ((data.length + 2) >> 8) & 0xff, (data.length + 2) & 0xff]);
  out.set(data, 4);
  return out;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function webpChunk(type: string, data: Uint8Array): Uint8Array {
  const padded = data.length + (data.length % 2);
  const out = new Uint8Array(8 + padded);
  const view = new DataView(out.buffer);
  for (let i = 0; i < 4; i++) out[i] = type.charCodeAt(i);
  view.setUint32(4, data.length, true);
  out.set(data, 8);
  return out;
}

/**
 * Removes metadata by dropping whole blocks of the file. The compressed picture is copied byte for
 * byte, so nothing is re-encoded and quality cannot change.
 */
export function stripBlocks(
  bytes: Uint8Array,
  container: ImageContainer,
  options: StripOptions,
): StripResult {
  const blocks = blocksOf(bytes, container);
  if (!blocks) throw new ToolError(s.cannotStrip);
  const tiff = exifTiff(bytes, blocks, container);
  const orientation = tiff ? readOrientation(tiff) : null;
  const restore = options.keepOrientation && orientation !== null && orientation !== 1;
  const drop = (b: Block) =>
    METADATA.has(b.kind) || (b.kind === 'color' && !options.keepColorProfile);
  const removed = [...new Set(blocks.filter(drop).map((b) => b.kind))];
  const kept = blocks.filter((b) => !drop(b));
  const parts: Uint8Array[] = [];

  if (container === 'jpeg') {
    for (const block of kept) {
      parts.push(bytes.subarray(block.start, block.end));
      // EXIF belongs straight after SOI, or after the JFIF header when there is one.
      const isLead = block.label === 'JFIF' || (block.label === 'SOI' && kept[1]?.label !== 'JFIF');
      if (restore && isLead && orientation) {
        parts.push(jpegSegment(0xe1, withExifHeader(orientationOnlyTiff(orientation))));
      }
    }
    return { bytes: concat(parts), removed, orientation };
  }

  if (container === 'png') {
    let inserted = false;
    for (const block of kept) {
      // eXIf must come before the image data.
      if (restore && orientation && !inserted && block.label === 'IDAT') {
        parts.push(pngChunk('eXIf', orientationOnlyTiff(orientation)));
        inserted = true;
      }
      parts.push(bytes.subarray(block.start, block.end));
    }
    return { bytes: concat(parts), removed, orientation };
  }

  // WebP: rebuild the RIFF container and keep the VP8X feature flags honest.
  const body: Uint8Array[] = [];
  let hasIcc = false;
  for (const block of kept.slice(1)) {
    if (block.kind === 'trailer') continue;
    const chunk = bytes.slice(block.start, block.end);
    if (block.label === 'ICCP') hasIcc = true;
    body.push(chunk);
  }
  if (restore && orientation && kept.some((b) => b.label === 'VP8X')) {
    body.push(webpChunk('EXIF', orientationOnlyTiff(orientation)));
  }
  const vp8x = body.find((c) => ascii(c, 0, 4) === 'VP8X');
  if (vp8x && vp8x.length > 8) {
    let flags = (vp8x[8] ?? 0) & ~(0x20 | 0x08 | 0x04);
    if (hasIcc) flags |= 0x20;
    if (restore) flags |= 0x08;
    vp8x[8] = flags;
  }
  const size = body.reduce((n, c) => n + c.length, 0) + 4;
  const header = new Uint8Array(12);
  header.set(bytes.subarray(0, 12));
  new DataView(header.buffer).setUint32(4, size, true);
  return { bytes: concat([header, ...body]), removed, orientation };
}
