import type * as Fflate from 'fflate';
import { ToolError } from '@/lib/errors';
import { withSuffix } from '@/lib/files';
import { s } from './strings';

export type ExtractedFile = { path: string; data: Uint8Array<ArrayBuffer> };

export type ExtractLimits = {
  /** Files to extract. Folders and skipped clutter do not count. */
  maxFiles: number;
  /** Size of those files once unpacked, in bytes. */
  maxBytes: number;
  /** Everything the archive lists, folders and clutter included. */
  maxEntries?: number;
};

export const DEFAULT_LIMITS = {
  maxFiles: 10_000,
  maxBytes: 2 * 1024 ** 3,
  // Well above maxFiles: Finder alone adds a "__MACOSX" twin for most files it packs.
  maxEntries: 50_000,
} satisfies ExtractLimits;

const LOCAL_HEADER = 0x04034b50;
const DIRECTORY_HEADER = 0x02014b50;
const END_RECORD = 0x06054b50;
const ZIP64_END_RECORD = 0x06064b50;
const ZIP64_LOCATOR = 0x07064b50;
const ZIP64_EXTRA_FIELD = 1;
/** Bytes in a directory header before its name: the least space an entry can take. */
const DIRECTORY_HEADER_SIZE = 46;
const END_RECORD_SIZE = 22;
const UINT32_MAX = 0xffffffff;
const FLAG_ENCRYPTED = 1;
const FLAG_UTF8_NAME = 1 << 11;
const METHOD_STORED = 0;
const METHOD_DEFLATED = 8;

/**
 * The upper half of code page 437, which is what the zip format says a name is
 * written in unless the entry is flagged as UTF-8.
 */
const CP437_HIGH =
  // eslint-disable-next-line toolbox/no-hardcoded-strings -- a character table, not text anyone reads.
  'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0';

/** Throws on bytes that are not UTF-8, where the lenient decoder substitutes U+FFFD. */
const STRICT_UTF8 = new TextDecoder('utf-8', { fatal: true });
const LENIENT_UTF8 = new TextDecoder();

const damaged = (cause?: unknown) =>
  new ToolError(s.thisArchiveCouldNotBe, {
    detail: s.itAppearsToBe,
    cause,
  });

const tooLarge = (reason: string) =>
  new ToolError(s.thisArchiveIsToo, {
    detail: s.extractionStoppedBecause(reason),
  });

/**
 * Cleans an entry path: forward slashes, no leading slash or drive letter, and
 * no "." or ".." segments that could point outside the extraction folder.
 */
export function safeEntryPath(raw: string): string {
  return raw
    .replace(/\\/g, '/')
    .replace(/^[a-zA-Z]:/, '')
    .split('/')
    .filter((segment) => segment && segment !== '.' && segment !== '..')
    .join('/');
}

/** Operating-system metadata that nobody wants extracted. */
export function isClutter(path: string): boolean {
  return (
    /(^|\/)(__MACOSX\/|\.DS_Store$|Thumbs\.db$|desktop\.ini$)/.test(path) ||
    /(^|\/)\._[^/]*$/.test(path)
  );
}

/**
 * Turns the bytes of an entry name into text. macOS and Info-ZIP write UTF-8
 * without setting the flag that says so, so UTF-8 is tried first either way;
 * only bytes that cannot be UTF-8 are read as code page 437.
 */
export function decodeEntryName(bytes: Uint8Array, flaggedUtf8: boolean): string {
  try {
    return STRICT_UTF8.decode(bytes);
  } catch {
    if (flaggedUtf8) return LENIENT_UTF8.decode(bytes);
  }
  let name = '';
  for (const byte of bytes) {
    name += byte < 0x80 ? String.fromCharCode(byte) : CP437_HIGH.charAt(byte - 0x80);
  }
  return name;
}

