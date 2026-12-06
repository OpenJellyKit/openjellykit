import { exposeWorker } from '@/lib/worker';
import { createMultiHasher, hashText, type Digests } from './logic';

const CHUNK_BYTES = 4 * 1024 * 1024;

const api = {
  hashText,

  /**
   * Hashes a file without ever holding more than one chunk in memory. The next
   * chunk is not read until `onProgress` settles, which lets the page hold the
   * work between chunks.
   */
  async hashFile(
    file: Blob,
    onProgress?: (fraction: number) => void | Promise<void>,
  ): Promise<Digests> {
    const hasher = createMultiHasher();
    for (let offset = 0; offset < file.size; offset += CHUNK_BYTES) {
      const chunk = new Uint8Array(await file.slice(offset, offset + CHUNK_BYTES).arrayBuffer());
      hasher.add(chunk);
      await onProgress?.(Math.min(1, (offset + chunk.length) / file.size));
    }
    return hasher.finish();
  },
};

export type HashWorkerApi = typeof api;

exposeWorker(api);
