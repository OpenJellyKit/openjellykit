import {
  inspectPdf,
  pdfFromPageImages,
  recompressPdf,
  type FlattenReport,
  type PageImage,
  type ProgressEvent,
  type RecompressReport,
} from '@/engines/pdf-recompress';
import { isToolError, ToolError } from '@/lib/errors';
import { exposeWorker, transfer } from '@/lib/worker';
import { canvasCodec, canvasCodecAvailable } from './codec';
import type { OptimizePlan } from './logic';
import { s } from './strings';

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

const api = {
  async compress(
    data: Uint8Array,
    plan: OptimizePlan,
    onProgress: (event: ProgressEvent) => void,
  ): Promise<{ bytes: Uint8Array; report: RecompressReport } | Refusal> {
    const result = await refusing(async () => {
      if (plan.images && !canvasCodecAvailable()) throw new ToolError(s.noBackgroundCanvas);
      return recompressPdf(data, {
        structure: plan.structure,
        images: plan.images && { ...plan.images, codec: canvasCodec },
        onProgress,
      });
    });
    return 'refused' in result ? result : transfer(result, [result.bytes.buffer]);
  },

  /** Refuses what Optimize would refuse (encrypted, unreadable), before pages are drawn. */
  async inspect(data: Uint8Array): Promise<{ pageCount: number; signed: boolean } | Refusal> {
    return refusing(() => inspectPdf(data));
  },

  async flatten(
    pages: PageImage[],
    original: Uint8Array,
  ): Promise<{ bytes: Uint8Array; report: FlattenReport } | Refusal> {
    const result = await refusing(() => pdfFromPageImages(pages, original));
    return 'refused' in result ? result : transfer(result, [result.bytes.buffer]);
  },
};

export type CompressWorkerApi = typeof api;
exposeWorker(api);