/** Gives each path it is asked for a name of its own: a.txt, a (2).txt, a (3).txt. */
function pathNumberer(): (path: string) => string {
  const taken = new Set<string>();
  const copies = new Map<string, number>();
  return (path) => {
    let copy = copies.get(path) ?? 1;
    let candidate = path;
    while (taken.has(candidate)) {
      copy += 1;
      const name = path.lastIndexOf('/') + 1;
      candidate = path.slice(0, name) + withSuffix(path.slice(name), ` (${copy})`);
    }
    copies.set(path, copy);
    taken.add(candidate);
    return candidate;
  };
}

type Entry = {
  path: string;
  deflated: boolean;
  /** Where the entry's bytes begin in the archive, after its local header. */
  dataStart: number;
  compressedSize: number;
  originalSize: number;
};

/**
 * Lists the files to extract from the central directory, the index at the end
 * of the archive. Every size, count and offset in it is whatever the file's
 * author chose to write, so all of them are checked here, against the limits
 * and against the bytes that are really there, before anything is unpacked.
 */
function readDirectory(archive: Uint8Array, limits: ExtractLimits): Entry[] {
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  const u16 = (offset: number) => view.getUint16(offset, true);
  const u32 = (offset: number) => view.getUint32(offset, true);
  const u64 = (offset: number) => u32(offset) + u32(offset + 4) * 2 ** 32;

  // The end record is the last thing in the file, apart from an optional comment.
  let end = archive.length - END_RECORD_SIZE;
  const lowest = Math.max(0, end - 0xffff);
  while (end >= lowest && u32(end) !== END_RECORD) end -= 1;
  if (end < lowest) throw damaged();

  let count = u16(end + 10);
  let offset = u32(end + 16);
  if (end >= 20 && u32(end - 20) === ZIP64_LOCATOR) {
    const record = u64(end - 12);
    if (record + 56 <= archive.length && u32(record) === ZIP64_END_RECORD) {
      count = u64(record + 32);
      offset = u64(record + 48);
    }
  }

  // A count the file is too small to hold is a lie, and walking it would mean
  // billions of iterations over entries that are not there.
  if (count > archive.length / DIRECTORY_HEADER_SIZE) throw damaged();
  const maxEntries = limits.maxEntries ?? DEFAULT_LIMITS.maxEntries;
  if (count > maxEntries) throw tooLarge(s.itListsMoreThanEntries(maxEntries));

  const entries: Entry[] = [];
  const numbered = pathNumberer();
  let files = 0;
  let bytes = 0;

  for (let index = 0; index < count; index += 1) {
    if (u32(offset) !== DIRECTORY_HEADER) throw damaged();
    const flags = u16(offset + 8);
    const method = u16(offset + 10);
    let compressedSize = u32(offset + 20);
    let originalSize = u32(offset + 24);
    let headerOffset = u32(offset + 42);
    const nameStart = offset + DIRECTORY_HEADER_SIZE;
    const extraStart = nameStart + u16(offset + 28);
    const extraEnd = extraStart + u16(offset + 30);
    offset = extraEnd + u16(offset + 32);
    if (offset > archive.length) throw damaged();

    // A value too big for 32 bits is written as all ones, and the real one goes
    // in the zip64 extra field: original size, compressed size, header offset,
    // in that order, each present only when needed.
    if (
      originalSize === UINT32_MAX ||
      compressedSize === UINT32_MAX ||
      headerOffset === UINT32_MAX
    ) {
      let field = extraStart;
      while (field + 4 <= extraEnd && u16(field) !== ZIP64_EXTRA_FIELD) field += 4 + u16(field + 2);
      if (field + 4 <= extraEnd) {
        const fieldEnd = Math.min(field + 4 + u16(field + 2), extraEnd);
        let cursor = field + 4;
        const wide = (value: number) => {
          if (value !== UINT32_MAX) return value;
          if (cursor + 8 > fieldEnd) throw damaged();
          cursor += 8;
          return u64(cursor - 8);
        };
        originalSize = wide(originalSize);
        compressedSize = wide(compressedSize);
        headerOffset = wide(headerOffset);
      }
    }

    const name = decodeEntryName(
      archive.subarray(nameStart, extraStart),
      (flags & FLAG_UTF8_NAME) !== 0,
    );
    if (name.endsWith('/') || isClutter(name)) continue;

    files += 1;
    if (files > limits.maxFiles) throw tooLarge(s.itContainsMoreThanFiles(limits.maxFiles));
    bytes += originalSize;
    if (bytes > limits.maxBytes) throw tooLarge(s.itsContentsAreLarger);

    if (u32(headerOffset) !== LOCAL_HEADER) throw damaged();
    if (((flags | u16(headerOffset + 6)) & FLAG_ENCRYPTED) !== 0) {
      throw new ToolError(s.passwordProtected, {
        detail: s.encryptedCannotBeOpened,
      });
    }
    if (method !== METHOD_STORED && method !== METHOD_DEFLATED) {
      throw new ToolError(s.thisArchiveCouldNotBe, {
        detail: s.unsupportedCompression,
      });
    }
    // Stored data is copied out as it is, so the two sizes have to agree for
    // the byte limit above to mean anything.
    if (method === METHOD_STORED && compressedSize !== originalSize) throw damaged();
    const dataStart = headerOffset + 30 + u16(headerOffset + 26) + u16(headerOffset + 28);
    if (dataStart + compressedSize > archive.length) throw damaged();

    const path = safeEntryPath(name);
    if (!path) continue;
    entries.push({
      path: numbered(path),
      deflated: method === METHOD_DEFLATED,
      dataStart,
      compressedSize,
      originalSize,
    });
  }
  return entries;
}

