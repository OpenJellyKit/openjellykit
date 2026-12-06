/**
 * Works out what a file is from its contents, not from what it is called.
 *
 * Order of evidence: the bytes at the start (and for a few formats the end),
 * then a look inside ZIP containers, then whether it reads as text and what
 * that text is, then the extension, and last the type the browser reported.
 * A name that disagrees with the contents is reported, never trusted.
 *
 * It reads at most the first and last 64 KiB of a file, plus a ZIP's table of
 * contents (capped at 1 MiB), so a 4 GB video costs the same as a 4 KB note.
 * Framework-free and DOM-free: it runs in Node tests as it does in a browser.
 */
import { FILE_KINDS, kindById, kindsForExtension, type FileKind } from './file-kinds';
import { extensionOf } from './files';
import { code } from './strings';

/** The part of `File` the detector needs. A `File` or `Blob` with a name fits. */
export type ByteSource = {
  name: string;
  size: number;
  type?: string;
  slice(start?: number, end?: number): { arrayBuffer(): Promise<ArrayBuffer> };
};

export const SNIFF_BYTES = 64 * 1024;
export const MAX_DIRECTORY_BYTES = 1024 * 1024;
/** Text and JSON up to this size may be read whole by the facts readers. */
export const MAX_WHOLE_TEXT_BYTES = 5 * 1024 * 1024;

export const UNKNOWN_KIND = 'application/octet-stream';

export type TextEncoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1252';

export type TextSample = {
  /** The decoded start of the file (all of it when `complete`). */
  text: string;
  encoding: TextEncoding;
  bom: boolean;
  /** Whether `text` is the whole file. */
  complete: boolean;
};

export type ZipDirectory = {
  entries: number;
  uncompressedBytes: number;
  /** At least one entry is password-protected. */
  encrypted: boolean;
  /** Entry names, as far as the table of contents was read. */
  names: string[];
  /** The table was larger than the cap, so sizes and names are a lower bound. */
  partial: boolean;
};

export type Confidence = 'content' | 'container' | 'text' | 'extension' | 'none';

export type Detection = {
  /** A kind id from the kind table. `application/octet-stream` when unknown. */
  kind: string;
  /** What decided it. `none` for an empty or unrecognised file. */
  confidence: Confidence;
  /** The kind the name claims, when the contents are something else. */
  extensionKind?: string;
  /** The name claims one kind and the contents are another. */
  mismatch: boolean;
  empty: boolean;
  /** The bytes that were read, kept so the facts readers do not read again. */
  head: Uint8Array;
  tail: Uint8Array;
  text?: TextSample;
  zip?: ZipDirectory;
};

/* ----------------------------------------------------------------------- */
/* Bytes                                                                    */
/* ----------------------------------------------------------------------- */

const EMPTY = new Uint8Array(0);

export async function readSlice(file: ByteSource, start: number, end: number): Promise<Uint8Array> {
  const from = Math.max(0, start);
  const to = Math.min(file.size, end);
  if (to <= from) return EMPTY;
  return new Uint8Array(await file.slice(from, to).arrayBuffer());
}

function has(bytes: Uint8Array, offset: number, signature: readonly number[]): boolean {
  if (offset < 0 || offset + signature.length > bytes.length) return false;
  for (let index = 0; index < signature.length; index += 1) {
    if (bytes[offset + index] !== signature[index]) return false;
  }
  return true;
}

export function ascii(bytes: Uint8Array, start: number, end: number): string {
  let out = '';
  const stop = Math.min(end, bytes.length);
  for (let index = Math.max(0, start); index < stop; index += 1) {
    out += String.fromCharCode(bytes[index] ?? 0);
  }
  return out;
}

function hasAscii(bytes: Uint8Array, offset: number, text: string): boolean {
  return (
    ascii(bytes, offset, offset + text.length) === text && bytes.length >= offset + text.length
  );
}

export function indexOfAscii(bytes: Uint8Array, text: string, from = 0, to = bytes.length): number {
  const first = text.charCodeAt(0);
  const last = Math.min(to, bytes.length) - text.length;
  outer: for (let index = Math.max(0, from); index <= last; index += 1) {
    if (bytes[index] !== first) continue;
    for (let offset = 1; offset < text.length; offset += 1) {
      if (bytes[index + offset] !== text.charCodeAt(offset)) continue outer;
    }
    return index;
  }
  return -1;
}

export function u16le(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8);
}

export function u16be(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
}

export function u32le(bytes: Uint8Array, offset: number): number {
  return (u16le(bytes, offset) | (u16le(bytes, offset + 2) << 16)) >>> 0;
}

