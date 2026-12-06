import {
  browserCodec,
  browserCodecAvailable,
  pdfFromPageImages,
  type PageImage,
} from '@/engines/pdf-recompress';
import { isToolError } from '@/lib/errors';
import { exposeWorker, transfer } from '@/lib/worker';
import type { Search } from './logic';
import { searchFile, type KeepingText, type Made, type SearchProgress } from './search';

export type { SearchProgress } from './search';

/**
 * A ToolError crossing back to the page keeps its message but loses its
 * detail, so expected failures come back as data and are rethrown there.
 */
export type Refusal = { refused: { message: string; detail?: string } };

async function refusing<T>(work: () => Promise<T>): Promise<T | Refusal> {
  try {
    return await work();
  } catch (error) {
    if (isToolError(error)) return { refused: { message: error.message, detail: error.detail } };
    throw error;
  }
}

/** The byte buffers a reply carries, each once, to hand over rather than copy. */
function buffersOf(search: Search<Made>): ArrayBuffer[] {
  const buffers = new Set<ArrayBuffer>();
  for (const found of [search.fit, search.smallest]) {
    if (found) buffers.add(found.payload.bytes.buffer as ArrayBuffer);
  }
  return [...buffers];
}

const api = {
  /**
   * Lossless clean-up, then the image ladder, on one parse of the file. Only
   * the files the page may offer come back: the gentlest that fits and the
   * smallest made.
   */
  async searchKeepingText(
    data: Uint8Array,
    target: number,
    onProgress: (progress: SearchProgress) => void,
  ): Promise<KeepingText | Refusal> {
    const reply = await refusing(() =>
      searchFile(data, target, browserCodecAvailable() ? browserCodec : null, { onProgress }),
    );
    return 'refused' in reply ? reply : transfer(reply, buffersOf(reply.search));
  },

  /**
   * A PDF of one picture per page, checked as the engine checks every rewrite.
   * `bytes` is null when it was not smaller than the original.
   */
  async fromPictures(
    pages: PageImage[],
    original: Uint8Array,
  ): Promise<{ bytes: Uint8Array | null; size: number } | Refusal> {
    const result = await refusing(() => pdfFromPageImages(pages, original));
    if ('refused' in result) return result;
    if (result.report.outcome !== 'smaller') return { bytes: null, size: original.length };
    const { bytes } = result;
    return transfer({ bytes, size: bytes.length }, [bytes.buffer as ArrayBuffer]);
  },
};

export type SearchWorkerApi = typeof api;
exposeWorker(api);
