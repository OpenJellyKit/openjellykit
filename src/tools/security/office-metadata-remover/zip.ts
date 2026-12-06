/**
 * Just enough of the zip format to rewrite a few entries of an archive and copy
 * every other entry byte for byte. Unchanged entries are never decompressed, so
 * images and embedded files keep their exact bytes and a large document is
 * cleaned in a fraction of the time a full unzip and re-zip would take.
 *
 * Errors are thrown as ZipFault with a code; the caller turns them into
 * messages for the person.
 */

export type ZipFaultCode = 'notZip' | 'damaged' | 'zip64' | 'encrypted' | 'tooLarge';

export class ZipFault extends Error {
  constructor(readonly code: ZipFaultCode) {
    super(code);
    this.name = 'ZipFault';
  }
}

export type ZipEntry = {
  name: string;
  nameBytes: Uint8Array;
  versionMadeBy: number;
  versionNeeded: number;
  flags: number;
  method: number;
  time: number;
  date: number;
  crc: number;
  compressedSize: number;
  size: number;
  internalAttributes: number;
  externalAttributes: number;
  /** Where the compressed data starts in the archive. */
  dataStart: number;
};

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const END_SIZE = 22;
const MAX_ENTRIES = 50_000;

function view(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function findEnd(dv: DataView): number {
  const stop = Math.max(0, dv.byteLength - END_SIZE - 0xffff);
  for (let at = dv.byteLength - END_SIZE; at >= stop; at--) {
    if (dv.getUint32(at, true) === END) return at;
  }
  return -1;
}

/** Reads the central directory. Every offset and size is checked against the file. */
export function readEntries(bytes: Uint8Array): ZipEntry[] {
  if (bytes.length < END_SIZE || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new ZipFault('notZip');
  }
  const dv = view(bytes);
  const end = findEnd(dv);
  if (end < 0) throw new ZipFault('damaged');
  const count = dv.getUint16(end + 10, true);
  const directorySize = dv.getUint32(end + 12, true);
  const directoryOffset = dv.getUint32(end + 16, true);
  if (count === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff) {
    throw new ZipFault('zip64');
  }
  if (count > MAX_ENTRIES) throw new ZipFault('tooLarge');
  if (directoryOffset + directorySize > end) throw new ZipFault('damaged');

  const decoder = new TextDecoder();
  const entries: ZipEntry[] = [];
  let at = directoryOffset;
  for (let i = 0; i < count; i++) {
    if (at + 46 > end || dv.getUint32(at, true) !== CENTRAL) throw new ZipFault('damaged');
    const nameLength = dv.getUint16(at + 28, true);
    const extraLength = dv.getUint16(at + 30, true);
    const commentLength = dv.getUint16(at + 32, true);
    const flags = dv.getUint16(at + 8, true);
    const compressedSize = dv.getUint32(at + 20, true);
    const size = dv.getUint32(at + 24, true);
    const localOffset = dv.getUint32(at + 42, true);
    if (compressedSize === 0xffffffff || size === 0xffffffff || localOffset === 0xffffffff) {
      throw new ZipFault('zip64');
    }
    if (flags & 0x1) throw new ZipFault('encrypted');
    const nameStart = at + 46;
    if (nameStart + nameLength > end) throw new ZipFault('damaged');
    const nameBytes = bytes.slice(nameStart, nameStart + nameLength);

    if (localOffset + 30 > bytes.length || dv.getUint32(localOffset, true) !== LOCAL) {
      throw new ZipFault('damaged');
    }
    const dataStart =
      localOffset +
      30 +
      dv.getUint16(localOffset + 26, true) +
      dv.getUint16(localOffset + 28, true);
    if (dataStart + compressedSize > bytes.length) throw new ZipFault('damaged');

    entries.push({
      name: decoder.decode(nameBytes),
      nameBytes,
      versionMadeBy: dv.getUint16(at + 4, true),
      versionNeeded: dv.getUint16(at + 6, true),
      flags,
      method: dv.getUint16(at + 10, true),
      time: dv.getUint16(at + 12, true),
      date: dv.getUint16(at + 14, true),
      crc: dv.getUint32(at + 16, true),
      compressedSize,
      size,
      internalAttributes: dv.getUint16(at + 36, true),
      externalAttributes: dv.getUint32(at + 38, true),
      dataStart,
    });
    at = nameStart + nameLength + extraLength + commentLength;
  }
  return entries;
}

let crcTable: Uint32Array | null = null;

/** CRC-32 (IEEE 802.3), as zip records it. */
export function crc32(data: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = (crcTable[(crc ^ (data[i] ?? 0)) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** An entry to write: either the original compressed bytes, or new content to deflate. */
export type OutEntry = {
  entry: ZipEntry;
  /** New uncompressed content, already deflated into `compressed`. */
  replaced?: { compressed: Uint8Array; crc: number; size: number };
};

/** DOS date for 1 January 1980, the earliest a zip can record, with time 00:00. */
export const DOS_EPOCH_DATE = (0 << 9) | (1 << 5) | 1;

/**
 * Writes a new archive. Extra fields, entry comments and the archive comment
 * are left out: they can hold timestamps, owner ids and notes, and nothing in
 * an Office document needs them.
 */
export function writeArchive(
  source: Uint8Array,
  items: OutEntry[],
  options: { clearTimes: boolean },
): Uint8Array {
  let total = END_SIZE;
  for (const { entry, replaced } of items) {
    const data = replaced ? replaced.compressed.length : entry.compressedSize;
    total += 30 + 46 + 2 * entry.nameBytes.length + data;
  }
  const out = new Uint8Array(total);
  const dv = view(out);
  const offsets: number[] = [];
  let at = 0;

  const meta = items.map(({ entry, replaced }) => ({
    entry,
    method: replaced ? 8 : entry.method,
    crc: replaced ? replaced.crc : entry.crc,
    compressedSize: replaced ? replaced.compressed.length : entry.compressedSize,
    size: replaced ? replaced.size : entry.size,
    versionNeeded: replaced ? Math.max(20, entry.versionNeeded) : entry.versionNeeded,
    // Bit 3 says sizes follow the data; they are now in the header. Bit 11 (UTF-8 names) stays.
    flags: entry.flags & ~0x8 & 0xffff,
    time: options.clearTimes ? 0 : entry.time,
    date: options.clearTimes ? DOS_EPOCH_DATE : entry.date,
    data: replaced
      ? replaced.compressed
      : source.subarray(entry.dataStart, entry.dataStart + entry.compressedSize),
  }));

  for (const m of meta) {
    offsets.push(at);
    dv.setUint32(at, LOCAL, true);
    dv.setUint16(at + 4, m.versionNeeded, true);
    dv.setUint16(at + 6, m.flags, true);
    dv.setUint16(at + 8, m.method, true);
    dv.setUint16(at + 10, m.time, true);
    dv.setUint16(at + 12, m.date, true);
    dv.setUint32(at + 14, m.crc, true);
    dv.setUint32(at + 18, m.compressedSize, true);
    dv.setUint32(at + 22, m.size, true);
    dv.setUint16(at + 26, m.entry.nameBytes.length, true);
    dv.setUint16(at + 28, 0, true);
    out.set(m.entry.nameBytes, at + 30);
    at += 30 + m.entry.nameBytes.length;
    out.set(m.data, at);
    at += m.data.length;
  }

  const directoryOffset = at;
  meta.forEach((m, i) => {
    dv.setUint32(at, CENTRAL, true);
    dv.setUint16(at + 4, m.entry.versionMadeBy, true);
    dv.setUint16(at + 6, m.versionNeeded, true);
    dv.setUint16(at + 8, m.flags, true);
    dv.setUint16(at + 10, m.method, true);
    dv.setUint16(at + 12, m.time, true);
    dv.setUint16(at + 14, m.date, true);
    dv.setUint32(at + 16, m.crc, true);
    dv.setUint32(at + 20, m.compressedSize, true);
    dv.setUint32(at + 24, m.size, true);
    dv.setUint16(at + 28, m.entry.nameBytes.length, true);
    dv.setUint16(at + 30, 0, true);
    dv.setUint16(at + 32, 0, true);
    dv.setUint16(at + 34, 0, true);
    dv.setUint16(at + 36, m.entry.internalAttributes, true);
    dv.setUint32(at + 38, m.entry.externalAttributes, true);
    dv.setUint32(at + 42, offsets[i] ?? 0, true);
    out.set(m.entry.nameBytes, at + 46);
    at += 46 + m.entry.nameBytes.length;
  });

  const directorySize = at - directoryOffset;
  if (at > 0xffffffff) throw new ZipFault('zip64');
  dv.setUint32(at, END, true);
  dv.setUint16(at + 8, meta.length, true);
  dv.setUint16(at + 10, meta.length, true);
  dv.setUint32(at + 12, directorySize, true);
  dv.setUint32(at + 16, directoryOffset, true);
  dv.setUint16(at + 20, 0, true);
  at += END_SIZE;
  return out.subarray(0, at);
}
