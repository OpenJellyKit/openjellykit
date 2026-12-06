/**
 * The cheap facts about a file: what it is, how big, how many pages or rows,
 * whether it is locked, animated, transparent or carries a location. Enough to
 * rank tools for this file and to say in plain words what was received.
 *
 * Everything here comes from the bytes the detector already read (the first
 * and last 64 KiB), plus the whole of a text file when it is 5 MiB or less.
 * No engine is loaded, nothing is decoded as an image or played, and nothing
 * is kept: the result holds numbers and labels, never the file's bytes.
 * Framework-free and DOM-free.
 */
import {
  ascii,
  detectKind,
  indexOfAscii,
  MAX_WHOLE_TEXT_BYTES,
  mayHaveJsonComments,
  readSlice,
  stripJsonComments,
  u16be,
  u16le,
  u32be,
  u32le,
  UNKNOWN_KIND,
  voteDelimiter,
  type ByteSource,
  type Confidence,
  type Detection,
  type TextEncoding,
} from './file-detect';
import { kindById, type FileSignal } from './file-kinds';
import { formatDuration } from './format';
import { code } from './strings';
import { s } from '@/strings/file-facts';

const MB = 1024 * 1024;

export type LineEnding = 'lf' | 'crlf' | 'cr' | 'mixed';

export type FileFacts = {
  /** Kind id from the kind table. */
  kind: string;
  confidence: Confidence;
  /** What the name claims, when the contents are something else. */
  extensionKind?: string;
  signals: FileSignal[];
  /** Facts for display, in order, already worded: ["12 pages", "PDF 1.7"]. */
  summary: string[];
  /** Same size and same first and last bytes means the same file, near enough. */
  fingerprint?: string;
  pages?: number;
  pagesApprox?: boolean;
  width?: number;
  height?: number;
  frames?: number;
  durationSec?: number;
  sampleRate?: number;
  channels?: number;
  rows?: number;
  rowsApprox?: boolean;
  columns?: number;
  delimiter?: string;
  lines?: number;
  words?: number;
  encoding?: TextEncoding;
  lineEnding?: LineEnding;
  entries?: number;
  uncompressedBytes?: number;
  pdfVersion?: string;
  /** Where a JSON file stops parsing, when the browser says. */
  parseErrorAt?: { line: number; column: number };
};

type Draft = Omit<FileFacts, 'signals' | 'summary'> & {
  signals: Set<FileSignal>;
  summary: string[];
};

/* ----------------------------------------------------------------------- */
/* PDF                                                                      */
/* ----------------------------------------------------------------------- */

function latin1(bytes: Uint8Array): string {
  return new TextDecoder('latin1').decode(bytes);
}

const PAGES_THEN_COUNT = /\/Type\s*\/Pages\b[^]{0,240}?\/Count\s+(\d+)/g;
const COUNT_THEN_PAGES = /\/Count\s+(\d+)[^]{0,240}?\/Type\s*\/Pages\b/g;

function pdfFacts(d: Detection, draft: Draft): void {
  const head = latin1(d.head);
  const tail = d.tail === d.head ? '' : latin1(d.tail);
  const both = `${head}\n${tail}`;

  const version = /%PDF-(\d\.\d)/.exec(head.slice(0, 1100))?.[1];
  if (version) draft.pdfVersion = version;

  const encrypted = /\/Encrypt\b/.test(both);
  if (encrypted) draft.signals.add('encrypted');

  // A linearised file states its page count up front; otherwise the page tree's
  // root holds the largest count, when it is not packed away in an object stream.
  const linear = /\/Linearized\b[^>]{0,200}?\/N\s+(\d+)/.exec(head.slice(0, 2048));
  if (linear) {
    draft.pages = Number(linear[1]);
  } else {
    let most = 0;
    for (const pattern of [PAGES_THEN_COUNT, COUNT_THEN_PAGES]) {
      for (const match of both.matchAll(pattern)) most = Math.max(most, Number(match[1]));
    }
    if (most > 0) {
      draft.pages = most;
      // A file small enough to have been read whole cannot hide a larger tree.
      draft.pagesApprox = d.tail !== d.head;
    }
  }
  if (draft.pages !== undefined) {
    draft.summary.push(s.pages(draft.pages, draft.pagesApprox === true));
    if (draft.pages >= 50) draft.signals.add('manyPages');
    if (draft.pages > 1) draft.signals.add('multiPage');
  }
  if (version) draft.summary.push(s.pdfVersion(version));

  if (/\/AcroForm\b/.test(both)) draft.signals.add('hasForm');
  if (/\/Outlines\b/.test(both)) draft.signals.add('hasOutline');
  if (/\/EmbeddedFiles\b/.test(both)) draft.signals.add('hasAttachments');
  // Pictures and no fonts at all reads as a scan. Only said when the objects
  // are in plain sight: object streams and encryption hide them.
  if (
    !encrypted &&
    !/\/ObjStm\b/.test(both) &&
    /\/Subtype\s*\/Image\b/.test(both) &&
    !/\/Font\b/.test(both)
  ) {
    draft.signals.add('scanned');
  }
}

