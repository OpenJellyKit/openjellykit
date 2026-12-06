import type { IFD } from 'utif';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { s } from './strings';

/** Most pages this tool reads from one file. */
export const MAX_PAGES = 1000;
/** Most pixels in one page, on a browser whose canvas allows more. */
export const MAX_PAGE_PIXELS = 50_000_000;
/** An IFD with more entries than this is not a real one. */
const MAX_ENTRIES = 4096;

/** One page of a TIFF, as its directory describes it. Nothing is decoded yet. */
export type TiffPage = {
  /** 1-based, counting only the pages that are converted or reported (not previews). */
  number: number;
  width: number;
  height: number;
  bits: number[];
  samples: number;
  compression: number;
  photometric: number;
  planar: number;
  predictor: number;
  fillOrder: number;
  sampleFormat: number[];
  extraSamples: number[];
  inkSet: number;
  colorMap: number[] | null;
  tile: { width: number; height: number } | null;
  rowsPerStrip: number;
  offsets: number[];
  counts: number[];
  jpegTables: Uint8Array | null;
  t4Options: number;
  t6Options: number;
  /** How the stored rows are to be turned for display (TIFF Orientation, 1 to 8). */
  orientation: number;
  /** The directory lacks something every page needs, or points outside the file. */
  damaged: boolean;
};

export type Tiff = {
  littleEndian: boolean;
  pages: TiffPage[];
  /** Reduced-resolution previews and transparency masks, which are not pages. */
  previews: number;
  /** The list of pages breaks off (points outside the file, or loops) after the last page read. */
  cut: boolean;
};

type Entry = { type: number; count: number; at: number };

const TYPE_SIZE: Readonly<Record<number, number>> = {
  1: 1,
  2: 1,
  3: 2,
  4: 4,
  5: 8,
  6: 1,
  7: 1,
  8: 2,
  9: 4,
  10: 8,
  11: 4,
  12: 8,
  13: 4,
};

/**
 * Reads the page directories of a TIFF without decoding any pixels. Hostile structure (a page
 * list that loops, entries that point outside the file, absurd counts) is refused here, before
 * any decoder sees it.
 */
export function readTiff(bytes: Uint8Array): Tiff {
  if (bytes.length < 8) throw new ToolError(s.notTiff);
  const a = bytes[0];
  if (!((a === 0x49 && bytes[1] === 0x49) || (a === 0x4d && bytes[1] === 0x4d))) {
    throw new ToolError(s.notTiff);
  }
  const le = a === 0x49;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint16(2, le);
  if (magic === 43) throw new ToolError(s.bigTiff);
  if (magic !== 42) throw new ToolError(s.notTiff);

  const pages: TiffPage[] = [];
  let previews = 0;
  let directories = 0;
  const seen = new Set<number>();
  let offset = view.getUint32(4, le);
  let cut = false;
  while (offset !== 0) {
    const count = offset + 2 <= bytes.length ? view.getUint16(offset, le) : 0;
    if (
      seen.has(offset) ||
      count === 0 ||
      count > MAX_ENTRIES ||
      offset + 2 + count * 12 + 4 > bytes.length
    ) {
      cut = true;
      break;
    }
    seen.add(offset);
    directories += 1;
    if (directories > MAX_PAGES) throw new ToolError(s.tooManyPages(MAX_PAGES));
    const entries = new Map<number, Entry>();
    for (let i = 0; i < count; i += 1) {
      const at = offset + 2 + i * 12;
      const tag = view.getUint16(at, le);
      const type = view.getUint16(at + 2, le);
      const n = view.getUint32(at + 4, le);
      const size = TYPE_SIZE[type];
      if (!size) continue;
      const total = n * size;
      const valueAt = total <= 4 ? at + 8 : view.getUint32(at + 8, le);
      // An entry whose values lie outside the file is kept as "present but unreadable".
      entries.set(tag, {
        type,
        count: n,
        at: valueAt + total <= bytes.length ? valueAt : -1,
      });
    }
    offset = view.getUint32(offset + 2 + count * 12, le);

    const page = readPage(bytes, view, le, entries, pages.length + 1);
    if (page === 'preview') previews += 1;
    else pages.push(page);
  }
  if (directories === 0) throw new ToolError(s.damaged);
  if (pages.length === 0) throw new ToolError(s.noPages);
  return { littleEndian: le, pages, previews, cut };
}

