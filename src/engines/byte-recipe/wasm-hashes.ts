/*
 * The hashes this engine takes from hash-wasm, imported by name so the bundle
 * keeps only these. index.ts loads this module with import() the first time a
 * step needs one, so a page that only shows the recipe pays nothing for it.
 */
import {
  createAdler32,
  createBLAKE2b,
  createBLAKE3,
  createCRC32,
  createMD5,
  createSHA3,
} from 'hash-wasm';
import { throwIfAborted } from '@/lib/errors';

type Hasher = Awaited<ReturnType<typeof createMD5>>;

// hash-wasm hashes in place; large inputs go in pieces so a signal can stop between them.
const PIECE = 4 * 1024 * 1024;

async function digest(
  create: () => Promise<Hasher>,
  bytes: Uint8Array,
  signal?: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>> {
  const hasher = await create();
  hasher.init();
  for (let offset = 0; offset < bytes.length; offset += PIECE) {
    throwIfAborted(signal);
    hasher.update(bytes.subarray(offset, offset + PIECE));
  }
  return new Uint8Array(hasher.digest('binary'));
}

export const wasmHashes = {
  md5: (bytes: Uint8Array, signal?: AbortSignal) => digest(createMD5, bytes, signal),
  sha3_256: (bytes: Uint8Array, signal?: AbortSignal) =>
    digest(() => createSHA3(256), bytes, signal),
  blake2b: (bytes: Uint8Array, bits: number, signal?: AbortSignal) =>
    digest(() => createBLAKE2b(bits), bytes, signal),
  blake3: (bytes: Uint8Array, signal?: AbortSignal) =>
    digest(() => createBLAKE3(256), bytes, signal),
  /** CRC-32 (IEEE), most significant byte first, as checksums are written. */
  crc32: (bytes: Uint8Array, signal?: AbortSignal) => digest(() => createCRC32(), bytes, signal),
  /** Adler-32, most significant byte first, as zlib stores it. */
  adler32: (bytes: Uint8Array, signal?: AbortSignal) => digest(createAdler32, bytes, signal),
};