/* ----------------------------------------------------------------------- */
/* Images                                                                   */
/* ----------------------------------------------------------------------- */

type TiffTags = {
  width?: number;
  height?: number;
  orientation?: number;
  gps: boolean;
  exif: boolean;
  next: number;
};

/** Reads the first directory of a TIFF structure (a TIFF file, or the EXIF block of a JPEG). */
function readTiffTags(bytes: Uint8Array, base: number): TiffTags | null {
  const little = ascii(bytes, base, base + 2) === 'II';
  if (!little && ascii(bytes, base, base + 2) !== 'MM') return null;
  const u16 = (offset: number) => (little ? u16le(bytes, offset) : u16be(bytes, offset));
  const u32 = (offset: number) => (little ? u32le(bytes, offset) : u32be(bytes, offset));
  const directory = base + u32(base + 4);
  if (directory + 2 > bytes.length) return null;
  const count = u16(directory);
  const tags: TiffTags = { gps: false, exif: false, next: 0 };
  for (let index = 0; index < count; index += 1) {
    const entry = directory + 2 + index * 12;
    if (entry + 12 > bytes.length) return tags;
    const tag = u16(entry);
    const value = u16(entry + 2) === 3 ? u16(entry + 8) : u32(entry + 8);
    if (tag === 0x0100) tags.width = value;
    else if (tag === 0x0101) tags.height = value;
    else if (tag === 0x0112) tags.orientation = value;
    else if (tag === 0x8825) tags.gps = true;
    else if (tag === 0x8769) tags.exif = true;
  }
  const after = directory + 2 + count * 12;
  if (after + 4 <= bytes.length) tags.next = u32(after);
  return tags;
}

function pngFacts(head: Uint8Array, draft: Draft): void {
  draft.width = u32be(head, 16);
  draft.height = u32be(head, 20);
  const colorType = head[25] ?? 0;
  if (colorType === 4 || colorType === 6) draft.signals.add('transparent');
  let offset = 8;
  while (offset + 12 <= head.length) {
    const length = u32be(head, offset);
    const type = ascii(head, offset + 4, offset + 8);
    if (type === 'IDAT' || type === 'IEND') break;
    if (type === 'tRNS') draft.signals.add('transparent');
    if (type === 'eXIf') draft.signals.add('hasExif');
    if (type === 'acTL') {
      draft.frames = u32be(head, offset + 8);
      if (draft.frames > 1) draft.signals.add('animated');
    }
    offset += 12 + length;
  }
}

function jpegFacts(head: Uint8Array, draft: Draft): void {
  let offset = 2;
  let turned = false;
  while (offset + 4 <= head.length && head[offset] === 0xff) {
    const marker = head[offset + 1] ?? 0;
    // Standalone markers carry no length.
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    if (marker === 0xda || marker === 0xd9) break;
    const length = u16be(head, offset + 2);
    const frame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (frame) {
      draft.height = u16be(head, offset + 5);
      draft.width = u16be(head, offset + 7);
      break;
    }
    if (marker === 0xe1 && ascii(head, offset + 4, offset + 8) === 'Exif') {
      draft.signals.add('hasExif');
      const tags = readTiffTags(head, offset + 10);
      if (tags?.gps) draft.signals.add('hasGps');
      turned = (tags?.orientation ?? 1) >= 5;
    }
    offset += 2 + length;
  }
  // Orientations 5 to 8 are stored on their side: say what a viewer shows.
  if (turned && draft.width !== undefined && draft.height !== undefined) {
    [draft.width, draft.height] = [draft.height, draft.width];
  }
}