function numbers(view: DataView, le: boolean, entry: Entry | undefined): number[] | null {
  if (!entry || entry.at < 0) return null;
  const out: number[] = [];
  for (let i = 0; i < entry.count; i += 1) {
    if (entry.type === 1) out.push(view.getUint8(entry.at + i));
    else if (entry.type === 3) out.push(view.getUint16(entry.at + i * 2, le));
    else if (entry.type === 4) out.push(view.getUint32(entry.at + i * 4, le));
    else return null;
  }
  return out;
}

function readPage(
  bytes: Uint8Array,
  view: DataView,
  le: boolean,
  entries: Map<number, Entry>,
  number: number,
): TiffPage | 'preview' {
  const one = (tag: number, fallback: number): number => {
    const values = numbers(view, le, entries.get(tag));
    return values?.[0] ?? fallback;
  };
  const subfile = one(254, 0);
  const photometricValues = numbers(view, le, entries.get(262));
  if (subfile & 1 || subfile & 4 || photometricValues?.[0] === 4) return 'preview';

  let damaged = false;
  const width = one(256, 0);
  const height = one(257, 0);
  if (!(width > 0 && height > 0)) damaged = true;

  const bitsGiven = numbers(view, le, entries.get(258)) ?? [1];
  const samples = one(277, bitsGiven.length || 1);
  const bits =
    bitsGiven.length === samples
      ? bitsGiven
      : Array.from({ length: samples }, (_, i) => bitsGiven[i] ?? bitsGiven[0] ?? 1);
  const compression = one(259, 1);
  const photometric = photometricValues?.[0] ?? (samples >= 3 ? 2 : 1);
  const planar = one(284, 1);

  const tileWidth = one(322, 0);
  const tileHeight = one(323, 0);
  const tiled = entries.has(322) || entries.has(323);
  const tile = tiled ? { width: tileWidth, height: tileHeight } : null;
  if (tiled && !(tileWidth > 0 && tileHeight > 0)) damaged = true;
  const rowsGiven = one(278, height);
  const rowsPerStrip = rowsGiven > 0 && rowsGiven < height ? rowsGiven : height;

  const offsets = numbers(view, le, entries.get(tiled ? 324 : 273)) ?? [];
  const countsGiven = numbers(view, le, entries.get(tiled ? 325 : 279));
  let counts = countsGiven && countsGiven.length > 0 ? countsGiven : null;
  const planes = planar === 2 ? samples : 1;
  const chunks =
    damaged || (tiled && !(tileWidth > 0 && tileHeight > 0))
      ? 0
      : tile
        ? Math.ceil(width / tile.width) * Math.ceil(height / tile.height) * planes
        : Math.ceil(height / rowsPerStrip) * planes;
  if (!counts && compression === 1 && !tiled && planes === 1 && offsets.length === chunks) {
    // Byte counts are required, but old writers left them out of uncompressed files.
    const rowBytes = Math.ceil((width * bits.reduce((sum, b) => sum + b, 0)) / 8);
    counts = offsets.map((_, i) => Math.min(rowsPerStrip, height - i * rowsPerStrip) * rowBytes);
  }
  if (!counts || offsets.length < chunks || counts.length < offsets.length) damaged = true;
  else {
    for (let i = 0; i < chunks; i += 1) {
      const start = offsets[i] ?? 0;
      const length = counts[i] ?? 0;
      if (length === 0 || start + length > bytes.length) damaged = true;
    }
  }

  const tables = entries.get(347);
  const jpegTables =
    tables && tables.at >= 0 && (tables.type === 7 || tables.type === 1)
      ? bytes.subarray(tables.at, tables.at + tables.count)
      : null;

  return {
    number,
    width,
    height,
    bits,
    samples,
    compression,
    photometric,
    planar,
    predictor: one(317, 1),
    fillOrder: one(266, 1),
    sampleFormat: numbers(view, le, entries.get(339)) ?? [1],
    extraSamples: numbers(view, le, entries.get(338)) ?? [],
    inkSet: one(332, 1),
    colorMap: numbers(view, le, entries.get(320)),
    tile,
    rowsPerStrip,
    offsets,
    counts: counts ?? [],
    jpegTables,
    t4Options: one(292, 0),
    t6Options: one(293, 0),
    orientation: one(274, 1),
    damaged,
  };
}

