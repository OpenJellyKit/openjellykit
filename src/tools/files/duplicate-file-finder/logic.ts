import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export {
  findDuplicates,
  isHidden,
  MAX_TABLE_ROWS,
  reclaimableBytes,
  scanCsv,
  scanReadout,
  sizeBuckets,
  type DuplicateGroup,
  type ScanItem,
  type ScanOptions,
  type ScanResult,
} from './scan';

export const CHUNK_BYTES = 4 * 1024 * 1024;

/** SHA-256 of a blob, read in chunks so that a large file is never held whole. */
export async function hashBlob(
  blob: Blob,
  onBytes?: (bytes: number) => void | Promise<void>,
  chunkBytes = CHUNK_BYTES,
): Promise<string> {
  const hasher = sha256.create();
  for (let offset = 0; offset < blob.size; offset += chunkBytes) {
    let chunk: Uint8Array;
    try {
      chunk = new Uint8Array(await blob.slice(offset, offset + chunkBytes).arrayBuffer());
    } catch (cause) {
      throw new ToolError(s.couldNotReadFile, { cause });
    }
    hasher.update(chunk);
    await onBytes?.(offset + chunk.length);
  }
  return bytesToHex(hasher.digest());
}
