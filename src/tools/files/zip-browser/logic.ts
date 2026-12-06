import { ToolError } from '@/lib/errors';
import { formatBytes, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import { s } from './strings';

/**
 * Reads `length` bytes starting at `offset`. In the browser this is a slice of
 * the dropped File, so only the parts of the archive that are needed are ever
 * read into memory; in tests it is a slice of an array.
 */
export type ByteReader = (offset: number, length: number) => Promise<Uint8Array>;

export type DosTime = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

export type ZipEntry = {
  /** Position in the central directory, from 0. */
  index: number;
  /** The stored name with backslashes turned into slashes and any trailing slash removed. */
  path: string;
  isFolder: boolean;
  /** Unpacked size in bytes. */
  size: number;
  /** Stored (packed) size in bytes. */
  compressedSize: number;
  /** 0 is stored, 8 is deflate; anything else cannot be previewed. */
  method: number;
  encrypted: boolean;
  crc32: number;
  /** The date and time as recorded, which carries no time zone. Null when it is not a real date. */
  modified: DosTime | null;
  /** Where the entry's local header starts, already corrected for data before the archive. */
  localHeaderOffset: number;
};

export type ZipListing = {
  entries: ZipEntry[];
  comment: string;
  zip64: boolean;
  /** Bytes of other data in front of the archive (a self-extracting stub), or 0. */
  prefixBytes: number;
};

export const LISTING_LIMITS = {
  maxEntries: 100_000,
  maxDirectoryBytes: 64 * 1024 * 1024,
};

export const PREVIEW_LIMITS = {
  /** Largest unpacked entry that is decompressed for a preview. */
  maxBytes: 32 * 1024 * 1024,
  /** Most characters of text put on the page. */
  maxTextChars: 200_000,
  /** Bytes shown as a hex dump for a file that is neither text nor an image. */
  hexBytes: 512,
};

const SIG_EOCD = 0x06054b50;
const SIG_ZIP64_LOCATOR = 0x07064b50;
const SIG_ZIP64_EOCD = 0x06064b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;
const EOCD_SIZE = 22;
const CENTRAL_SIZE = 46;
const LOCAL_SIZE = 30;
const MAX_COMMENT = 0xffff;

function u16(bytes: Uint8Array, at: number): number {
  return (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8);
}

function u32(bytes: Uint8Array, at: number): number {
  return (u16(bytes, at) + u16(bytes, at + 2) * 0x10000) >>> 0;
}

/** A 64-bit little-endian value, exact up to 2^53. */
function u64(bytes: Uint8Array, at: number): number {
  return u32(bytes, at) + u32(bytes, at + 4) * 0x1_0000_0000;
}

/** Code page 437, the encoding ZIP names use when the UTF-8 flag is not set: bytes 0x80 to 0xFF. */
const CP437_HIGH = code`ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0`;

export function decodeCp437(bytes: Uint8Array): string {
  let out = '';
  for (const byte of bytes)
    out += byte < 0x80 ? String.fromCharCode(byte) : CP437_HIGH[byte - 0x80];
  return out;
}

const utf8Strict = new TextDecoder('utf-8', { fatal: true });

/**
 * Names flagged as UTF-8 are decoded as such. Unflagged names are officially
 * code page 437, but many archivers (macOS among them) write UTF-8 without
 * setting the flag, so valid UTF-8 is taken as UTF-8 and only the rest falls
 * back to code page 437.
 */
export function decodeName(bytes: Uint8Array, flaggedUtf8: boolean): string {
  if (flaggedUtf8) return new TextDecoder('utf-8').decode(bytes);
  try {
    return utf8Strict.decode(bytes);
  } catch {
    return decodeCp437(bytes);
  }
}

/** MS-DOS date and time fields, or null when they do not form a real date. */
export function decodeDosTime(time: number, date: number): DosTime | null {
  const year = 1980 + (date >> 9);
  const month = (date >> 5) & 0x0f;
  const day = date & 0x1f;
  const hour = time >> 11;
  const minute = (time >> 5) & 0x3f;
  const second = (time & 0x1f) * 2;
  if (month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59 || second > 59) return null;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > daysInMonth) return null;
  return { year, month, day, hour, minute, second };
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** `2024-03-09 14:05`, the recorded time with no zone attached. */
export function formatDosTime(time: DosTime | null): string {
  if (!time) return s.noDate;
  return `${time.year}-${pad(time.month)}-${pad(time.day)} ${pad(time.hour)}:${pad(time.minute)}`;
}

async function readExactly(
  read: ByteReader,
  offset: number,
  length: number,
  size: number,
): Promise<Uint8Array> {
  if (offset < 0 || length < 0 || offset + length > size) {
    throw new ToolError(s.truncated, { detail: s.truncatedDetail });
  }
  const bytes = await read(offset, length);
  if (bytes.length !== length) throw new ToolError(s.truncated, { detail: s.truncatedDetail });
  return bytes;
}

/**
 * Finds the end-of-central-directory record. It sits in the last 22 bytes
 * plus up to 64 KB of comment; a record whose comment length reaches exactly
 * to the end of the file is preferred, since a comment may itself contain the
 * signature.
 */
function findEocd(tail: Uint8Array): number {
  let fallback = -1;
  for (let at = tail.length - EOCD_SIZE; at >= 0; at--) {
    if (u32(tail, at) !== SIG_EOCD) continue;
    if (at + EOCD_SIZE + u16(tail, at + 20) === tail.length) return at;
    if (fallback < 0) fallback = at;
  }
  return fallback;
}

/**
 * Lists every entry of a ZIP archive by reading only its central directory:
 * the end-of-archive record, then the directory it points to. No entry is
 * decompressed. Handles ZIP64, archive comments, self-extracting stubs and
 * both name encodings. Refuses split archives and directories over the limits.
 */
export async function readZipListing(
  read: ByteReader,
  size: number,
  limits: typeof LISTING_LIMITS = LISTING_LIMITS,
): Promise<ZipListing> {
  if (size < EOCD_SIZE) throw new ToolError(s.notZip, { detail: s.notZipDetail });
  const tailLength = Math.min(size, EOCD_SIZE + MAX_COMMENT);
  const tailStart = size - tailLength;
  const tail = await readExactly(read, tailStart, tailLength, size);
  const at = findEocd(tail);
  if (at < 0) throw new ToolError(s.notZip, { detail: s.notZipDetail });

  const eocdOffset = tailStart + at;
  const disk = u16(tail, at + 4);
  const directoryDisk = u16(tail, at + 6);
  let entriesOnDisk = u16(tail, at + 8);
  let entryCount = u16(tail, at + 10);
  let directorySize = u32(tail, at + 12);
  let directoryOffset = u32(tail, at + 16);
  const commentLength = Math.min(u16(tail, at + 20), tail.length - at - EOCD_SIZE);
  const comment = decodeName(tail.subarray(at + EOCD_SIZE, at + EOCD_SIZE + commentLength), false);

  let zip64 = false;
  // Where the directory should end: just before the record that follows it.
  let directoryEnd = eocdOffset;
  const locatorOffset = eocdOffset - 20;
  if (
    locatorOffset >= 0 &&
    u32(await readExactly(read, locatorOffset, 4, size), 0) === SIG_ZIP64_LOCATOR
  ) {
    const locator = await readExactly(read, locatorOffset, 20, size);
    const recordOffset = u64(locator, 8);
    // The recorded offset is wrong by the size of any stub in front; the record sits just before the locator.
    const record = await findZip64Record(read, size, recordOffset, locatorOffset);
    if (record) {
      zip64 = true;
      directoryEnd = record.at;
      const fields = record.bytes;
      if (u32(fields, 16) !== 0 || u32(fields, 20) !== 0 || u32(locator, 16) > 1) {
        throw new ToolError(s.split, { detail: s.splitDetail });
      }
      entriesOnDisk = u64(fields, 24);
      entryCount = u64(fields, 32);
      directorySize = u64(fields, 40);
      directoryOffset = u64(fields, 48);
    }
  }

  if (!zip64 && (disk !== 0 || directoryDisk !== 0)) {
    throw new ToolError(s.split, { detail: s.splitDetail });
  }
  if (entriesOnDisk !== entryCount) throw new ToolError(s.split, { detail: s.splitDetail });
  if (entryCount > limits.maxEntries) {
    throw new ToolError(s.tooManyEntries(formatNumber(limits.maxEntries)), {
      detail: s.tooManyEntriesDetail,
    });
  }
  if (directorySize > limits.maxDirectoryBytes) {
    throw new ToolError(s.directoryTooLarge(formatBytes(limits.maxDirectoryBytes)));
  }

  // Data in front of the archive moves everything by the same amount.
  let prefixBytes = directoryEnd - directorySize - directoryOffset;
  if (prefixBytes < 0) throw new ToolError(s.truncated, { detail: s.truncatedDetail });
  const directory = await readExactly(read, directoryOffset + prefixBytes, directorySize, size);
  if (entryCount > 0 && u32(directory, 0) !== SIG_CENTRAL) {
    throw new ToolError(s.badDirectory, { detail: s.badDirectoryDetail(1) });
  }
  if (entryCount === 0) prefixBytes = 0;

  const entries = parseDirectory(directory, entryCount, prefixBytes, size);
  return { entries, comment, zip64, prefixBytes };
}

async function findZip64Record(
  read: ByteReader,
  size: number,
  recorded: number,
  locatorOffset: number,
): Promise<{ at: number; bytes: Uint8Array } | null> {
  for (const at of [recorded, locatorOffset - 56]) {
    if (at < 0 || at + 56 > locatorOffset) continue;
    const bytes = await readExactly(read, at, 56, size);
    if (u32(bytes, 0) === SIG_ZIP64_EOCD) return { at, bytes };
  }
  return null;
}

function parseDirectory(
  directory: Uint8Array,
  count: number,
  prefixBytes: number,
  size: number,
): ZipEntry[] {
  const entries: ZipEntry[] = [];
  let at = 0;
  for (let index = 0; index < count; index++) {
    if (at + CENTRAL_SIZE > directory.length || u32(directory, at) !== SIG_CENTRAL) {
      throw new ToolError(s.badDirectory, { detail: s.badDirectoryDetail(index + 1) });
    }
    const flags = u16(directory, at + 8);
    const method = u16(directory, at + 10);
    const time = u16(directory, at + 12);
    const date = u16(directory, at + 14);
    const crc32 = u32(directory, at + 16);
    let compressedSize = u32(directory, at + 20);
    let entrySize = u32(directory, at + 24);
    const nameLength = u16(directory, at + 28);
    const extraLength = u16(directory, at + 30);
    const commentLength = u16(directory, at + 32);
    const externalAttributes = u32(directory, at + 38);
    let localHeaderOffset = u32(directory, at + 42);
    const nameStart = at + CENTRAL_SIZE;
    const extraStart = nameStart + nameLength;
    const next = extraStart + extraLength + commentLength;
    if (next > directory.length) {
      throw new ToolError(s.badDirectory, { detail: s.badDirectoryDetail(index + 1) });
    }

    // ZIP64 sizes and offsets replace only the fields that were saturated, in this order.
    const extra = directory.subarray(extraStart, extraStart + extraLength);
    const zip64 = findExtra(extra, 0x0001);
    if (zip64) {
      let cursor = 0;
      if (entrySize === 0xffffffff && cursor + 8 <= zip64.length) {
        entrySize = u64(zip64, cursor);
        cursor += 8;
      }
      if (compressedSize === 0xffffffff && cursor + 8 <= zip64.length) {
        compressedSize = u64(zip64, cursor);
        cursor += 8;
      }
      if (localHeaderOffset === 0xffffffff && cursor + 8 <= zip64.length) {
        localHeaderOffset = u64(zip64, cursor);
      }
    }

    const raw = decodeName(directory.subarray(nameStart, extraStart), (flags & 0x0800) !== 0);
    const normalised = raw.replace(/\\/g, '/');
    // A trailing slash marks a folder; so does the DOS directory attribute on an empty entry.
    const isFolder =
      normalised.endsWith('/') || (entrySize === 0 && (externalAttributes & 0x10) !== 0);
    const path = normalised.replace(/\/+$/, '');

    entries.push({
      index,
      path,
      isFolder,
      size: entrySize,
      compressedSize,
      method,
      encrypted: (flags & 0x0001) !== 0,
      crc32,
      modified: decodeDosTime(time, date),
      localHeaderOffset: Math.min(localHeaderOffset + prefixBytes, size),
    });
    at = next;
  }
  return entries;
}

function findExtra(extra: Uint8Array, id: number): Uint8Array | null {
  let at = 0;
  while (at + 4 <= extra.length) {
    const fieldId = u16(extra, at);
    const length = u16(extra, at + 2);
    if (fieldId === id) return extra.subarray(at + 4, Math.min(at + 4 + length, extra.length));
    at += 4 + length;
  }
  return null;
}

/** Fraction of space saved by compression, or null when there is nothing to compare. */
export function spaceSaved(size: number, compressedSize: number): number | null {
  if (size <= 0) return null;
  return 1 - compressedSize / size;
}

/** `62%`, or `—` when there is nothing to compare. Negative when compression made it larger. */
export function formatSaved(fraction: number | null): string {
  if (fraction === null) return s.notApplicable;
  return `${Math.round(fraction * 100)}%`;
}

// ---- Tree ------------------------------------------------------------------

export type TreeRow = {
  kind: 'folder' | 'file';
  /** Full path, unique for folders; files with a duplicated path keep their own index. */
  path: string;
  name: string;
  depth: number;
  size: number;
  compressedSize: number;
  /** For folders: the files below it, at any depth. */
  fileCount: number;
  modified: DosTime | null;
  /** The directory entry, for files and explicit folders. */
  entry: ZipEntry | null;
};

type FolderNode = {
  name: string;
  path: string;
  folders: Map<string, FolderNode>;
  files: ZipEntry[];
  entry: ZipEntry | null;
  size: number;
  compressedSize: number;
  fileCount: number;
};

function newFolder(name: string, path: string): FolderNode {
  return {
    name,
    path,
    folders: new Map(),
    files: [],
    entry: null,
    size: 0,
    compressedSize: 0,
    fileCount: 0,
  };
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/**
 * Turns the flat directory into rows of a folder tree, folders before files
 * and each level in natural order (file2 before file10). Folders that exist
 * only as part of a path are created; each folder carries the totals of
 * everything below it.
 */
export function buildTreeRows(entries: readonly ZipEntry[]): TreeRow[] {
  const root = newFolder('', '');
  for (const entry of entries) {
    const parts = entry.path.split('/').filter((part) => part !== '' && part !== '.');
    if (parts.length === 0) continue;
    const folderParts = entry.isFolder ? parts : parts.slice(0, -1);
    let node = root;
    const chain: FolderNode[] = [root];
    for (const [depth, part] of folderParts.entries()) {
      let child = node.folders.get(part);
      if (!child) {
        child = newFolder(part, folderParts.slice(0, depth + 1).join('/'));
        node.folders.set(part, child);
      }
      node = child;
      chain.push(node);
    }
    if (entry.isFolder) {
      node.entry = entry;
      continue;
    }
    node.files.push({ ...entry, path: parts.join('/') });
    for (const folder of chain) {
      folder.size += entry.size;
      folder.compressedSize += entry.compressedSize;
      folder.fileCount += 1;
    }
  }

  const rows: TreeRow[] = [];
  const walk = (node: FolderNode, depth: number) => {
    const folders = [...node.folders.values()].sort((a, b) => collator.compare(a.name, b.name));
    for (const folder of folders) {
      rows.push({
        kind: 'folder',
        path: folder.path,
        name: folder.name,
        depth,
        size: folder.size,
        compressedSize: folder.compressedSize,
        fileCount: folder.fileCount,
        modified: folder.entry?.modified ?? null,
        entry: folder.entry,
      });
      walk(folder, depth + 1);
    }
    const files = [...node.files].sort(
      (a, b) => collator.compare(a.path, b.path) || a.index - b.index,
    );
    for (const file of files) {
      rows.push({
        kind: 'file',
        path: file.path,
        name: file.path.slice(file.path.lastIndexOf('/') + 1),
        depth,
        size: file.size,
        compressedSize: file.compressedSize,
        fileCount: 1,
        modified: file.modified,
        entry: file,
      });
    }
  };
  walk(root, 0);
  return rows;
}

/**
 * Keeps the rows whose path contains the filter (ignoring case), plus the
 * folders that lead to them so that each match keeps its place in the tree.
 */
export function filterRows(rows: readonly TreeRow[], filter: string): TreeRow[] {
  const needle = filter.trim().toLowerCase();
  if (!needle) return [...rows];
  const keep = new Set<string>();
  for (const row of rows) {
    if (!row.path.toLowerCase().includes(needle)) continue;
    const parts = row.path.split('/');
    for (let length = 1; length < parts.length; length++)
      keep.add(parts.slice(0, length).join('/'));
    keep.add(row.path);
  }
  return rows.filter((row) =>
    row.kind === 'folder' ? keep.has(row.path) : row.path.toLowerCase().includes(needle),
  );
}

export type ListingSummary = {
  files: number;
  folders: number;
  size: number;
  compressedSize: number;
  encrypted: number;
  duplicates: number;
};

export function summarise(entries: readonly ZipEntry[], rows: readonly TreeRow[]): ListingSummary {
  const seen = new Set<string>();
  const duplicated = new Set<string>();
  let files = 0;
  let size = 0;
  let compressedSize = 0;
  let encrypted = 0;
  for (const entry of entries) {
    if (entry.encrypted) encrypted += 1;
    if (entry.isFolder) continue;
    files += 1;
    size += entry.size;
    compressedSize += entry.compressedSize;
    if (seen.has(entry.path)) duplicated.add(entry.path);
    seen.add(entry.path);
  }
  const folders = rows.filter((row) => row.kind === 'folder').length;
  return { files, folders, size, compressedSize, encrypted, duplicates: duplicated.size };
}

/** The figures above the tree, with a note for anything that limits what can be previewed. */
export function summaryReadout(
  listing: ZipListing,
  summary: ListingSummary,
  archiveSize: number,
): Readout {
  const sections: Readout['sections'] = [
    {
      kind: 'stats',
      stats: [
        { label: s.files, value: formatNumber(summary.files) },
        { label: s.folders, value: formatNumber(summary.folders) },
        { label: s.unpackedSize, value: formatBytes(summary.size) },
        { label: s.packedSize, value: formatBytes(summary.compressedSize) },
        {
          label: s.spaceSaved,
          value: formatSaved(spaceSaved(summary.size, summary.compressedSize)),
        },
        { label: s.archiveSize, value: formatBytes(archiveSize) },
      ],
    },
  ];
  const rows: { label: string; value: string }[] = [];
  if (listing.comment.trim()) rows.push({ label: s.archiveComment, value: listing.comment });
  if (listing.zip64) rows.push({ label: s.zip64, value: s.yes });
  if (rows.length > 0) sections.push({ kind: 'rows', rows });
  if (summary.encrypted > 0) {
    sections.push({ kind: 'note', tone: 'warn', text: s.encryptedNote(summary.encrypted) });
  }
  if (summary.duplicates > 0) {
    sections.push({ kind: 'note', tone: 'warn', text: s.duplicateNote(summary.duplicates) });
  }
  if (listing.prefixBytes > 0) {
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.prefixNote(formatBytes(listing.prefixBytes)),
    });
  }
  return {
    summary: { tone: 'ok', text: s.summaryLine(summary.files, summary.folders) },
    sections,
  };
}