const LZW = 5;
const JPEG = 7;
const DEFLATE = 8;
const DEFLATE_OLD = 32946;
const PACKBITS = 32773;
const CCITT_T4 = 3;
const CCITT_T6 = 4;

const COMPRESSION_NAMES: Readonly<Record<number, string>> = {
  2: s.compressionRle,
  6: s.compressionOldJpeg,
  32766: s.compressionNext,
  32809: s.compressionThunder,
  34661: s.compressionJbig,
  34712: s.compressionJpeg2000,
  34887: s.compressionLerc,
  34925: s.compressionLzma,
  50000: s.compressionZstd,
  50001: s.compressionWebp,
  50002: s.compressionJpegXl,
  52546: s.compressionJpegXl,
};

const COLOR_NAMES: Readonly<Record<number, string>> = {
  8: s.colorLab,
  9: s.colorLab,
  10: s.colorLab,
  32803: s.colorRaw,
  34892: s.colorRaw,
  32844: s.colorLogLuv,
  32845: s.colorLogLuv,
};

/** Whether an extra sample is an alpha channel (associated or not), per the ExtraSamples tag. */
function hasAlpha(page: TiffPage, colorChannels: number): boolean {
  if (page.samples <= colorChannels) return false;
  const kind = page.extraSamples[0];
  return kind === 1 || kind === 2;
}

/**
 * Why a page cannot be converted, as the end of a sentence, or null when it can. Decided from the
 * directory alone, so it is known before anything is decoded.
 */
export function pageProblem(page: TiffPage, maxPixels: number): string | null {
  if (page.damaged) return s.reasonDamaged;
  const { compression: c, photometric: p, samples } = page;
  const known = [1, LZW, JPEG, DEFLATE, DEFLATE_OLD, PACKBITS, CCITT_T4, CCITT_T6].includes(c);
  if (!known) {
    const name = COMPRESSION_NAMES[c];
    return name ? s.reasonCompression(name) : s.reasonUnknownCompression(c);
  }
  if (page.sampleFormat.includes(3)) return s.reasonFloat;
  if (page.sampleFormat.includes(2)) return s.reasonSigned;
  if (page.planar === 2 && samples > 1) return s.reasonPlanar;
  const depth = page.bits[0] ?? 1;
  if (page.bits.some((b) => b !== depth)) return s.reasonDepth(page.bits.join('/'));

  const color = COLOR_NAMES[p];
  if (color) return s.reasonColor(color);
  if (p === 0 || p === 1) {
    if (samples > 2) return s.reasonChannels(samples);
    if (![1, 2, 4, 8, 16].includes(depth) || (samples === 2 && depth < 8)) {
      return s.reasonDepth(String(depth));
    }
  } else if (p === 2 || (p === 6 && c === JPEG)) {
    if (samples < 3) return s.reasonChannels(samples);
    if (depth !== 8 && depth !== 16) return s.reasonDepth(String(depth));
  } else if (p === 6) {
    return s.reasonColor(s.colorYcbcr);
  } else if (p === 3) {
    if (samples !== 1) return s.reasonChannels(samples);
    if (![1, 2, 4, 8].includes(depth)) return s.reasonDepth(String(depth));
    if (!page.colorMap || page.colorMap.length < 3 * 2 ** depth) return s.reasonDamaged;
  } else if (p === 5) {
    if (page.inkSet !== 1 || samples < 4) return s.reasonColor(s.colorInks);
    if (depth !== 8 && depth !== 16) return s.reasonDepth(String(depth));
  } else {
    return s.reasonColor(s.colorUnknown(p));
  }
  if ((c === CCITT_T4 || c === CCITT_T6) && (depth !== 1 || samples !== 1)) return s.reasonDamaged;
  if (c === JPEG && depth !== 8) return s.reasonDepth(String(depth));
  if (page.predictor !== 1 && (page.predictor !== 2 || depth < 8)) return s.reasonPredictor;

  if (page.width * page.height > maxPixels) {
    return s.reasonTooLarge(page.width, page.height, maxPixels / 1_000_000);
  }
  return null;
}