function gifFacts(d: Detection, draft: Draft): void {
  const head = d.head;
  draft.width = u16le(head, 6);
  draft.height = u16le(head, 8);
  const flags = head[10] ?? 0;
  let offset = 13 + (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  let frames = 0;
  let ended = false;
  const skipBlocks = () => {
    while (offset < head.length) {
      const size = head[offset] ?? 0;
      offset += 1 + size;
      if (size === 0) return;
    }
  };
  while (offset < head.length && frames < 2) {
    const block = head[offset];
    if (block === 0x3b) {
      ended = true;
      break;
    }
    if (block === 0x21) {
      offset += 2;
      skipBlocks();
    } else if (block === 0x2c) {
      frames += 1;
      const local = head[offset + 9] ?? 0;
      offset += 10 + (local & 0x80 ? 3 * 2 ** ((local & 7) + 1) : 0) + 1;
      skipBlocks();
    } else {
      break;
    }
  }
  if (frames >= 2) draft.signals.add('animated');
  else if (frames === 1 && ended) draft.signals.add('static');
}

function webpFacts(head: Uint8Array, draft: Draft): void {
  const chunk = ascii(head, 12, 16);
  const u24 = (offset: number) => u16le(head, offset) | ((head[offset + 2] ?? 0) << 16);
  if (chunk === 'VP8X') {
    const flags = head[20] ?? 0;
    if (flags & 0x02) draft.signals.add('animated');
    if (flags & 0x10) draft.signals.add('transparent');
    if (flags & 0x08) draft.signals.add('hasExif');
    draft.width = 1 + u24(24);
    draft.height = 1 + u24(27);
  } else if (chunk === 'VP8L') {
    const bits = u32le(head, 21);
    draft.width = 1 + (bits & 0x3fff);
    draft.height = 1 + ((bits >>> 14) & 0x3fff);
    if ((bits >>> 28) & 1) draft.signals.add('transparent');
  } else if (chunk === 'VP8 ') {
    draft.width = u16le(head, 26) & 0x3fff;
    draft.height = u16le(head, 28) & 0x3fff;
  }
}

function isoImageFacts(head: Uint8Array, draft: Draft): void {
  // Each image item states its size in an `ispe` box; the main image is the largest.
  let from = 0;
  let best = 0;
  for (;;) {
    const at = indexOfAscii(head, 'ispe', from);
    if (at < 0) break;
    const width = u32be(head, at + 8);
    const height = u32be(head, at + 12);
    if (width * height > best && width < 65536 && height < 65536) {
      best = width * height;
      draft.width = width;
      draft.height = height;
    }
    from = at + 4;
  }
  if (indexOfAscii(head, code`Exif`) >= 0) draft.signals.add('hasExif');
}

function tiffFacts(head: Uint8Array, draft: Draft): void {
  const tags = readTiffTags(head, 0);
  if (!tags) return;
  if (tags.width) draft.width = tags.width;
  if (tags.height) draft.height = tags.height;
  if (tags.exif) draft.signals.add('hasExif');
  if (tags.gps) draft.signals.add('hasGps');
  if (tags.next !== 0) draft.signals.add('multiPage');
}

function svgFacts(text: string, draft: Draft): void {
  // The opening tag, found in two plain steps. One pattern for "<svg … >" retries
  // from every "<svg" in a file built to have thousands of them and no ">".
  const head = text.slice(0, 65_536);
  const open = /<svg\b/i.exec(head)?.index ?? -1;
  const close = open < 0 ? -1 : head.indexOf('>', open);
  const root = close >= 0 && close - open <= 4100 ? head.slice(open, close + 1) : '';
  const attribute = (name: string) =>
    new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(root)?.[1];
  const length = (value: string | undefined) => {
    const match = /^\s*(\d+(?:\.\d+)?)\s*(px)?\s*$/.exec(value ?? '');
    return match ? Math.round(Number(match[1])) : undefined;
  };
  let width = length(attribute('width'));
  let height = length(attribute('height'));
  if (width === undefined || height === undefined) {
    const box = (attribute('viewBox') ?? '')
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (box.length === 4 && box.every(Number.isFinite)) {
      width = Math.round(box[2] ?? 0);
      height = Math.round(box[3] ?? 0);
    }
  }
  if (width && height) {
    draft.width = width;
    draft.height = height;
  }
  if (/<script[\s>]/i.test(text) || /\son[a-z]+\s*=/i.test(text) || /javascript:/i.test(text)) {
    draft.signals.add('svgHasScripts');
  }
}

/** Pixel sizes that screens and phones capture at, either way up. */
const SCREEN_SIZES = new Set(
  [
    [1280, 720],
    [1366, 768],
    [1440, 900],
    [1536, 864],
    [1920, 1080],
    [1920, 1200],
    [2560, 1440],
    [2560, 1600],
    [2880, 1800],
    [3024, 1964],
    [3456, 2234],
    [3840, 2160],
    [750, 1334],
    [828, 1792],
    [1080, 1920],
    [1080, 2340],
    [1080, 2400],
    [1125, 2436],
    [1170, 2532],
    [1179, 2556],
    [1284, 2778],
    [1290, 2796],
    [1640, 2360],
    [1668, 2388],
    [2048, 2732],
  ].flatMap(([a, b]) => [`${a}x${b}`, `${b}x${a}`]),
);
const SCREENSHOT_NAME = /screen[ _-]?shot|screen[ _-]?capture|bildschirmfoto|cleanshot|^scr[_-]/i;

function imageFacts(file: ByteSource, d: Detection, draft: Draft): void {
  const head = d.head;
  switch (d.kind) {
    case 'image/png':
      pngFacts(head, draft);
      break;
    case 'image/jpeg':
      jpegFacts(head, draft);
      break;
    case 'image/gif':
      gifFacts(d, draft);
      break;
    case 'image/webp':
      webpFacts(head, draft);
      break;
    case 'image/bmp':
      draft.width = u32le(head, 18) | 0;
      draft.height = Math.abs(u32le(head, 22) | 0);
      break;
    case 'image/x-icon': {
      const count = u16le(head, 4);
      for (let index = 0; index < count && 6 + index * 16 + 2 <= head.length; index += 1) {
        const width = head[6 + index * 16] || 256;
        const height = head[7 + index * 16] || 256;
        if (width >= (draft.width ?? 0)) [draft.width, draft.height] = [width, height];
      }
      break;
    }
    case 'image/heic':
    case 'image/avif':
      isoImageFacts(head, draft);
      break;
    case 'image/tiff':
      tiffFacts(head, draft);
      break;
    case 'image/vnd.adobe.photoshop':
      draft.height = u32be(head, 14);
      draft.width = u32be(head, 18);
      break;
    case 'image/svg+xml':
      if (d.text) svgFacts(d.text.text, draft);
      break;
  }

  const { width, height } = draft;
  if (width && height) {
    draft.summary.push(s.dimensions(width, height));
    if (width > height) draft.signals.add('landscape');
    if (height > width) draft.signals.add('portrait');
    if (Math.max(width, height) / Math.min(width, height) >= 2.5) draft.signals.add('panorama');
    if (width <= 256 && height <= 256) draft.signals.add('small');
    if (width * height > 25_000_000) draft.signals.add('large');
    if (
      d.kind === 'image/png' &&
      !draft.signals.has('hasExif') &&
      (SCREENSHOT_NAME.test(file.name) || SCREEN_SIZES.has(`${width}x${height}`))
    ) {
      draft.signals.add('screenshot');
    }
  } else {
    delete draft.width;
    delete draft.height;
  }
  if (draft.signals.has('animated')) draft.summary.push(s.animated);
  if (file.size > 15 * MB) draft.signals.add('large');
}

/* ----------------------------------------------------------------------- */
/* Audio and video                                                          */
/* ----------------------------------------------------------------------- */

function wavFacts(head: Uint8Array, draft: Draft): void {
  let offset = 12;
  let byteRate = 0;
  while (offset + 8 <= head.length) {
    const id = ascii(head, offset, offset + 4);
    const size = u32le(head, offset + 4);
    if (id === 'fmt ') {
      draft.channels = u16le(head, offset + 10);
      draft.sampleRate = u32le(head, offset + 12);
      byteRate = u32le(head, offset + 16);
    } else if (id === 'data') {
      if (byteRate > 0 && size !== 0xffffffff) draft.durationSec = size / byteRate;
      break;
    }
    offset += 8 + size + (size % 2);
  }
}

/** Adds what a duration implies. Also used once the browser has measured one. */
function applyDuration(draft: Draft): void {
  if (draft.durationSec === undefined || !Number.isFinite(draft.durationSec)) return;
  draft.summary.push(formatDuration(draft.durationSec));
  if (draft.durationSec < 15) draft.signals.add('short');
}

/* ----------------------------------------------------------------------- */
/* Text and data                                                            */
/* ----------------------------------------------------------------------- */

function lineEndingOf(text: string): LineEnding | undefined {
  let crlf = 0;
  let lf = 0;
  let cr = 0;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code === 13) {
      if (text.charCodeAt(index + 1) === 10) {
        crlf += 1;
        index += 1;
      } else cr += 1;
    } else if (code === 10) lf += 1;
  }
  const kinds = [crlf, lf, cr].filter((count) => count > 0).length;
  if (kinds === 0) return undefined;
  if (kinds > 1) return 'mixed';
  return crlf > 0 ? 'crlf' : lf > 0 ? 'lf' : 'cr';
}