export function u32be(bytes: Uint8Array, offset: number): number {
  return ((u16be(bytes, offset) << 16) | u16be(bytes, offset + 2)) >>> 0;
}

function u64le(bytes: Uint8Array, offset: number): number {
  return u32le(bytes, offset) + u32le(bytes, offset + 4) * 2 ** 32;
}

/* ----------------------------------------------------------------------- */
/* Signatures                                                               */
/* ----------------------------------------------------------------------- */

const ZIP = 'application/zip';
const OLE_KINDS = ['application/msword', 'application/vnd.ms-excel', 'application/vnd.ms-outlook'];

/**
 * Kinds that can stand in for one another: the contents cannot always tell
 * them apart, so a name from the same group is believed and is not a mismatch.
 */
const SAME_CONTAINER: readonly (readonly string[])[] = [
  ['video/mp4', 'video/quicktime', 'audio/mp4', 'video/3gpp'],
  ['video/webm', 'video/x-matroska', 'audio/webm'],
  ['audio/ogg', 'audio/opus', 'video/ogg'],
  OLE_KINDS,
  ['application/x-pem-file', 'application/pkix-cert', 'application/pgp-keys'],
];

/** Kinds that are ZIP files inside: naming one of them `.zip` is not a lie. */
const ZIP_BASED = new Set([
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.oasis.opendocument.spreadsheet',
  'application/epub+zip',
  'application/java-archive',
  'application/vnd.android.package-archive',
]);

/**
 * Kinds the signature table can recognise. A file named as one of these whose
 * bytes match nothing is not that kind; a kind outside this list can only be
 * taken on the word of its extension.
 */
const HAS_SIGNATURE = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/avif',
  'image/heic',
  'image/tiff',
  'image/bmp',
  'image/x-icon',
  'image/jxl',
  'image/vnd.adobe.photoshop',
  'audio/mpeg',
  'audio/wav',
  'audio/mp4',
  'audio/aac',
  'audio/ogg',
  'audio/opus',
  'audio/flac',
  'audio/webm',
  'audio/aiff',
  'audio/midi',
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-matroska',
  'video/x-msvideo',
  'video/mpeg',
  'video/ogg',
  'video/3gpp',
  'application/x-sqlite3',
  'application/vnd.apache.parquet',
  ZIP,
  ...ZIP_BASED,
  'application/gzip',
  'application/x-tar',
  'application/x-7z-compressed',
  'application/vnd.rar',
  'application/x-bzip2',
  'application/x-xz',
  'application/zstd',
  'font/ttf',
  'font/otf',
  'font/woff',
  'font/woff2',
  ...OLE_KINDS,
  'application/rtf',
  'model/gltf-binary',
  'application/x-encrypted-file',
  'application/x-bittorrent',
  'application/vnd.microsoft.portable-executable',
  'application/x-elf',
]);

type Sniffed = {
  kind: string;
  /** The container is certain but which member of its group is not: the name may decide. */
  generic?: boolean;
};

const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs']);

function sniffIsoMedia(head: Uint8Array): Sniffed {
  const size = Math.min(u32be(head, 0) || head.length, head.length, 512);
  const major = ascii(head, 8, 12);
  const brands = [major];
  for (let offset = 16; offset + 4 <= size; offset += 4)
    brands.push(ascii(head, offset, offset + 4));
  const any = (test: (brand: string) => boolean) => brands.some(test);

  if (major === 'avif' || major === 'avis') return { kind: 'image/avif' };
  if (HEIC_BRANDS.has(major)) return { kind: 'image/heic' };
  if (major === 'mif1' || major === 'msf1') {
    return {
      kind: any((brand) => brand === 'avif' || brand === 'avis') ? 'image/avif' : 'image/heic',
    };
  }
  if (major === 'qt  ') return { kind: 'video/quicktime' };
  if (major === 'M4A ' || major === 'M4B ' || major === 'M4P ') return { kind: 'audio/mp4' };
  if (major.startsWith('3g')) return { kind: 'video/3gpp' };
  if (any((brand) => brand === 'avif')) return { kind: 'image/avif' };
  if (any((brand) => HEIC_BRANDS.has(brand))) return { kind: 'image/heic' };
  return { kind: 'video/mp4', generic: true };
}

function sniffOgg(head: Uint8Array): Sniffed {
  const start = ascii(head, 0, 96);
  if (start.includes('OpusHead')) return { kind: 'audio/opus' };
  if (start.includes('theora')) return { kind: 'video/ogg' };
  if (start.includes('vorbis') || start.includes('FLAC') || start.includes('Speex')) {
    return { kind: 'audio/ogg' };
  }
  return { kind: 'audio/ogg', generic: true };
}