export type Plan = {
  convertible: TiffPage[];
  skipped: { page: number; reason: string }[];
};

/** Which pages will be converted and why the others will not. Throws when none can be. */
export function planPages(tiff: Tiff, maxPixels: number): Plan {
  const convertible: TiffPage[] = [];
  const skipped: Plan['skipped'] = [];
  for (const page of tiff.pages) {
    const reason = pageProblem(page, maxPixels);
    if (reason) skipped.push({ page: page.number, reason });
    else convertible.push(page);
  }
  if (convertible.length === 0) {
    throw new ToolError(s.nothingConvertible(skipped[0]?.reason ?? s.reasonDamaged));
  }
  return { convertible, skipped };
}

/** What the file holds, said beside it before converting: size or page count, then any trouble. */
export function summarize(tiff: Tiff, maxPixels: number): string {
  const first = tiff.pages[0];
  const lead =
    tiff.pages.length === 1 && first
      ? s.summaryOne(outputSize(first).width, outputSize(first).height)
      : s.summaryMany(tiff.pages.length);
  const parts: string[] = [];
  const problems = tiff.pages
    .map((page) => ({ page: page.number, reason: pageProblem(page, maxPixels) }))
    .filter((entry): entry is { page: number; reason: string } => entry.reason !== null);
  if (problems.length > 0 && problems.length < tiff.pages.length) {
    for (const problem of problems.slice(0, 3)) {
      parts.push(s.pageSkipped(problem.page, problem.reason));
    }
    if (problems.length > 3) parts.push(s.morePagesSkipped(problems.length - 3));
  } else if (problems[0]) {
    parts.push(s.nothingConvertible(problems[0].reason));
  }
  if (tiff.cut) parts.push(s.listCut(tiff.pages.length));
  if (tiff.previews > 0) parts.push(s.previewsSkipped(tiff.previews));
  return parts.length > 0 ? s.summaryWithNotes(lead, parts.join(' ')) : lead;
}

/** "scan.tif" page 3 of 12 as PNG: "scan-page-03.png"; a single page keeps the plain name. */
export function pageName(fileName: string, page: number, total: number, extension: string): string {
  const base = baseName(fileName) || 'image';
  if (total <= 1) return `${base}.${extension}`;
  const digits = String(total).length;
  return `${base}-page-${String(page).padStart(digits, '0')}.${extension}`;
}

/* ------------------------------------------------------------------------ */
/* Decoding.                                                                */
/* ------------------------------------------------------------------------ */

function damagedPage(page: TiffPage): ToolError {
  return new ToolError(s.pageFailed(page.number));
}

/** TIFF LZW (most significant bit first, early change), stopping at `size` bytes or the data's end. */
export function lzwDecode(data: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size);
  const prefix = new Int16Array(4096);
  const suffix = new Uint8Array(4096);
  const lengths = new Uint16Array(4096);
  for (let i = 0; i < 256; i += 1) {
    suffix[i] = i;
    lengths[i] = 1;
    prefix[i] = -1;
  }
  const totalBits = data.length * 8;
  let bit = 0;
  let width = 9;
  let next = 258;
  let previous = -1;
  let written = 0;

  const read = (): number => {
    let code = 0;
    for (let i = 0; i < width; i += 1) {
      code = (code << 1) | (((data[(bit + i) >> 3] ?? 0) >> (7 - ((bit + i) & 7))) & 1);
    }
    bit += width;
    return code;
  };
  const first = (code: number): number => {
    let c = code;
    while ((prefix[c] ?? -1) >= 0) c = prefix[c] ?? -1;
    return suffix[c] ?? 0;
  };
  const emit = (code: number): void => {
    const length = lengths[code] ?? 0;
    let c = code;
    for (let i = length - 1; i >= 0; i -= 1) {
      const at = written + i;
      if (at < size) out[at] = suffix[c] ?? 0;
      c = prefix[c] ?? -1;
    }
    written += length;
  };
  const add = (head: number, tail: number): void => {
    if (next >= 4096) return;
    prefix[next] = head;
    suffix[next] = tail;
    lengths[next] = (lengths[head] ?? 0) + 1;
    next += 1;
    if (next === (1 << width) - 1 && width < 12) width += 1;
  };

  while (written < size && bit + width <= totalBits) {
    const code = read();
    if (code === 257) break;
    if (code === 256) {
      width = 9;
      next = 258;
      previous = -1;
      continue;
    }
    if (previous < 0) {
      if (code > 255) throw new Error('lzw');
      emit(code);
    } else if (code < next) {
      emit(code);
      add(previous, first(code));
    } else if (code === next) {
      add(previous, first(previous));
      emit(code);
    } else {
      throw new Error('lzw');
    }
    previous = code;
  }
  if (written < size) throw new Error('lzw');
  return out;
}

