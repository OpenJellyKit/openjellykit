import { ToolError } from '@/lib/errors';
import { baseName, extensionOf, withSuffix } from '@/lib/files';
import { Adler32, Crc32 } from './checksums';
import type { Options } from './options';
import { s } from './strings';

/*
 * gzip, zlib and raw deflate, through fflate's streaming classes. The input is fed
 * in slices, with a pause between them, so the page stays responsive, the work can
 * be cancelled and progress can be shown. fflate checks neither the gzip CRC-32 nor
 * the zlib Adler-32, so both are checked here: a damaged file is reported, never
 * handed back as if it were whole.
 */

export type Format = 'gzip' | 'zlib' | 'deflate';
export type Hooks = { signal?: AbortSignal; progress?: (fraction: number) => void };

const SLICE = 1024 * 1024;
/** Small slices when inflating so a deflate bomb hits maxOutput before allocating gigabytes in one push. */
export const DECOMPRESS_SLICE = 16 * 1024;
/** Most bytes one file may decompress to. Guards against "zip bombs". */
export const MAX_OUTPUT_BYTES = 1024 * 1024 * 1024;

const EXTENSION: Record<Format, string> = { gzip: 'gz', zlib: 'zz', deflate: 'deflate' };
// What a compressed name becomes once decompressed.
const STRIPPED = new Map<string, string>([
  ['gz', ''],
  ['gzip', ''],
  ['z', ''],
  ['zz', ''],
  ['zlib', ''],
  ['deflate', ''],
  ['tgz', 'tar'],
  ['taz', 'tar'],
  ['svgz', 'svg'],
  ['emz', 'emf'],
  ['wmz', 'wmf'],
]);

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export function isGzip(bytes: Uint8Array): boolean {
  return bytes[0] === 0x1f && bytes[1] === 0x8b && bytes[2] === 8;
}

/** A valid two-byte zlib header: deflate, a window of at most 32 KB, and its check bits. */
export function isZlib(bytes: Uint8Array): boolean {
  const cmf = bytes[0];
  const flg = bytes[1];
  if (cmf === undefined || flg === undefined) return false;
  return (cmf & 0x0f) === 8 && cmf >> 4 <= 7 && (cmf * 256 + flg) % 31 === 0 && (flg & 0x20) === 0;
}

export type Plan = { direction: 'compress' | 'decompress'; format: Format };

/**
 * What to do with a file. "Automatic" decompresses gzip data, and zlib or deflate data under
 * the extension that says so, and compresses everything else. "Decompress" recognises gzip and
 * zlib by their headers and otherwise tries raw deflate.
 */
export function planFor(bytes: Uint8Array, name: string, options: Options): Plan {
  const ext = extensionOf(name);
  if (options.direction === 'compress') return { direction: 'compress', format: options.format };
  if (isGzip(bytes)) return { direction: 'decompress', format: 'gzip' };
  if (options.direction === 'decompress') {
    return { direction: 'decompress', format: isZlib(bytes) ? 'zlib' : 'deflate' };
  }
  if ((ext === 'zz' || ext === 'zlib') && isZlib(bytes)) {
    return { direction: 'decompress', format: 'zlib' };
  }
  if (ext === 'deflate') return { direction: 'decompress', format: 'deflate' };
  return { direction: 'compress', format: options.format };
}

/** Latin-1 only, as the gzip header requires; other names are left out of the header. */
function headerName(name: string): string | undefined {
  return name && /^[ -~ -ÿ]+$/.test(name) ? name : undefined;
}

export type CompressInput = {
  bytes: Uint8Array;
  name: string;
  lastModified: number;
};

/** Compresses the bytes. The gzip header names the file and its date only when asked to. */
export async function compress(
  input: CompressInput,
  format: Format,
  options: Pick<Options, 'level' | 'keepName'>,
  hooks: Hooks = {},
): Promise<Uint8Array[]> {
  const fflate = await import('fflate');
  hooks.signal?.throwIfAborted();
  const level = Number(options.level) as 1 | 6 | 9;
  const chunks: Uint8Array[] = [];
  const onData = (chunk: Uint8Array) => {
    if (chunk.length > 0) chunks.push(chunk);
  };
  const stream =
    format === 'gzip'
      ? new fflate.Gzip(
          {
            level,
            mtime: options.keepName ? input.lastModified : 0,
            filename: options.keepName ? headerName(input.name) : undefined,
          },
          onData,
        )
      : format === 'zlib'
        ? new fflate.Zlib({ level }, onData)
        : new fflate.Deflate({ level }, onData);
  await feed(input.bytes, (slice, final) => stream.push(slice, final), hooks);
  return chunks;
}

export type Decompressed = {
  chunks: Uint8Array[];
  size: number;
  members: number;
  storedName: string | null;
};

function readUint32LE(bytes: Uint8Array, at: number): number {
  return (
    ((bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8) | ((bytes[at + 2] ?? 0) << 16)) +
    (bytes[at + 3] ?? 0) * 0x1000000
  );
}