function sniffEbml(head: Uint8Array): Sniffed {
  const start = ascii(head, 0, 96);
  if (start.includes('webm')) return { kind: 'video/webm', generic: true };
  if (start.includes('matroska')) return { kind: 'video/x-matroska' };
  return { kind: 'video/x-matroska', generic: true };
}

function isMp3Frame(head: Uint8Array): boolean {
  const second = head[1] ?? 0;
  const third = head[2] ?? 0;
  return (
    head[0] === 0xff &&
    (second & 0xe0) === 0xe0 &&
    ((second >> 1) & 3) !== 0 &&
    ((second >> 3) & 3) !== 1 &&
    third >> 4 !== 0x0f &&
    ((third >> 2) & 3) !== 3
  );
}

/**
 * The little-endian UTF-16 byte order mark (FF FE) is also a valid start of an
 * MPEG audio frame. Text gives itself away: every other byte is zero.
 */
function looksLikeUtf16(head: Uint8Array): boolean {
  if (!has(head, 0, [0xff, 0xfe])) return false;
  const length = Math.min(head.length, 258);
  let zeros = 0;
  for (let index = 3; index < length; index += 2) if (head[index] === 0) zeros += 1;
  return length < 4 || zeros / ((length - 2) / 2) > 0.6;
}

function isIcon(head: Uint8Array, size: number): boolean {
  if (!has(head, 0, [0, 0, 1, 0])) return false;
  const count = u16le(head, 4);
  return count > 0 && count <= 255 && head[9] === 0 && size >= 6 + 16 * count;
}

function isBitmap(head: Uint8Array): boolean {
  return hasAscii(head, 0, 'BM') && [12, 40, 52, 56, 108, 124].includes(u32le(head, 14));
}

function isTorrent(head: Uint8Array): boolean {
  if (head[0] !== 0x64) return false;
  const start = ascii(head, 0, 1024);
  return /^d\d+:/.test(start) && (start.includes('8:announce') || start.includes('4:info'));
}

function isWindowsProgram(head: Uint8Array): boolean {
  if (!hasAscii(head, 0, 'MZ')) return false;
  return has(head, u32le(head, 0x3c), [0x50, 0x45, 0, 0]);
}