/** PackBits, stopping at `size` bytes. */
export function packBitsDecode(data: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size);
  let i = 0;
  let written = 0;
  while (written < size && i < data.length) {
    const n = data[i] ?? 0;
    i += 1;
    if (n < 128) {
      const run = Math.min(n + 1, data.length - i, size - written);
      out.set(data.subarray(i, i + run), written);
      written += run;
      i += n + 1;
    } else if (n > 128) {
      const run = Math.min(257 - n, size - written);
      out.fill(data[i] ?? 0, written, written + run);
      written += run;
      i += 1;
    }
  }
  if (written < size) throw new Error('packbits');
  return out;
}

function reverseBits(data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i += 1) {
    let b = data[i] ?? 0;
    b = ((b & 0xf0) >> 4) | ((b & 0x0f) << 4);
    b = ((b & 0xcc) >> 2) | ((b & 0x33) << 2);
    b = ((b & 0xaa) >> 1) | ((b & 0x55) << 1);
    out[i] = b;
  }
  return out;
}

/** The decoded bytes of one strip or tile, exactly `size` long. */
async function decompress(
  page: TiffPage,
  chunk: Uint8Array,
  width: number,
  rows: number,
  size: number,
): Promise<Uint8Array> {
  const c = page.compression;
  if (c === CCITT_T4 || c === CCITT_T6 || c === JPEG)
    return viaUtif(page, chunk, width, rows, size);
  const data = page.fillOrder === 2 ? reverseBits(chunk) : chunk;
  if (c === 1) {
    if (data.length < size) throw new Error('short');
    return data.subarray(0, size);
  }
  if (c === LZW) return lzwDecode(data, size);
  if (c === PACKBITS) return packBitsDecode(data, size);
  // Deflate, under either of its two codes.
  const { unzlibSync } = await import('fflate');
  const out = unzlibSync(data, { out: new Uint8Array(size) });
  if (out.length < size) throw new Error('deflate');
  return out.subarray(0, size);
}

/** CCITT fax and JPEG strips, through utif, given only the chunk so it cannot read past it. */
async function viaUtif(
  page: TiffPage,
  chunk: Uint8Array,
  width: number,
  rows: number,
  size: number,
): Promise<Uint8Array> {
  const { default: UTIF } = await import('utif');
  const buffer = new ArrayBuffer(chunk.length);
  new Uint8Array(buffer).set(chunk);
  const ifd: IFD = {
    data: new Uint8Array(0),
    width,
    height: rows,
    t256: [width],
    t257: [rows],
    t258: page.bits,
    t259: [page.compression],
    t262: [page.photometric],
    t266: [page.fillOrder],
    t273: [0],
    t277: [page.samples],
    t278: [rows],
    t279: [chunk.length],
    t292: [page.t4Options],
    t293: [page.t6Options],
  };
  if (page.jpegTables) ifd.t347 = page.jpegTables;
  if (page.compression === CCITT_T4) {
    // utif guesses from the first line whether lines carry a 1D/2D tag bit, and keeps the guess
    // between files. The T4Options tag says it; set it for this strip.
    const g3 = (UTIF.decode as unknown as { _decodeG3?: { allow2D?: boolean | null } })._decodeG3;
    if (g3) g3.allow2D = (page.t4Options & 1) === 1;
  }
  // The JPEG data of an RGB page holds RGB. libtiff writes it with no marker saying so, and utif's
  // decoder then guesses YCbCr and converts the colours. Its colour-transform switch is the field
  // `B` (-1: guess, 0: never); set it for this page only.
  const holder = UTIF as unknown as { JpegDecoder: new () => { B: number } };
  const Decoder = holder.JpegDecoder;
  if (page.compression === JPEG && page.photometric === 2) {
    holder.JpegDecoder = class extends Decoder {
      constructor() {
        super();
        this.B = 0;
      }
    };
  }
  try {
    UTIF.decodeImage(buffer, ifd);
  } finally {
    holder.JpegDecoder = Decoder;
  }
  const data = ifd.data;
  if (!(data instanceof Uint8Array) || data.length < size) throw new Error('utif');
  return data.subarray(0, size);
}