/** The original file name a gzip header carries (FNAME), or null. */
export function gzipStoredName(bytes: Uint8Array): string | null {
  if (!isGzip(bytes)) return null;
  const flags = bytes[3] ?? 0;
  if (!(flags & 0x08)) return null;
  let at = 10;
  if (flags & 0x04) at += 2 + ((bytes[10] ?? 0) | ((bytes[11] ?? 0) << 8));
  let name = '';
  for (; at < bytes.length && at < 10 + 64 * 1024; at++) {
    const byte = bytes[at] ?? 0;
    if (byte === 0) {
      // Keep only the last path segment, and nothing that could not be a file name.

      const clean = (name.split(/[\\/]/).pop() ?? '').replace(/[\u0000-\u001f\u007f]/g, '');
      return clean && clean !== '.' && clean !== '..' ? clean : null;
    }
    name += String.fromCharCode(byte);
  }
  return null;
}

function inflateError(error: unknown, name: string): ToolError {
  if (error instanceof ToolError) return error;
  const code = (error as { code?: unknown } | null)?.code;
  return new ToolError(code === 0 ? s.incomplete(name) : s.damaged(name));
}

/** Decompresses the bytes, checking every checksum the format carries. */
export async function decompress(
  bytes: Uint8Array,
  format: Format,
  name: string,
  hooks: Hooks = {},
  maxOutput = MAX_OUTPUT_BYTES,
): Promise<Decompressed> {
  const fflate = await import('fflate');
  hooks.signal?.throwIfAborted();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let memberSize = 0;
  let members = 0;
  let memberStart = 0;
  let crc = new Crc32();
  const adler = new Adler32();

  const onData = (chunk: Uint8Array) => {
    size += chunk.length;
    if (size > maxOutput) throw new ToolError(s.tooLarge(name));
    if (chunk.length === 0) return;
    chunks.push(chunk);
    memberSize += chunk.length;
    if (format === 'gzip') crc.update(chunk);
    else if (format === 'zlib') adler.update(chunk);
  };

  // A gzip file may hold several members one after another; each has its own trailer.
  const closeMember = (end: number) => {
    if (end - memberStart < 18) throw new ToolError(s.incomplete(name));
    const expectedCrc = readUint32LE(bytes, end - 8);
    const expectedSize = readUint32LE(bytes, end - 4);
    if (expectedCrc !== crc.value || expectedSize !== memberSize % 0x100000000) {
      throw new ToolError(s.checksumFailed(name));
    }
    members++;
    crc = new Crc32();
    memberSize = 0;
  };

  try {
    if (format === 'gzip') {
      const stream = new fflate.Gunzip(onData);
      stream.onmember = (offset) => {
        if (offset > 0) closeMember(offset);
        memberStart = offset;
      };
      await feed(bytes, (slice, final) => stream.push(slice, final), hooks, DECOMPRESS_SLICE);
      closeMember(bytes.length);
    } else if (format === 'zlib') {
      const stream = new fflate.Unzlib(onData);
      await feed(bytes, (slice, final) => stream.push(slice, final), hooks, DECOMPRESS_SLICE);
      if (bytes.length < 6) throw new ToolError(s.incomplete(name));
      const at = bytes.length - 4;
      const expected =
        ((bytes[at] ?? 0) * 0x1000000 +
          (((bytes[at + 1] ?? 0) << 16) | ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0))) >>>
        0;
      if (expected !== adler.value) throw new ToolError(s.checksumFailed(name));
      members = 1;
    } else {
      if (bytes.length === 0) throw new ToolError(s.incomplete(name));
      const stream = new fflate.Inflate(onData);
      await feed(bytes, (slice, final) => stream.push(slice, final), hooks, DECOMPRESS_SLICE);
      members = 1;
    }
  } catch (error) {
    if (hooks.signal?.aborted) throw error;
    throw inflateError(error, name);
  }
  return {
    chunks,
    size,
    members,
    storedName: format === 'gzip' ? gzipStoredName(bytes) : null,
  };
}

async function feed(
  bytes: Uint8Array,
  push: (slice: Uint8Array, final: boolean) => void,
  hooks: Hooks,
  sliceSize = SLICE,
): Promise<void> {
  if (bytes.length === 0) {
    push(new Uint8Array(0), true);
    return;
  }
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  let sinceYield = 0;
  let lastYield = now();
  for (let start = 0; start < bytes.length; start += sliceSize) {
    const end = Math.min(start + sliceSize, bytes.length);
    push(bytes.subarray(start, end), end === bytes.length);
    sinceYield += end - start;
    if (end === bytes.length) {
      hooks.progress?.(1);
    } else if (sinceYield >= SLICE || now() - lastYield >= 16) {
      hooks.progress?.(end / bytes.length);
      await tick();
      hooks.signal?.throwIfAborted();
      sinceYield = 0;
      lastYield = now();
    }
  }
}

/** The compressed file's name: the original name plus the format's extension. */
export function compressedName(name: string, format: Format): string {
  return `${name}.${EXTENSION[format]}`;
}

/**
 * The decompressed file's name: the compressed name without its extension (archive.tgz becomes
 * archive.tar), else the name stored in the gzip header, else the name with a suffix.
 */
export function decompressedName(name: string, storedName: string | null): string {
  const ext = extensionOf(name);
  const replacement = STRIPPED.get(ext);
  if (replacement !== undefined && baseName(name)) {
    return replacement ? `${baseName(name)}.${replacement}` : baseName(name);
  }
  return storedName ?? withSuffix(name, '-decompressed');
}