/** What the first (and for Parquet the last) bytes say, or null. */
function sniffSignature(head: Uint8Array, tail: Uint8Array, size: number): Sniffed | null {
  const is = (offset: number, text: string) => hasAscii(head, offset, text);
  const kind = (id: string): Sniffed => ({ kind: id });

  // A PDF may be preceded by junk; readers look for the marker near the start.
  // Only junk, though: text that merely mentions the marker is still text.
  const pdf = indexOfAscii(head, '%PDF-', 0, 1024 + 5);
  if (pdf === 0 || (pdf > 0 && head.subarray(0, pdf).some((byte) => byte < 9))) {
    return kind('application/pdf');
  }
  if (pdf > 0 && ascii(head, 0, pdf).trim() === '') return kind('application/pdf');

  if (has(head, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return kind('image/png');
  if (has(head, 0, [0xff, 0xd8, 0xff])) return kind('image/jpeg');
  if (is(0, code`GIF87a`) || is(0, code`GIF89a`)) return kind('image/gif');
  if (is(0, 'RIFF')) {
    if (is(8, 'WEBP')) return kind('image/webp');
    if (is(8, 'WAVE')) return kind('audio/wav');
    if (is(8, 'AVI ')) return kind('video/x-msvideo');
  }
  if (is(4, 'ftyp')) return sniffIsoMedia(head);
  if (has(head, 0, [0x49, 0x49, 0x2a, 0]) || has(head, 0, [0x4d, 0x4d, 0, 0x2a])) {
    return kind('image/tiff');
  }
  if (has(head, 0, [0xff, 0x0a]) || has(head, 0, [0, 0, 0, 0x0c, 0x4a, 0x58, 0x4c, 0x20])) {
    return kind('image/jxl');
  }
  if (is(0, '8BPS')) return kind('image/vnd.adobe.photoshop');
  if (isBitmap(head)) return kind('image/bmp');
  if (isIcon(head, size)) return kind('image/x-icon');

  if (is(0, code`OggS`)) return sniffOgg(head);
  if (is(0, 'fLaC')) return kind('audio/flac');
  if (is(0, code`MThd`)) return kind('audio/midi');
  if (is(0, 'FORM') && (is(8, 'AIFF') || is(8, 'AIFC'))) return kind('audio/aiff');
  if (has(head, 0, [0x1a, 0x45, 0xdf, 0xa3])) return sniffEbml(head);
  if (has(head, 0, [0, 0, 1, 0xba]) || has(head, 0, [0, 0, 1, 0xb3])) return kind('video/mpeg');
  if (is(0, 'ID3')) return kind('audio/mpeg');

  if (has(head, 0, [0x50, 0x4b, 3, 4]) || has(head, 0, [0x50, 0x4b, 5, 6])) return kind(ZIP);
  if (has(head, 0, [0x50, 0x4b, 7, 8])) return kind(ZIP);
  if (has(head, 0, [0x1f, 0x8b])) return kind('application/gzip');
  if (has(head, 0, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]))
    return kind('application/x-7z-compressed');
  if (has(head, 0, [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07])) return kind('application/vnd.rar');
  if (has(head, 0, [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0])) return kind('application/x-xz');
  if (is(0, code`BZh`) && (head[3] ?? 0) >= 0x31 && (head[3] ?? 0) <= 0x39) {
    return kind('application/x-bzip2');
  }
  if (has(head, 0, [0x28, 0xb5, 0x2f, 0xfd])) return kind('application/zstd');
  if (is(257, 'ustar')) return kind('application/x-tar');

  if (is(0, 'wOFF')) return kind('font/woff');
  if (is(0, 'wOF2')) return kind('font/woff2');
  if (is(0, 'OTTO')) return kind('font/otf');
  if (has(head, 0, [0, 1, 0, 0]) && u16be(head, 4) > 0 && u16be(head, 4) < 128) {
    return kind('font/ttf');
  }

  if (is(0, code`SQLite format 3\u0000`)) return kind('application/x-sqlite3');
  if (is(0, 'PAR1') && hasAscii(tail, tail.length - 4, 'PAR1')) {
    return kind('application/vnd.apache.parquet');
  }
  if (has(head, 0, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    return { kind: 'application/msword', generic: true };
  }
  if (is(0, '{\\rtf')) return kind('application/rtf');
  if (is(0, 'glTF')) return kind('model/gltf-binary');
  if (is(0, 'bplist00')) return kind('application/x-plist');
  if (has(head, 0, [0x89, 0x45, 0x4e, 0x43])) return kind('application/x-encrypted-file');
  if (isTorrent(head)) return kind('application/x-bittorrent');
  if (isWindowsProgram(head)) return kind('application/vnd.microsoft.portable-executable');
  if (has(head, 0, [0x7f, 0x45, 0x4c, 0x46])) return kind('application/x-elf');

  // Last, because two bytes of sync word are weak evidence on their own.
  if (has(head, 0, [0xff, 0xf1]) || has(head, 0, [0xff, 0xf9])) return kind('audio/aac');
  if (isMp3Frame(head) && !looksLikeUtf16(head)) return kind('audio/mpeg');
  return null;
}

/* ----------------------------------------------------------------------- */
/* ZIP containers                                                           */
/* ----------------------------------------------------------------------- */

const END_OF_DIRECTORY = [0x50, 0x4b, 5, 6];
const ZIP64_LOCATOR = [0x50, 0x4b, 6, 7];
const DIRECTORY_ENTRY = [0x50, 0x4b, 1, 2];
const MAX_NAMES = 4000;

/** Reads a ZIP's table of contents from its end. Null when there is none to find. */
export async function readZipDirectory(
  file: ByteSource,
  tail: Uint8Array,
): Promise<ZipDirectory | null> {
  let end = -1;
  for (let offset = tail.length - 22; offset >= 0; offset -= 1) {
    if (has(tail, offset, END_OF_DIRECTORY)) {
      end = offset;
      break;
    }
  }
  if (end < 0) return null;

  let entries = u16le(tail, end + 10);
  let size = u32le(tail, end + 12);
  let start = u32le(tail, end + 16);
  if (entries === 0xffff || size === 0xffffffff || start === 0xffffffff) {
    // ZIP64: the real figures are in a record a locator just before this one points at.
    if (!has(tail, end - 20, ZIP64_LOCATOR)) return null;
    const record = await readSlice(file, u64le(tail, end - 12), u64le(tail, end - 12) + 56);
    if (!has(record, 0, [0x50, 0x4b, 6, 6])) return null;
    entries = u64le(record, 32);
    size = u64le(record, 40);
    start = u64le(record, 48);
  }

  const wanted = Math.min(size, MAX_DIRECTORY_BYTES);
  const directory = await readSlice(file, start, start + wanted);
  const decoder = new TextDecoder();
  const names: string[] = [];
  let uncompressedBytes = 0;
  let encrypted = false;
  let read = 0;
  let offset = 0;
  while (has(directory, offset, DIRECTORY_ENTRY) && offset + 46 <= directory.length) {
    const nameLength = u16le(directory, offset + 28);
    const next =
      offset + 46 + nameLength + u16le(directory, offset + 30) + u16le(directory, offset + 32);
    if (offset + 46 + nameLength > directory.length) break;
    if (u16le(directory, offset + 8) & 1) encrypted = true;
    uncompressedBytes += u32le(directory, offset + 24);
    if (names.length < MAX_NAMES) {
      names.push(decoder.decode(directory.subarray(offset + 46, offset + 46 + nameLength)));
    }
    read += 1;
    offset = next;
  }
  return { entries, uncompressedBytes, encrypted, names, partial: read < entries };
}

/** The `mimetype` entry EPUB and OpenDocument files start with, stored uncompressed. */
function leadingMimetype(head: Uint8Array): string | null {
  if (!has(head, 0, [0x50, 0x4b, 3, 4]) || u16le(head, 8) !== 0) return null;
  const nameLength = u16le(head, 26);
  if (ascii(head, 30, 30 + nameLength) !== 'mimetype') return null;
  const start = 30 + nameLength + u16le(head, 28);
  const length = Math.min(u32le(head, 18), 128);
  return ascii(head, start, start + length).trim();
}

function firstLocalName(head: Uint8Array): string | null {
  if (!has(head, 0, [0x50, 0x4b, 3, 4])) return null;
  return ascii(head, 30, 30 + u16le(head, 26));
}

function kindInsideZip(head: Uint8Array, directory: ZipDirectory | null): string {
  const declared = leadingMimetype(head);
  if (declared && ZIP_BASED.has(declared)) return declared;

  const names = new Set(directory?.names ?? []);
  const first = firstLocalName(head);
  if (first) names.add(first);
  if (names.has('word/document.xml')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (names.has('xl/workbook.xml')) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (names.has('ppt/presentation.xml')) {
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  }
  if (names.has(code`AndroidManifest.xml`) && names.has('classes.dex')) {
    return 'application/vnd.android.package-archive';
  }
  if (names.has('META-INF/MANIFEST.MF')) return 'application/java-archive';
  return ZIP;
}

/* ----------------------------------------------------------------------- */
/* Text                                                                     */
/* ----------------------------------------------------------------------- */

const C1_UNDEFINED = new Set([0x81, 0x8d, 0x8f, 0x90, 0x9d]);

function decodeUtf8(bytes: Uint8Array, complete: boolean): string | null {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  // A sample that stops mid-file may stop mid-character: allow that, and only that.
  const allowance = complete ? 0 : 3;
  for (let trim = 0; trim <= allowance; trim += 1) {
    try {
      return decoder.decode(bytes.subarray(0, bytes.length - trim));
    } catch {
      // Try again with one byte fewer.
    }
  }
  return null;
}

/** Decodes the sample as text, or returns null when it is not text. */
export function sniffText(head: Uint8Array, complete: boolean): TextSample | null {
  if (head.length === 0) return null;
  if (has(head, 0, [0xef, 0xbb, 0xbf])) {
    const text = decodeUtf8(head.subarray(3), complete);
    return text === null ? null : { text, encoding: 'utf-8', bom: true, complete };
  }
  for (const [signature, encoding] of [
    [[0xff, 0xfe], 'utf-16le'],
    [[0xfe, 0xff], 'utf-16be'],
  ] as const) {
    if (has(head, 0, signature)) {
      const even = head.subarray(2, head.length - ((head.length - 2) % 2));
      return { text: new TextDecoder(encoding).decode(even), encoding, bom: true, complete };
    }
  }
  if (head.includes(0)) return null;

  const text = decodeUtf8(head, complete);
  if (text !== null) return { text, encoding: 'utf-8', bom: false, complete };

  let printable = 0;
  for (const byte of head) {
    const control = byte < 0x20 && byte !== 9 && byte !== 10 && byte !== 13 && byte !== 12;
    if (!control && byte !== 0x7f && !C1_UNDEFINED.has(byte)) printable += 1;
  }
  if (printable / head.length < 0.95) return null;
  return {
    text: new TextDecoder('windows-1252').decode(head),
    encoding: 'windows-1252',
    bom: false,
    complete,
  };
}

// Character codes: megabytes of text are walked by code unit, not by one-character strings.
const QUOTE = 34;
const BACKSLASH = 92;
const SLASH = 47;
const STAR = 42;
const NEWLINE = 10;

/** Removes comments and trailing commas: enough to tell JSON5-style files from broken JSON. */
export function stripJsonComments(text: string): string {
  // Whole runs between comments are kept as slices: megabytes of text built up
  // one character at a time are slow enough to feel.
  const kept: string[] = [];
  const length = text.length;
  let from = 0;
  let index = 0;
  while (index < length) {
    const char = text.charCodeAt(index);
    const next = text.charCodeAt(index + 1);
    if (char === QUOTE) {
      index += 1;
      while (index < length && text.charCodeAt(index) !== QUOTE) {
        index += text.charCodeAt(index) === BACKSLASH ? 2 : 1;
      }
      index += 1;
    } else if (char === SLASH && next === SLASH) {
      kept.push(text.slice(from, index));
      while (index < length && text.charCodeAt(index) !== NEWLINE) index += 1;
      from = index;
    } else if (char === SLASH && next === STAR) {
      kept.push(text.slice(from, index));
      const close = text.indexOf('*/', index + 2);
      index = close < 0 ? length : close + 2;
      from = index;
    } else {
      index += 1;
    }
  }
  kept.push(text.slice(from));
  return kept.join('').replace(/,(\s*[}\]])/g, '$1');
}

/**
 * Whether text holds anything `stripJsonComments` would take out. Broken JSON
 * is usually just broken, and this saves reading megabytes of it a second time.
 */
export function mayHaveJsonComments(text: string): boolean {
  return text.includes('//') || text.includes('/*') || /,\s*[}\]]/.test(text);
}