/**
 * Decodes one page into rows of samples, `rowBytes` each, with 16-bit samples little-endian and
 * the horizontal predictor undone. Strips and tiles alike are decoded one at a time.
 */
export async function decodePage(
  bytes: Uint8Array,
  page: TiffPage,
  littleEndian: boolean,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const bitsPerPixel = page.bits.reduce((sum, b) => sum + b, 0);
  const rowBytes = Math.ceil((page.width * bitsPerPixel) / 8);
  const out = new Uint8Array(rowBytes * page.height);
  const chunkWidth = page.tile ? page.tile.width : page.width;
  const chunkHeight = page.tile ? page.tile.height : page.rowsPerStrip;
  const chunkRowBytes = Math.ceil((chunkWidth * bitsPerPixel) / 8);
  const across = page.tile ? Math.ceil(page.width / chunkWidth) : 1;
  const chunks = page.tile
    ? across * Math.ceil(page.height / chunkHeight)
    : Math.ceil(page.height / chunkHeight);
  const depth = page.bits[0] ?? 8;
  // JPEG data decodes to 8-bit RGB or grey whatever the colour model says.
  const samples = page.compression === JPEG && page.photometric === 6 ? 3 : page.samples;

  for (let i = 0; i < chunks; i += 1) {
    signal?.throwIfAborted();
    const x0 = page.tile ? (i % across) * chunkWidth : 0;
    const y0 = page.tile ? Math.floor(i / across) * chunkHeight : i * chunkHeight;
    const rows = page.tile ? chunkHeight : Math.min(chunkHeight, page.height - y0);
    const start = page.offsets[i] ?? 0;
    const chunk = bytes.subarray(start, start + (page.counts[i] ?? 0));
    let data: Uint8Array;
    try {
      data = await decompress(page, chunk, chunkWidth, rows, rows * chunkRowBytes);
    } catch {
      throw damagedPage(page);
    }
    if (depth === 16 && !littleEndian && page.compression !== JPEG) data = swap16(data);
    if (page.predictor === 2) undoPredictor(data, chunkRowBytes, rows, samples, depth);
    // Place the chunk, clipping a tile at the right and bottom edges.
    const copyBytes = Math.min(chunkRowBytes, rowBytes - Math.ceil((x0 * bitsPerPixel) / 8));
    const xByte = Math.ceil((x0 * bitsPerPixel) / 8);
    const lastRow = Math.min(rows, page.height - y0);
    for (let r = 0; r < lastRow; r += 1) {
      out.set(
        data.subarray(r * chunkRowBytes, r * chunkRowBytes + copyBytes),
        (y0 + r) * rowBytes + xByte,
      );
    }
  }
  return out;
}

function swap16(data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length);
  for (let i = 0; i + 1 < data.length; i += 2) {
    out[i] = data[i + 1] ?? 0;
    out[i + 1] = data[i] ?? 0;
  }
  return out;
}