function countLines(text: string): number {
  if (text === '') return 0;
  let lines = 1;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code === 10) lines += 1;
    else if (code === 13 && text.charCodeAt(index + 1) !== 10) lines += 1;
  }
  const last = text.charCodeAt(text.length - 1);
  return last === 10 || last === 13 ? lines - 1 : lines;
}

/** Records in delimited text: line breaks inside quotes do not end a record. */
function countRecords(text: string): number {
  let records = 0;
  let quoted = false;
  let content = false;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code === 34) quoted = !quoted;
    if (!quoted && (code === 10 || code === 13)) {
      if (content) records += 1;
      content = false;
    } else if (code !== 32 && code !== 9) {
      content = true;
    }
  }
  return content ? records + 1 : records;
}

function countWords(text: string): number {
  return text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}

function encodingFacts(d: Detection, text: string, draft: Draft): void {
  const sample = d.text;
  if (!sample) return;
  draft.encoding = sample.encoding;
  if (sample.bom) draft.signals.add('hasBom');
  if (sample.encoding !== 'utf-8') {
    draft.signals.add('notUtf8');
    draft.summary.push(sample.encoding === 'windows-1252' ? s.windows1252 : s.utf16);
  }
  const ending = lineEndingOf(text.length > 262_144 ? text.slice(0, 262_144) : text);
  if (ending) draft.lineEnding = ending;
  if (ending === 'crlf' || ending === 'mixed') draft.signals.add('crlf');
}