function unpack(
  inflateSync: typeof Fflate.inflateSync,
  archive: Uint8Array,
  entry: Entry,
): Uint8Array<ArrayBuffer> {
  const dataEnd = entry.dataStart + entry.compressedSize;
  // `slice` copies, so the result does not keep the whole archive in memory.
  if (!entry.deflated) return archive.slice(entry.dataStart, dataEnd);
  if (entry.compressedSize === 0 && entry.originalSize === 0) return new Uint8Array(0);

  // One byte more than the directory declares. A buffer of the exact size would
  // silently cut off a stream that holds more; with the spare byte it shows up
  // as a length that does not match.
  const out = new Uint8Array(entry.originalSize + 1);
  let data: Uint8Array;
  try {
    data = inflateSync(archive.subarray(entry.dataStart, dataEnd), { out });
  } catch (cause) {
    throw damaged(cause);
  }
  if (data.length !== entry.originalSize) throw damaged();
  return data as Uint8Array<ArrayBuffer>;
}

/**
 * Unpacks a zip archive in memory, one entry after another. Entries that share
 * a name are numbered rather than overwritten.
 *
 * Everything here is synchronous work on untrusted input, so the tool calls it
 * from a worker (see extract.worker.ts): the page stays responsive and Cancel
 * ends the worker. It deliberately avoids fflate's own `unzip`, which starts a
 * worker per large entry all at once and sends each a copy of the whole archive.
 */
export async function extractZip(
  archive: Uint8Array,
  limits: ExtractLimits = DEFAULT_LIMITS,
): Promise<ExtractedFile[]> {
  if (archive.length < END_RECORD_SIZE || archive[0] !== 0x50 || archive[1] !== 0x4b) {
    throw new ToolError(s.thisIsNotAZip, {
      detail: s.zipFilesBeginWith,
    });
  }

  let entries: Entry[];
  try {
    entries = readDirectory(archive, limits);
  } catch (cause) {
    // A RangeError is a read past the end of the file: something in the archive
    // points outside it.
    throw cause instanceof RangeError ? damaged(cause) : cause;
  }
  if (entries.length === 0) throw new ToolError(s.thisArchiveIsEmpty);

  const { inflateSync } = await import('fflate');
  try {
    return entries
      .map((entry) => ({ path: entry.path, data: unpack(inflateSync, archive, entry) }))
      .sort((a, b) => a.path.localeCompare(b.path));
  } catch (cause) {
    // Reading is over, so a RangeError here is a buffer the browser would not allocate.
    throw cause instanceof RangeError ? tooLarge(s.notEnoughMemory) : cause;
  }
}