/** Horizontal differencing (predictor 2): each sample was stored as the change from its left neighbour. */
function undoPredictor(
  data: Uint8Array,
  rowBytes: number,
  rows: number,
  samples: number,
  depth: number,
): void {
  if (depth === 16) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const stride = samples * 2;
    for (let r = 0; r < rows; r += 1) {
      const row = r * rowBytes;
      for (let i = stride; i + 1 < rowBytes; i += 2) {
        const value = view.getUint16(row + i, true) + view.getUint16(row + i - stride, true);
        view.setUint16(row + i, value & 0xffff, true);
      }
    }
    return;
  }
  for (let r = 0; r < rows; r += 1) {
    const row = r * rowBytes;
    for (let i = samples; i < rowBytes; i += 1) {
      data[row + i] = ((data[row + i] ?? 0) + (data[row + i - samples] ?? 0)) & 0xff;
    }
  }
}

/**
 * Turns decoded rows into 8-bit RGBA. 16-bit samples keep their top eight bits (rounded), CMYK
 * is converted with the plain formula (no colour profile), and associated alpha is undone.
 */
export function toRgba(page: TiffPage, data: Uint8Array): Uint8ClampedArray<ArrayBuffer> {
  const { width, height, photometric: p } = page;
  const depth = page.bits[0] ?? 8;
  const jpegColor = page.compression === JPEG && page.photometric === 6;
  const samples = jpegColor ? 3 : page.samples;
  const rowBytes = Math.ceil((width * depth * samples) / 8);
  const rgba = new Uint8ClampedArray(width * height * 4);
  const max = 2 ** depth - 1;

  const sample = (row: number, index: number): number => {
    if (depth === 8) return data[row + index] ?? 0;
    if (depth === 16) {
      const at = row + index * 2;
      return Math.round((((data[at + 1] ?? 0) << 8) | (data[at] ?? 0)) / 257);
    }
    const bitAt = index * depth;
    const byte = data[row + (bitAt >> 3)] ?? 0;
    const value = (byte >> (8 - depth - (bitAt & 7))) & max;
    return Math.round((value * 255) / max);
  };
  const raw = (row: number, index: number): number => {
    const bitAt = index * depth;
    const byte = data[row + (bitAt >> 3)] ?? 0;
    return depth === 8 ? byte : (byte >> (8 - depth - (bitAt & 7))) & max;
  };

  const alpha =
    !jpegColor && hasAlpha(page, p === 0 || p === 1 ? 1 : p === 5 ? 4 : p === 3 ? 1 : 3) && p !== 3;
  const associated = alpha && page.extraSamples[0] === 1;

  for (let y = 0; y < height; y += 1) {
    const row = y * rowBytes;
    for (let x = 0; x < width; x += 1) {
      const o = (y * width + x) * 4;
      const first = x * samples;
      let r: number;
      let g: number;
      let b: number;
      let a = 255;
      if (p === 0 || p === 1) {
        const v = sample(row, first);
        r = g = b = p === 0 ? 255 - v : v;
        if (alpha) a = sample(row, first + 1);
      } else if (p === 3) {
        const index = raw(row, x);
        const map = page.colorMap ?? [];
        const entries = 2 ** depth;
        r = Math.round((map[index] ?? 0) / 257);
        g = Math.round((map[entries + index] ?? 0) / 257);
        b = Math.round((map[2 * entries + index] ?? 0) / 257);
      } else if (p === 5) {
        const k = 255 - sample(row, first + 3);
        r = Math.round(((255 - sample(row, first)) * k) / 255);
        g = Math.round(((255 - sample(row, first + 1)) * k) / 255);
        b = Math.round(((255 - sample(row, first + 2)) * k) / 255);
        if (alpha) a = sample(row, first + 4);
      } else {
        r = sample(row, first);
        g = sample(row, first + 1);
        b = sample(row, first + 2);
        if (alpha) a = sample(row, first + 3);
      }
      if (associated && a > 0 && a < 255) {
        r = (r * 255) / a;
        g = (g * 255) / a;
        b = (b * 255) / a;
      }
      rgba[o] = r;
      rgba[o + 1] = g;
      rgba[o + 2] = b;
      rgba[o + 3] = a;
    }
  }
  return rgba;
}

