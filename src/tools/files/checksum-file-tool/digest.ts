import {
  createMD5,
  createSHA1,
  createSHA256,
  createSHA384,
  createSHA512,
  type IHasher,
} from 'hash-wasm';
import { ToolError } from '@/lib/errors';
import type { AlgorithmId } from './algorithms';
import { s } from './strings';

/*
 * Imported only by the worker and by tests: hash-wasm's WebAssembly is
 * embedded in these functions' modules, so naming them keeps the worker to
 * the five it uses.
 */
const CREATE: Record<AlgorithmId, () => Promise<IHasher>> = {
  md5: createMD5,
  sha1: createSHA1,
  sha256: createSHA256,
  sha384: createSHA384,
  sha512: createSHA512,
};

export const CHUNK_BYTES = 4 * 1024 * 1024;

/** A digest, or `null` when the file could not be read (moved, deleted, no permission). */
export type BlobDigest = { hex: string } | null;

/**
 * The digest of a blob, read a chunk at a time so that a file of any size is
 * never held whole. `onBytes` is awaited after each chunk with the bytes read
 * so far, which is also where the caller can hold or cancel the work.
 */
export async function hashBlob(
  blob: Blob,
  algorithm: AlgorithmId,
  onBytes?: (bytes: number) => void | Promise<void>,
  chunkBytes = CHUNK_BYTES,
): Promise<BlobDigest> {
  let hasher: IHasher;
  try {
    hasher = await CREATE[algorithm]();
  } catch (cause) {
    throw new ToolError(s.engineUnavailable, { cause });
  }
  hasher.init();
  for (let offset = 0; offset < blob.size; offset += chunkBytes) {
    let chunk: Uint8Array;
    try {
      chunk = new Uint8Array(await blob.slice(offset, offset + chunkBytes).arrayBuffer());
    } catch {
      return null;
    }
    hasher.update(chunk);
    await onBytes?.(offset + chunk.length);
  }
  return { hex: hasher.digest('hex') };
}