function tableFacts(file: ByteSource, text: string, whole: boolean, draft: Draft): void {
  const vote = voteDelimiter(text);
  if (vote) {
    draft.delimiter = vote.delimiter;
    draft.columns = vote.columns;
    if (vote.delimiter === ';') draft.signals.add('semicolonDelimited');
  }
  const records = countRecords(text);
  if (whole) {
    draft.rows = Math.max(0, records - 1);
  } else if (text.length > 0) {
    // Scale what the sample holds to the size of the file.
    draft.rows = Math.max(0, Math.round((records * file.size) / new Blob([text]).size) - 1);
    draft.rowsApprox = true;
  }
  if (draft.rows !== undefined) {
    draft.summary.push(s.rows(draft.rows, draft.rowsApprox === true));
    if (draft.rows > 50_000) draft.signals.add('manyRows');
  }
  if (draft.columns !== undefined) draft.summary.push(s.columns(draft.columns));
}

const JSON_STRING = /"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;
const JSON_SCALAR = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/y;

/**
 * Where text stops being JSON: the index of the first character that cannot
 * be there, or -1 when it is valid. Browsers word their errors differently and
 * some give no position at all, so the position is worked out here. It keeps
 * its own stack, so deep nesting cannot overflow the call stack.
 */
export function jsonErrorIndex(text: string): number {
  const open: string[] = [];
  let index = 0;
  let want: 'value' | 'valueOrClose' | 'keyOrClose' | 'key' | 'colon' | 'commaOrClose' | 'end' =
    'value';
  const take = (pattern: RegExp): boolean => {
    pattern.lastIndex = index;
    const match = pattern.exec(text);
    if (!match || match[0] === '') return false;
    index += match[0].length;
    return true;
  };
  const closed = () => {
    open.pop();
    want = open.length === 0 ? 'end' : 'commaOrClose';
  };
  for (;;) {
    while (index < text.length && ' \t\n\r'.includes(text.charAt(index))) index += 1;
    if (index >= text.length) return want === 'end' ? -1 : index;
    const char = text.charAt(index);
    const top = open[open.length - 1];
    if (want === 'end') return index;
    if (want === 'colon') {
      if (char !== ':') return index;
      index += 1;
      want = 'value';
    } else if (want === 'commaOrClose') {
      if (char === ',') {
        index += 1;
        want = top === '{' ? 'key' : 'value';
      } else if ((char === '}' && top === '{') || (char === ']' && top === '[')) {
        index += 1;
        closed();
      } else return index;
    } else if (want === 'key' || want === 'keyOrClose') {
      if (char === '}' && want === 'keyOrClose') {
        index += 1;
        closed();
      } else if (take(JSON_STRING)) want = 'colon';
      else return index;
    } else if (char === ']' && want === 'valueOrClose') {
      index += 1;
      closed();
    } else if (char === '{' || char === '[') {
      open.push(char);
      index += 1;
      want = char === '{' ? 'keyOrClose' : 'valueOrClose';
    } else if (take(char === '"' ? JSON_STRING : JSON_SCALAR)) {
      want = open.length === 0 ? 'end' : 'commaOrClose';
    } else return index;
  }
}