/** Composites RGBA onto white in place, for formats with no transparency. */
export function flattenOnWhite(rgba: Uint8ClampedArray): void {
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3] ?? 255;
    if (a === 255) continue;
    const keep = a / 255;
    rgba[i] = (rgba[i] ?? 0) * keep + 255 * (1 - keep);
    rgba[i + 1] = (rgba[i + 1] ?? 0) * keep + 255 * (1 - keep);
    rgba[i + 2] = (rgba[i + 2] ?? 0) * keep + 255 * (1 - keep);
    rgba[i + 3] = 255;
  }
}

/** A page's size as it is shown: orientations 5 to 8 turn it a quarter, swapping the sides. */
export function outputSize(page: TiffPage): { width: number; height: number } {
  return page.orientation >= 5 && page.orientation <= 8
    ? { width: page.height, height: page.width }
    : { width: page.width, height: page.height };
}

/** Rearranges stored pixels into the order they are shown in, per the Orientation tag. */
function orient(
  page: TiffPage,
  rgba: Uint8ClampedArray<ArrayBuffer>,
): Uint8ClampedArray<ArrayBuffer> {
  const o = page.orientation;
  if (!(o >= 2 && o <= 8)) return rgba;
  const { width: w, height: h } = page;
  const shown = outputSize(page);
  const pixels = new Uint32Array(rgba.buffer, rgba.byteOffset, w * h);
  const out = new Uint8ClampedArray(rgba.length);
  const target = new Uint32Array(out.buffer);
  for (let y = 0; y < shown.height; y += 1) {
    for (let x = 0; x < shown.width; x += 1) {
      // The stored column and row that this shown pixel comes from.
      let sx = x;
      let sy = y;
      if (o === 2) sx = w - 1 - x;
      else if (o === 3) [sx, sy] = [w - 1 - x, h - 1 - y];
      else if (o === 4) sy = h - 1 - y;
      else if (o === 5) [sx, sy] = [y, x];
      else if (o === 6) [sx, sy] = [y, h - 1 - x];
      else if (o === 7) [sx, sy] = [w - 1 - y, h - 1 - x];
      else [sx, sy] = [w - 1 - y, x];
      target[y * shown.width + x] = pixels[sy * w + sx] ?? 0;
    }
  }
  return out;
}

export type DecodedPage = {
  number: number;
  width: number;
  height: number;
  rgba: Uint8ClampedArray<ArrayBuffer>;
};
/** A page that failed while decoding, with the sentence that says why. */
export type PageFailure = { number: number; reason: string };

/**
 * Decodes the listed pages in turn and hands each to `onPage`, waiting for it to be taken before
 * decoding the next, so only one page's pixels are in memory at a time. A page that fails is
 * handed on as a failure and the next page is tried: one bad page does not cost the others.
 */
export async function decodePages(
  bytes: Uint8Array,
  numbers: number[],
  opaque: boolean,
  onPage: (result: DecodedPage | PageFailure) => Promise<void>,
): Promise<void> {
  const tiff = readTiff(bytes);
  for (const number of numbers) {
    const page = tiff.pages.find((p) => p.number === number);
    if (!page) continue;
    let rgba: Uint8ClampedArray<ArrayBuffer>;
    try {
      rgba = await pageRgba(bytes, tiff, page, opaque);
    } catch (error) {
      const reason =
        error instanceof ToolError
          ? error.message
          : error instanceof RangeError
            ? s.pageNoMemory(number)
            : s.pageFailed(number);
      await onPage({ number, reason });
      continue;
    }
    await onPage({ number, ...outputSize(page), rgba });
  }
}

/** The text file saved beside the pages when some failed while decoding. */
export function failureNote(fileName: string, reasons: string[]): { name: string; text: string } {
  return {
    name: s.failureNoteName(baseName(fileName) || 'image'),
    text: s.failureNote(fileName, reasons),
  };
}

/** Reads, decodes and converts one page, turned the way it is shown, ready for a canvas. */
export async function pageRgba(
  bytes: Uint8Array,
  tiff: Tiff,
  page: TiffPage,
  opaque: boolean,
  signal?: AbortSignal,
): Promise<Uint8ClampedArray<ArrayBuffer>> {
  const data = await decodePage(bytes, page, tiff.littleEndian, signal);
  const rgba = toRgba(page, data);
  if (opaque) flattenOnWhite(rgba);
  return orient(page, rgba);
}