function parses(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

function jsonKind(sample: TextSample): Sniffed | null {
  const body = sample.text.trimStart();
  const opener = body[0];
  if (opener !== '{' && opener !== '[') return null;

  if (!sample.complete) {
    // Too large to check here: the facts reader parses it when it is small enough.
    return /^[[{]\s*(["{[\]}\d-]|true|false|null)/.test(body)
      ? { kind: 'application/json', generic: true }
      : null;
  }
  if (parses(body)) {
    if (opener === '{' && /"nbformat"\s*:/.test(body) && /"cells"\s*:/.test(body)) {
      return { kind: 'application/x-ipynb+json' };
    }
    if (/"type"\s*:\s*"(FeatureCollection|Feature)"/.test(body)) {
      return { kind: 'application/geo+json' };
    }
    return { kind: 'application/json' };
  }
  const lines = body.split(/\r?\n/).filter((line) => line.trim() !== '');
  if (lines.length >= 2 && lines.every(parses)) return { kind: 'application/x-ndjson' };
  if (mayHaveJsonComments(body) && parses(stripJsonComments(body))) {
    return { kind: 'application/json5' };
  }
  // It opens like JSON and is broken: still JSON to the person, with an error to show.
  return /^[[{]\s*["{[\]}]/.test(body) ? { kind: 'application/json', generic: true } : null;
}

const XML_ROOTS: readonly (readonly [RegExp, string])[] = [
  [/<svg[\s>]/i, 'image/svg+xml'],
  [/<rss[\s>]/i, 'application/rss+xml'],
  [/<feed[\s>]/i, 'application/atom+xml'],
  [/<gpx[\s>]/i, 'application/gpx+xml'],
  [/<kml[\s>]/i, 'application/vnd.google-earth.kml+xml'],
  [/<plist[\s>]/i, 'application/x-plist'],
];

function markupKind(text: string): Sniffed | null {
  const start = text.trimStart().slice(0, 4096);
  if (/^<!doctype html/i.test(start) || /^<html[\s>]/i.test(start)) return { kind: 'text/html' };
  const xml = start.startsWith('<?xml');
  if (!xml && !start.startsWith('<')) return null;
  // Past the declaration, comments and doctype, the first element names the format.
  const body = start.replace(/^(\s*<(\?[^>]*\?|!--[\s\S]*?--|![^>]*)>)*/u, '').trimStart();
  for (const [pattern, id] of XML_ROOTS) {
    if (body.search(pattern) === 0) return { kind: id };
  }
  if (/^<html[\s>]/i.test(body)) return { kind: 'text/html' };
  return xml ? { kind: 'application/xml' } : null;
}

const SRT_CUE = /^\d+\r?\n\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s+-->\s+\d{1,2}:\d{2}:\d{2}/;
const HEADER_LINE = /^[A-Za-z][A-Za-z0-9-]*:[ \t]/;

function looksLikeEmail(text: string): boolean {
  const block = text.split(/\r?\n\r?\n/, 1)[0] ?? '';
  const lines = block.split(/\r?\n/);
  if (lines.length < 2 || !HEADER_LINE.test(lines[0] ?? '')) return false;
  const names = new Set(
    lines
      .filter((line) => HEADER_LINE.test(line))
      .map((line) => line.split(':', 1)[0]?.toLowerCase()),
  );
  return names.has('received') || (names.has('from') && names.has('subject'));
}

/** Counts a delimiter outside double quotes. */
function countOutsideQuotes(line: string, delimiter: string): number {
  const wanted = delimiter.charCodeAt(0);
  let count = 0;
  let quoted = false;
  // By code unit: a line can be a megabyte wide, and this runs once per delimiter.
  for (let index = 0; index < line.length; index += 1) {
    const char = line.charCodeAt(index);
    if (char === QUOTE) quoted = !quoted;
    else if (char === wanted && !quoted) count += 1;
  }
  return count;
}

export const DELIMITERS = [',', ';', '\t', '|'] as const;

/**
 * The delimiter most of the first lines agree on, or null. A table has the
 * same number of delimiters on (nearly) every line; prose does not.
 */
export function voteDelimiter(
  text: string,
  sampleLines = 20,
): { delimiter: string; columns: number } | null {
  const lines = text
    .split(/\r?\n/, sampleLines + 1)
    .slice(0, sampleLines)
    .filter((line) => line.trim() !== '');
  if (lines.length < 2) return null;
  let best: { delimiter: string; columns: number; agree: number } | null = null;
  for (const delimiter of DELIMITERS) {
    const counts = lines.map((line) => countOutsideQuotes(line, delimiter));
    const first = counts[0] ?? 0;
    if (first === 0) continue;
    const agree = counts.filter((count) => count === first).length;
    if (!best || agree > best.agree || (agree === best.agree && first > best.columns - 1)) {
      best = { delimiter, columns: first + 1, agree };
    }
  }
  if (!best) return null;
  const needed = Math.min(3, lines.length);
  return best.agree >= needed && best.agree / lines.length >= 0.6
    ? { delimiter: best.delimiter, columns: best.columns }
    : null;
}

/** Text whose shape says what it is, whatever the file is called. */
function strongTextKind(sample: TextSample): Sniffed | null {
  const text = sample.text;
  const start = text.trimStart();
  const markup = markupKind(text);
  if (markup) return markup;
  const json = jsonKind(sample);
  if (json && !json.generic) return json;

  if (start.startsWith('-----BEGIN PGP MESSAGE')) return { kind: 'application/pgp-encrypted' };
  if (/^-----BEGIN PGP (PUBLIC|PRIVATE) KEY/.test(start)) return { kind: 'application/pgp-keys' };
  if (start.startsWith('-----BEGIN ')) return { kind: 'application/x-pem-file' };
  if (
    /^(ssh-(rsa|ed25519|dss)|ecdsa-sha2-\S+|sk-\S+@openssh\.com) [A-Za-z0-9+/]{20,}/.test(start)
  ) {
    return { kind: 'application/x-ssh-public-key' };
  }
  if (/^BEGIN:VCARD/i.test(start)) return { kind: 'text/vcard' };
  if (/^BEGIN:VCALENDAR/i.test(start)) return { kind: 'text/calendar' };
  if (/^WEBVTT([ \t\r\n]|$)/.test(start)) return { kind: 'text/vtt' };
  if (SRT_CUE.test(start)) return { kind: 'application/x-subrip' };
  if (/^\[Script Info\]/i.test(start)) return { kind: 'text/x-ssa' };
  if (/^From \S+ +\w{3} \w{3} [ \d]\d /.test(text)) return { kind: 'application/mbox' };
  if (looksLikeEmail(text)) return { kind: 'message/rfc822' };
  return json;
}

/** Text that only looks like something: a name with a textual extension overrides it. */
function weakTextKind(sample: TextSample): string {
  const vote = voteDelimiter(sample.text, 5);
  if (vote?.delimiter === '\t') return 'text/tab-separated-values';
  if (vote && (vote.delimiter === ',' || vote.delimiter === ';')) return 'text/csv';
  const shebang = /^#!.*?\b(bash|sh|zsh|python\d?|node)\b/.exec(sample.text);
  if (shebang) {
    const program = shebang[1] ?? '';
    if (program.startsWith('python')) return 'text/x-python';
    if (program === 'node') return 'text/javascript';
    return 'text/x-shellscript';
  }
  return 'text/plain';
}

/* ----------------------------------------------------------------------- */
/* Names                                                                    */
/* ----------------------------------------------------------------------- */

let byMime: Map<string, FileKind> | null = null;

/** The kind a MIME type names, by id or alias. */
export function kindForMime(type: string | undefined): FileKind | undefined {
  const wanted = (type ?? '').split(';', 1)[0]?.trim().toLowerCase();
  if (!wanted || wanted === UNKNOWN_KIND) return undefined;
  if (!byMime) {
    byMime = new Map();
    for (const kind of FILE_KINDS) {
      byMime.set(kind.id, kind);
      for (const alias of kind.aliases ?? []) byMime.set(alias, kind);
    }
  }
  return byMime.get(wanted);
}

function sameContainer(a: string, b: string): boolean {
  return SAME_CONTAINER.some((group) => group.includes(a) && group.includes(b));
}

/** Whether a name claiming `claimed` is an honest name for contents of `actual`. */
function consistent(claimed: FileKind, actual: FileKind): boolean {
  if (claimed.id === actual.id) return true;
  if (claimed.textual && actual.textual) return true;
  if (claimed.id === ZIP && ZIP_BASED.has(actual.id)) return true;
  return sameContainer(claimed.id, actual.id);
}

/* ----------------------------------------------------------------------- */
/* The detector                                                             */
/* ----------------------------------------------------------------------- */

/**
 * Says what a file is. Never throws for odd contents; a file that cannot be
 * read at all rejects with the browser's own error (NotReadableError,
 * NotFoundError), which the caller turns into words.
 */
export async function detectKind(file: ByteSource): Promise<Detection> {
  const claimed = kindsForExtension(extensionOf(file.name));
  const base = { head: EMPTY, tail: EMPTY, mismatch: false, empty: false };
  if (file.size === 0) {
    return { ...base, kind: UNKNOWN_KIND, confidence: 'none', empty: true };
  }

  const head = await readSlice(file, 0, SNIFF_BYTES);
  const tail =
    file.size <= SNIFF_BYTES ? head : await readSlice(file, file.size - SNIFF_BYTES, file.size);
  const complete = file.size <= SNIFF_BYTES;

  let kind: string | null = null;
  let confidence: Confidence = 'none';
  let zip: ZipDirectory | undefined;
  let text: TextSample | undefined;

  const signature = sniffSignature(head, tail, file.size);
  if (signature) {
    kind = signature.kind;
    confidence = 'content';
    if (kind === ZIP) {
      zip = (await readZipDirectory(file, tail).catch(() => null)) ?? undefined;
      const inside = kindInsideZip(head, zip ?? null);
      if (inside !== ZIP) {
        kind = inside;
        confidence = 'container';
      }
    } else if (signature.generic) {
      // The container is known; a name from the same family of formats picks the member.
      const named = claimed.find((entry) => sameContainer(entry.id, signature.kind));
      if (named) kind = named.id;
      // Many old formats share the compound-file wrapper; without a name there is no telling.
      else if (OLE_KINDS.includes(signature.kind)) kind = null;
    }
  } else {
    const sample = sniffText(head, complete);
    if (sample) {
      text = sample;
      const strong = strongTextKind(sample);
      const namedText = claimed.find((entry) => entry.textual);
      const namedUnsigned = claimed.find((entry) => !entry.textual && !HAS_SIGNATURE.has(entry.id));
      if (strong && !strong.generic) {
        kind = strong.kind;
        confidence = 'text';
      } else if (namedText) {
        kind = namedText.id;
        confidence = 'extension';
      } else if (strong) {
        kind = strong.kind;
        confidence = 'text';
      } else if (namedUnsigned) {
        // Formats with a text form and no marker of their own (an ASCII STL, an armoured key).
        kind = namedUnsigned.id;
        confidence = 'extension';
      } else {
        kind = weakTextKind(sample);
        confidence = 'text';
      }
    } else {
      const named = claimed.find((entry) => !entry.textual && !HAS_SIGNATURE.has(entry.id));
      const reported = kindForMime(file.type);
      if (named) {
        kind = named.id;
        confidence = 'extension';
      } else if (
        claimed.length === 0 &&
        reported &&
        !reported.textual &&
        !HAS_SIGNATURE.has(reported.id)
      ) {
        kind = reported.id;
        confidence = 'extension';
      }
    }
  }

  const actual = kind ? kindById(kind) : undefined;
  const disagreeing =
    claimed.length > 0 && (!actual || !claimed.some((entry) => consistent(entry, actual)));
  return {
    kind: kind ?? UNKNOWN_KIND,
    confidence: kind ? confidence : 'none',
    ...(disagreeing && claimed[0] ? { extensionKind: claimed[0].id } : {}),
    mismatch: disagreeing,
    empty: false,
    head,
    tail,
    ...(text ? { text } : {}),
    ...(zip ? { zip } : {}),
  };
}