// ---- Reading one entry -------------------------------------------------------

let crcTable: Uint32Array | null = null;

/** CRC-32 as ZIP uses it (IEEE 802.3, reflected, polynomial 0xEDB88320). */
export function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crcTable[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Input is fed to the inflater in pieces so a stream that unpacks past its declared size is stopped early. */
const INFLATE_CHUNK = 64 * 1024;

/**
 * Reads and unpacks one entry: its local header, then exactly its stored
 * bytes. Refuses encrypted entries, unknown methods and entries larger than
 * the preview limit, and checks the unpacked size and CRC-32 against the
 * directory, so a damaged or hostile entry is reported rather than shown.
 */
export async function readEntry(
  read: ByteReader,
  archiveSize: number,
  entry: ZipEntry,
  options: { maxBytes?: number; signal?: AbortSignal } = {},
): Promise<Uint8Array<ArrayBuffer>> {
  const maxBytes = options.maxBytes ?? PREVIEW_LIMITS.maxBytes;
  if (entry.encrypted) throw new ToolError(s.encrypted);
  if (entry.method !== 0 && entry.method !== 8) {
    throw new ToolError(s.unsupportedMethod(s.methodName(entry.method)));
  }
  if (entry.size > maxBytes) {
    throw new ToolError(s.tooLargeToPreview(formatBytes(entry.size), formatBytes(maxBytes)));
  }
  // Neither method can pack data into more than a sliver over its unpacked size, so a larger
  // packed size is a damaged or hostile directory; refuse it before reading gigabytes.
  if (entry.compressedSize > entry.size + Math.ceil(entry.size / 1024) + 1024) {
    throw new ToolError(s.sizeMismatch);
  }

  const header = await readExactly(read, entry.localHeaderOffset, LOCAL_SIZE, archiveSize).catch(
    () => {
      throw new ToolError(s.badLocalHeader);
    },
  );
  if (u32(header, 0) !== SIG_LOCAL) throw new ToolError(s.badLocalHeader);
  const dataStart = entry.localHeaderOffset + LOCAL_SIZE + u16(header, 26) + u16(header, 28);
  const packed = await readExactly(read, dataStart, entry.compressedSize, archiveSize).catch(() => {
    throw new ToolError(s.badLocalHeader);
  });
  options.signal?.throwIfAborted();

  let data: Uint8Array<ArrayBuffer>;
  if (entry.method === 0) {
    data = new Uint8Array(packed);
  } else {
    const { Inflate } = await import('fflate');
    options.signal?.throwIfAborted();
    const out = new Uint8Array(entry.size);
    let written = 0;
    let overflow = false;
    const inflater = new Inflate((chunk) => {
      if (written + chunk.length > out.length) {
        overflow = true;
        return;
      }
      out.set(chunk, written);
      written += chunk.length;
    });
    try {
      for (let at = 0; at < packed.length && !overflow; at += INFLATE_CHUNK) {
        const end = Math.min(at + INFLATE_CHUNK, packed.length);
        inflater.push(packed.subarray(at, end), end === packed.length);
      }
      if (packed.length === 0) inflater.push(new Uint8Array(0), true);
    } catch {
      throw new ToolError(s.corruptData);
    }
    if (overflow || written !== entry.size) throw new ToolError(s.sizeMismatch);
    data = out;
  }
  if (data.length !== entry.size) throw new ToolError(s.sizeMismatch);
  if (crc32(data) !== entry.crc32) throw new ToolError(s.crcMismatch);
  return data;
}

// ---- Preview ---------------------------------------------------------------

export type Preview =
  | { kind: 'empty' }
  | { kind: 'image'; mime: string }
  | { kind: 'text'; text: string; truncated: boolean; totalChars: number }
  | { kind: 'binary'; hex: string; shownBytes: number };

/** Recognises the raster formats every current browser decodes, by their first bytes. */
export function sniffImage(bytes: Uint8Array): string | null {
  const starts = (...signature: number[]) => signature.every((byte, i) => bytes[i] === byte);
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (starts(0x42, 0x4d) && bytes.length > 26) return 'image/bmp';
  if (
    starts(0x52, 0x49, 0x46, 0x46) &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

/** Offset, sixteen bytes in hexadecimal, and the printable ASCII beside them. */
export function hexDump(bytes: Uint8Array): string {
  const lines: string[] = [];
  for (let at = 0; at < bytes.length; at += 16) {
    const row = bytes.subarray(at, at + 16);
    const hex = [...row].map((byte) => byte.toString(16).padStart(2, '0')).join(' ');
    const ascii = [...row]
      .map((byte) => (byte >= 0x20 && byte < 0x7f ? String.fromCharCode(byte) : '.'))
      .join('');
    lines.push(`${at.toString(16).padStart(8, '0')}  ${hex.padEnd(47)}  ${ascii}`);
  }
  return lines.join('\n');
}

/**
 * Decides how to show an unpacked entry: as an image when its bytes say it
 * is one, as text when it is valid UTF-8 with no NUL bytes, otherwise as a
 * hex dump of its start. SVG is shown as text, never rendered.
 */
export function describePreview(
  bytes: Uint8Array,
  limits: Pick<typeof PREVIEW_LIMITS, 'maxTextChars' | 'hexBytes'> = PREVIEW_LIMITS,
): Preview {
  if (bytes.length === 0) return { kind: 'empty' };
  const mime = sniffImage(bytes);
  if (mime) return { kind: 'image', mime };
  let start = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) start = 3;
  const body = bytes.subarray(start);
  if (!body.includes(0)) {
    try {
      const text = utf8Strict.decode(body);
      const totalChars = text.length;
      if (totalChars <= limits.maxTextChars)
        return { kind: 'text', text, truncated: false, totalChars };
      // Do not cut a surrogate pair in half.
      let cut = limits.maxTextChars;
      const code = text.charCodeAt(cut - 1);
      if (code >= 0xd800 && code <= 0xdbff) cut -= 1;
      return { kind: 'text', text: text.slice(0, cut), truncated: true, totalChars };
    } catch {
      // Not UTF-8: fall through to the hex dump.
    }
  }
  const shown = bytes.subarray(0, limits.hexBytes);
  return { kind: 'binary', hex: hexDump(shown), shownBytes: shown.length };
}

/**
 * A small archive for the sample button: a readme, a CSV, a note in a nested
 * folder and the image passed in (drawn by the page), with fixed dates.
 */
export async function buildSampleArchive(image: Uint8Array | null): Promise<Uint8Array> {
  const { strToU8, zipSync } = await import('fflate');
  const mtime = new Date(2025, 3, 14, 9, 30);
  const files: Record<string, Uint8Array> = {
    'field-notes/README.md': strToU8(s.sampleReadme),
    'field-notes/data/counts.csv': strToU8(s.sampleCsv.repeat(20)),
    'field-notes/notes/to do.txt': strToU8(s.sampleTodo),
  };
  if (image) files['field-notes/photos/meadow.png'] = image;
  return zipSync(files, { mtime, level: 6 });
}

export function bytesReader(bytes: Uint8Array): ByteReader {
  return (offset, length) => Promise.resolve(bytes.subarray(offset, offset + length));
}

export function blobReader(blob: Blob): ByteReader {
  return async (offset, length) =>
    new Uint8Array(await blob.slice(offset, offset + length).arrayBuffer());
}
