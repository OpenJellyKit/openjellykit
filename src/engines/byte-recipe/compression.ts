/*
 * Gzip, zlib and raw deflate through fflate, with a ceiling on what
 * decompression may produce.
 *
 * fflate's one-shot functions size their output from the data (gzip trusts the
 * length in its trailer) and do not check the stored checksums. Decompression
 * here therefore streams the input in small pieces, counts every byte that
 * comes out and stops at the ceiling, then checks the CRC32 and length of every
 * gzip member, or the Adler-32 sum of zlib data, itself.
 */
import { ToolError, isAbortError, throwIfAborted } from '@/lib/errors';
import { formatBytes } from '@/lib/format';
import { s } from './strings';

export type CompressionFormat = 'gzip' | 'zlib' | 'deflate';

// Small enough that one piece cannot inflate past the ceiling by much (deflate tops out near 1032:1).
const INPUT_PIECE = 16 * 1024;

type Level = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

function asLevel(level: number): Level {
  return Math.min(9, Math.max(0, Math.round(level))) as Level;
}

export async function compress(
  format: CompressionFormat,
  bytes: Uint8Array,
  level: number,
): Promise<Uint8Array> {
  const { gzipSync, zlibSync, deflateSync } = await import('fflate');
  const options = { level: asLevel(level) };
  // mtime 0 keeps gzip output the same from run to run (no timestamp is stored).
  if (format === 'gzip') return gzipSync(bytes, { ...options, mtime: 0 });
  if (format === 'zlib') return zlibSync(bytes, options);
  return deflateSync(bytes, options);
}

function concat(parts: readonly Uint8Array[], total: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function streamError(format: CompressionFormat, error: unknown): ToolError {
  if (error instanceof ToolError) return error;
  const message = error instanceof Error ? error.message : '';
  if (/unexpected EOF/i.test(message)) return new ToolError(s.truncated);
  if (format === 'gzip' && /invalid gzip/i.test(message)) return new ToolError(s.notGzip);
  if (format === 'zlib' && /invalid zlib/i.test(message)) return new ToolError(s.notZlib);
  return new ToolError(s.damagedStream);
}

function readU32(bytes: Uint8Array, offset: number, littleEndian: boolean): number {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(
    offset,
    littleEndian,
  );
}

type Checksum = (bytes: Uint8Array, signal?: AbortSignal) => Promise<Uint8Array>;

export async function decompress(
  format: CompressionFormat,
  bytes: Uint8Array,
  ceiling: number,
  checksums: { crc32: Checksum; adler32: Checksum },
  signal?: AbortSignal,
): Promise<Uint8Array> {
  if (bytes.length === 0) throw new ToolError(s.compressedEmpty);
  if (format === 'gzip' && !(bytes[0] === 0x1f && bytes[1] === 0x8b)) {
    throw new ToolError(s.notGzip);
  }
  if (format === 'zlib' && bytes.length < 2) throw new ToolError(s.notZlib);

  const fflate = await import('fflate');
  throwIfAborted(signal);
  const stream =
    format === 'gzip'
      ? new fflate.Gunzip()
      : format === 'zlib'
        ? new fflate.Unzlib()
        : new fflate.Inflate();

  const parts: Uint8Array[] = [];
  let total = 0;
  // For gzip: where each member after the first starts in the input, and how much output preceded it.
  const members: { inputStart: number; outputStart: number }[] = [
    { inputStart: 0, outputStart: 0 },
  ];
  stream.ondata = (data) => {
    total += data.length;
    if (total > ceiling) throw new ToolError(s.decompressedTooLarge(formatBytes(ceiling)));
    if (data.length > 0) parts.push(data);
  };
  if (stream instanceof fflate.Gunzip) {
    stream.onmember = (offset) => members.push({ inputStart: offset, outputStart: total });
  }

  try {
    for (let offset = 0; offset < bytes.length; offset += INPUT_PIECE) {
      throwIfAborted(signal);
      const end = Math.min(bytes.length, offset + INPUT_PIECE);
      stream.push(bytes.subarray(offset, end), end === bytes.length);
    }
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw streamError(format, error);
  }
  const output = concat(parts, total);

  if (format === 'gzip') {
    for (let index = 0; index < members.length; index += 1) {
      const member = members[index];
      if (!member) continue;
      const next = members[index + 1];
      const inputEnd = next ? next.inputStart : bytes.length;
      const outputEnd = next ? next.outputStart : total;
      // A member is at least a 10-byte header, some deflate data and the 8-byte trailer.
      if (inputEnd - member.inputStart < 18) throw new ToolError(s.truncated);
      const storedCrc = readU32(bytes, inputEnd - 8, true);
      const storedSize = readU32(bytes, inputEnd - 4, true);
      const content = output.subarray(member.outputStart, outputEnd);
      const crc = readU32(await checksums.crc32(content, signal), 0, false);
      if (crc !== storedCrc || storedSize !== content.length % 0x1_0000_0000) {
        throw new ToolError(s.gzipChecksum);
      }
    }
  } else if (format === 'zlib') {
    if (bytes.length < 6) throw new ToolError(s.truncated);
    const stored = readU32(bytes, bytes.length - 4, false);
    const adler = readU32(await checksums.adler32(output, signal), 0, false);
    if (adler !== stored) throw new ToolError(s.zlibChecksum);
  }
  return output;
}