function lineAndColumn(text: string, index: number): { line: number; column: number } {
  const before = text.slice(0, index);
  return { line: before.split('\n').length, column: before.length - before.lastIndexOf('\n') };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function jsonFacts(d: Detection, text: string, whole: boolean, draft: Draft): void {
  if (!whole) return;
  const body = text.replace(/^﻿/, '');
  if (d.kind === 'application/x-ndjson') {
    draft.rows = body.split(/\r?\n/).filter((line) => line.trim() !== '').length;
    draft.summary.push(s.rows(draft.rows, false));
    return;
  }
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    try {
      // Parsed a second time only when a second reading would differ from the first.
      if (!mayHaveJsonComments(body)) throw new SyntaxError();
      value = JSON.parse(stripJsonComments(body));
      draft.signals.add('jsonWithComments');
    } catch {
      draft.signals.add('parseError');
      const at = jsonErrorIndex(body);
      if (at >= 0) draft.parseErrorAt = lineAndColumn(body, at);
      return;
    }
  }
  if (Array.isArray(value)) {
    draft.summary.push(s.jsonItems(value.length));
    if (value.length > 0 && value.slice(0, 50).every(isRecord)) draft.signals.add('arrayOfObjects');
  } else if (isRecord(value)) {
    const keys = Object.keys(value);
    const features = value.features;
    if (d.kind === 'application/geo+json' && Array.isArray(features)) {
      draft.summary.push(s.features(features.length));
    } else {
      draft.summary.push(s.jsonKeys(keys.length));
    }
    if ('openapi' in value || 'swagger' in value) draft.signals.add('looksOpenApi');
    const jwks = Array.isArray(value.keys) ? value.keys : [];
    if ('kty' in value || jwks.some((key) => isRecord(key) && 'kty' in key)) {
      draft.signals.add('looksJwk');
    }
    if (/"\$value"\s*:/.test(body) && /"\$type"\s*:/.test(body)) {
      draft.signals.add('looksDesignTokens');
    }
  }
}

/**
 * Whether text holds something shaped like an email address. Looks around each
 * "@" rather than scanning with one pattern, which would take quadratic time
 * on a long run of letters with no "@" in it.
 */
