import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

/**
 * The parts of a ZIP archive an APK inspection needs, read in slices: the
 * central directory (the file list), single entries, and the APK Signing
 * Block that sits just before the directory. The archive is never read whole,
 * so an APK of any size opens at once.
 */
export type ReadRange = (offset: number, length: number) => Promise<Uint8Array>;

export type ZipEntry = {
  name: string;
  method: number;
  compressedSize: number;
  size: number;
  localOffset: number;
};

export type ZipDirectory = { entries: ZipEntry[]; directoryOffset: number };

const EOCD = 0x06054b50;
const ZIP64_LOCATOR = 0x07064b50;
const ZIP64_EOCD = 0x06064b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const MAX_COMMENT = 0xffff;
const MAX_DIRECTORY_BYTES = 64 * 1024 * 1024;
const MAX_ENTRIES = 500_000;

const UTF8 = new TextDecoder('utf-8', { fatal: false });

function view(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function u64(v: DataView, at: number): number {
  const value = v.getBigUint64(at, true);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new ToolError(s.notZip);
  return Number(value);
}

export async function readDirectory(read: ReadRange, size: number): Promise<ZipDirectory> {
  if (size < 22) throw new ToolError(s.notZip);
  const tailLength = Math.min(size, 22 + MAX_COMMENT + 20);
  const tailStart = size - tailLength;
  const tail = await read(tailStart, tailLength);
  const tv = view(tail);
  let eocd = -1;
  for (let at = tail.length - 22; at >= 0; at--) {
    if (tv.getUint32(at, true) === EOCD) {
      eocd = at;
      break;
    }
  }
  if (eocd < 0) throw new ToolError(s.notZip);

  let count = tv.getUint16(eocd + 10, true);
  let dirSize = tv.getUint32(eocd + 12, true);
  let dirOffset = tv.getUint32(eocd + 16, true);
  if (
    (count === 0xffff || dirSize === 0xffffffff || dirOffset === 0xffffffff) &&
    eocd >= 20 &&
    tv.getUint32(eocd - 20, true) === ZIP64_LOCATOR
  ) {
    const recordAt = u64(tv, eocd - 20 + 8);
    const record = await read(recordAt, 56);
    const rv = view(record);
    if (record.length < 56 || rv.getUint32(0, true) !== ZIP64_EOCD) throw new ToolError(s.notZip);
    count = u64(rv, 32);
    dirSize = u64(rv, 40);
    dirOffset = u64(rv, 48);
  }
  if (dirSize > MAX_DIRECTORY_BYTES || count > MAX_ENTRIES) throw new ToolError(s.tooManyEntries);
  if (dirOffset + dirSize > size) throw new ToolError(s.notZip);

  const dir = await read(dirOffset, dirSize);
  const dv = view(dir);
  const entries: ZipEntry[] = [];
  let at = 0;
  while (at + 46 <= dir.length && entries.length < count) {
    if (dv.getUint32(at, true) !== CENTRAL) break;
    const method = dv.getUint16(at + 10, true);
    let compressedSize = dv.getUint32(at + 20, true);
    let uncompressed = dv.getUint32(at + 24, true);
    const nameLength = dv.getUint16(at + 28, true);
    const extraLength = dv.getUint16(at + 30, true);
    const commentLength = dv.getUint16(at + 32, true);
    let localOffset = dv.getUint32(at + 42, true);
    const nameEnd = at + 46 + nameLength;
    if (nameEnd > dir.length) break;
    const name = UTF8.decode(dir.subarray(at + 46, nameEnd));

    // ZIP64 sizes and offset live in extra field 0x0001, in this order, when the 32-bit ones are full.
    let extra = nameEnd;
    const extraEnd = Math.min(dir.length, nameEnd + extraLength);
    while (extra + 4 <= extraEnd) {
      const id = dv.getUint16(extra, true);
      const length = dv.getUint16(extra + 2, true);
      if (id === 0x0001) {
        let p = extra + 4;
        const limit = Math.min(extraEnd, p + length);
        if (uncompressed === 0xffffffff && p + 8 <= limit) {
          uncompressed = u64(dv, p);
          p += 8;
        }
        if (compressedSize === 0xffffffff && p + 8 <= limit) {
          compressedSize = u64(dv, p);
          p += 8;
        }
        if (localOffset === 0xffffffff && p + 8 <= limit) localOffset = u64(dv, p);
      }
      extra += 4 + length;
    }
    entries.push({ name, method, compressedSize, size: uncompressed, localOffset });
    at = nameEnd + extraLength + commentLength;
  }
  if (entries.length === 0 && count > 0) throw new ToolError(s.notZip);
  return { entries, directoryOffset: dirOffset };
}

/** One entry's bytes, inflated, never more than its declared size (a zip bomb stops there). */
export async function readEntry(
  read: ReadRange,
  entry: ZipEntry,
  maxSize: number,
): Promise<Uint8Array> {
  if (entry.size > maxSize) throw new ToolError(s.entryTooLarge(entry.name));
  // Even the worst deflate encoder grows data by under an eighth, so a larger
  // compressed size is a damaged or hostile directory: reading it could pull
  // gigabytes of the file into memory.
  if (entry.compressedSize > entry.size + Math.ceil(entry.size / 8) + 1024)
    throw new ToolError(s.badEntry(entry.name));
  const header = await read(entry.localOffset, 30);
  const hv = view(header);
  if (header.length < 30 || hv.getUint32(0, true) !== LOCAL)
    throw new ToolError(s.badEntry(entry.name));
  const dataAt = entry.localOffset + 30 + hv.getUint16(26, true) + hv.getUint16(28, true);
  const data = await read(dataAt, entry.compressedSize);
  if (data.length < entry.compressedSize) throw new ToolError(s.badEntry(entry.name));
  if (entry.method === 0) return data.subarray(0, entry.size);
  if (entry.method !== 8) throw new ToolError(s.unsupportedMethod(entry.name));
  const { inflateSync } = await import('fflate');
  try {
    const out = inflateSync(data, { out: new Uint8Array(entry.size) });
    return out;
  } catch (error) {
    throw new ToolError(s.badEntry(entry.name), { cause: error });
  }
}

const SIG_MAGIC = code`APK Sig Block 42`;

export const SIGNATURE_IDS = {
  v2: 0x7109871a,
  v3: 0xf05368c0,
  v31: 0x1b93ad61,
} as const;

/** IDs of the blocks in the APK Signing Block, or null when the APK has none. */
export async function readSigningBlockIds(
  read: ReadRange,
  directoryOffset: number,
): Promise<number[] | null> {
  if (directoryOffset < 32) return null;
  const footer = await read(directoryOffset - 24, 24);
  if (footer.length < 24 || UTF8.decode(footer.subarray(8, 24)) !== SIG_MAGIC) return null;
  let blockSize: number;
  try {
    blockSize = u64(view(footer), 0);
  } catch {
    return [];
  }
  const start = directoryOffset - blockSize - 8;
  if (blockSize < 24 || start < 0 || blockSize > 64 * 1024 * 1024) return [];
  const block = await read(start + 8, blockSize - 24);
  const bv = view(block);
  const ids: number[] = [];
  let at = 0;
  while (at + 12 <= block.length && ids.length < 64) {
    let length: number;
    try {
      length = u64(bv, at);
    } catch {
      break;
    }
    if (length < 4 || length > block.length - at - 8) break;
    ids.push(bv.getUint32(at + 8, true));
    at += 8 + length;
  }
  return ids;
}