function containsEmail(text: string): boolean {
  for (let at = text.indexOf('@'); at >= 0; at = text.indexOf('@', at + 1)) {
    if (
      /[\w.+-]/.test(text.charAt(at - 1)) &&
      /^[\w-]+(\.[\w-]+)+/.test(text.slice(at + 1, at + 256))
    ) {
      return true;
    }
  }
  return false;
}

const BASE64_BODY = /^[A-Za-z0-9+/_-]{64,}={0,2}$/;

function proseFacts(
  d: Detection,
  text: string,
  whole: boolean,
  file: ByteSource,
  draft: Draft,
): void {
  const family = kindById(d.kind)?.family;
  const lines = countLines(text);
  if (whole) draft.lines = lines;
  else if (text.length > 0) {
    draft.lines = Math.round((lines * file.size) / new Blob([text]).size);
  }
  if (draft.lines !== undefined) draft.summary.push(s.lines(draft.lines, !whole));
  if (family === 'text' && whole) {
    draft.words = countWords(text);
    draft.summary.push(s.words(draft.words));
  }
  const sample = text.length > 262_144 ? text.slice(0, 262_144) : text;
  if (/\bhttps?:\/\/[^\s<>"']+/i.test(sample)) draft.signals.add('containsUrls');
  if (containsEmail(sample)) draft.signals.add('containsEmails');
  if (d.kind === 'text/html' && /<table[\s>]/i.test(sample)) draft.signals.add('containsTables');
  if (d.kind === 'text/plain' && BASE64_BODY.test(sample.replace(/\s+/g, ''))) {
    draft.signals.add('looksBase64');
  }
  if (d.kind === 'application/xml') {
    const start = sample.slice(0, 4096).replace(/<\?[^]*?\?>|<!--[^]*?-->|<![^>]*>/g, '');
    const root = /<([A-Za-z_][\w:.-]*)[\s/>]/.exec(start);
    if (root?.[1]) draft.summary.push(s.rootElement(root[1]));
  }
}

const TABLE_KINDS = new Set(['text/csv', 'text/tab-separated-values']);
const JSON_KINDS = new Set([
  'application/json',
  'application/json5',
  'application/x-ndjson',
  'application/geo+json',
  'application/x-ipynb+json',
  'model/gltf+json',
]);

function textFacts(
  file: ByteSource,
  d: Detection,
  text: string,
  whole: boolean,
  draft: Draft,
): void {
  encodingFacts(d, text, draft);
  if (TABLE_KINDS.has(d.kind)) tableFacts(file, text, whole, draft);
  else if (JSON_KINDS.has(d.kind)) jsonFacts(d, text, whole, draft);
  else if (d.kind !== 'image/svg+xml') proseFacts(d, text, whole, file, draft);
}

/* ----------------------------------------------------------------------- */
/* Assembly                                                                 */
/* ----------------------------------------------------------------------- */

/** Two independent 32-bit hashes of the sampled bytes, with the size: cheap and never stored. */
function fingerprintOf(size: number, d: Detection): string {
  let a = 0x811c9dc5;
  let b = 5381;
  for (const part of d.tail === d.head ? [d.head] : [d.head, d.tail]) {
    for (let index = 0; index < part.length; index += 1) {
      const byte = part[index] ?? 0;
      a = Math.imul(a ^ byte, 0x01000193);
      b = (Math.imul(b, 33) + byte) | 0;
    }
  }
  return `${size}:${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

const LARGE_BYTES: Partial<Record<string, number>> = {
  pdf: 10 * MB,
  audio: 200 * MB,
  video: 200 * MB,
};

/**
 * The facts for a file whose kind is already known. `wholeText` is the full
 * decoded text when the caller read it; without it, text facts come from the
 * sample and are marked approximate.
 */
export function factsFrom(file: ByteSource, d: Detection, wholeText?: string): FileFacts {
  const draft: Draft = { kind: d.kind, confidence: d.confidence, signals: new Set(), summary: [] };
  if (d.extensionKind) draft.extensionKind = d.extensionKind;
  if (d.empty) {
    draft.signals.add('empty');
    return finish(draft);
  }
  if (d.kind === UNKNOWN_KIND) draft.signals.add('unknown');
  if (d.mismatch) draft.signals.add('mismatch');
  draft.fingerprint = fingerprintOf(file.size, d);

  const family = kindById(d.kind)?.family;
  if (d.kind === 'application/pdf') pdfFacts(d, draft);
  else if (family === 'image') imageFacts(file, d, draft);
  if (d.kind === 'audio/wav') wavFacts(d.head, draft);
  applyDuration(draft);
  if (draft.channels) draft.summary.push(s.channels(draft.channels));
  if (draft.channels === 2) draft.signals.add('stereo');

  if (d.text) {
    const whole = wholeText !== undefined || d.text.complete;
    textFacts(file, d, wholeText ?? d.text.text, whole, draft);
  }

  if (d.zip) {
    draft.entries = d.zip.entries;
    draft.uncompressedBytes = d.zip.uncompressedBytes;
    if (d.zip.encrypted) draft.signals.add('encrypted');
    if (family === 'archive') draft.summary.push(s.filesInside(d.zip.entries));
  }

  const large = LARGE_BYTES[family ?? ''] ?? (family === 'image' ? Infinity : 100 * MB);
  if (file.size >= large) draft.signals.add('large');
  if (file.size > 1024 * MB) draft.signals.add('veryLarge');
  if (/(^|[._-])(sha(1|256|512)?sums?|md5sums?)$|\.(sha1|sha256|sha512|md5)$/i.test(file.name)) {
    draft.signals.add('checksumListPresent');
  }
  return finish(draft);
}

function finish(draft: Draft): FileFacts {
  const { signals, ...rest } = draft;
  return { ...rest, signals: [...signals] };
}

function decodeWhole(bytes: Uint8Array, encoding: TextEncoding, bom: boolean): string {
  const skip = !bom ? 0 : encoding === 'utf-8' ? 3 : 2;
  return new TextDecoder(encoding).decode(bytes.subarray(skip));
}

/**
 * Detects a file and reads its facts. Rejects only when the file itself
 * cannot be read (the browser's NotReadableError or NotFoundError).
 */
export async function readFacts(file: ByteSource): Promise<FileFacts> {
  const detection = await detectKind(file);
  let whole: string | undefined;
  const sample = detection.text;
  if (sample && !sample.complete && file.size <= MAX_WHOLE_TEXT_BYTES) {
    whole = decodeWhole(await readSlice(file, 0, file.size), sample.encoding, sample.bom);
  }
  return factsFrom(file, detection, whole);
}

/** What the browser measured by loading a media file's metadata. */
export type MediaProbe = {
  durationSec?: number;
  width?: number;
  height?: number;
  failed?: boolean;
};

/** Folds a media probe into facts already read. Returns new facts; the input is not changed. */
export function withMediaProbe(facts: FileFacts, probe: MediaProbe): FileFacts {
  const draft: Draft = { ...facts, signals: new Set(facts.signals), summary: [...facts.summary] };
  if (probe.failed) {
    draft.signals.add('undecodable');
    return finish(draft);
  }
  if (probe.width && probe.height && facts.width === undefined) {
    draft.width = probe.width;
    draft.height = probe.height;
    draft.summary.push(s.dimensions(probe.width, probe.height));
  }
  if (probe.durationSec !== undefined && facts.durationSec === undefined) {
    draft.durationSec = probe.durationSec;
    applyDuration(draft);
  }
  return finish(draft);
}

/** Adds a signal to facts already read (what a probe or the set as a whole revealed). */
export function withSignal(facts: FileFacts, signal: FileSignal): FileFacts {
  return facts.signals.includes(signal) ? facts : { ...facts, signals: [...facts.signals, signal] };
}

/**
 * Groups of items that are the same file, near enough: same size, same first
 * and last bytes. Each group lists item indexes; items without a twin are left out.
 */
export function duplicateGroups(facts: readonly (FileFacts | null)[]): number[][] {
  const groups = new Map<string, number[]>();
  facts.forEach((entry, index) => {
    if (!entry?.fingerprint) return;
    const group = groups.get(entry.fingerprint);
    if (group) group.push(index);
    else groups.set(entry.fingerprint, [index]);
  });
  return [...groups.values()].filter((group) => group.length > 1);
}
