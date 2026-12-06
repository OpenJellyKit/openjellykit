import {
  openRecompressSession,
  type ImageCodec,
  type ImageWeights,
  type ProgressEvent,
} from '@/engines/pdf-recompress';
import { ToolError } from '@/lib/errors';
import {
  checkPageCount,
  IMAGE_LADDER,
  imagesFixed,
  searchKeepingText,
  type Search,
  type Step,
  type Trial,
} from './logic';
import { s } from './strings';

/*
 * The text-keeping search on a real file: one engine session, the attempts
 * the search asks for, and what the report needs from them. Run in the
 * worker; the codec is injected so the tests run it in Node.
 */

/** A file one attempt made, with what the report needs from it. */
export type Made = {
  bytes: Uint8Array;
  weights: ImageWeights;
  recompressed: number;
  downscaled: number;
};

/** Where the work is: `attempt` 0 is opening the file. */
export type SearchProgress = { attempt: number; step: Step | null; event: ProgressEvent };

export type KeepingText = {
  pageCount: number;
  signed: boolean;
  imageCount: number;
  /** Image data per page of the file as given. */
  before: ImageWeights;
  search: Search<Made>;
  /** Measured on the smallest rewrite that keeps text: image data and everything else. */
  floor: { otherBytes: number; imageBytes: number } | null;
};

export async function searchFile(
  data: Uint8Array,
  target: number,
  codec: ImageCodec | null,
  options: { signal?: AbortSignal; onProgress?: (progress: SearchProgress) => void } = {},
): Promise<KeepingText> {
  const { signal, onProgress } = options;
  const session = await openRecompressSession(data, {
    structure: { removeThumbnails: true, mergeDuplicates: true },
    signal,
    onProgress: (event) => onProgress?.({ attempt: 0, step: null, event }),
  });
  checkPageCount(session.pageCount);
  let attempts = 0;
  let floor: KeepingText['floor'] = null;
  let floorSize = Infinity;

  const attempt = async (step: Step): Promise<Trial<Made>> => {
    attempts += 1;
    const number = attempts;
    const setting = step.kind === 'images' ? IMAGE_LADDER[step.index] : undefined;
    if (setting && !codec) throw new ToolError(s.noBackgroundCanvas);
    const { bytes, report, weights } = await session.run(
      setting && codec ? { ...setting, codec } : null,
      { signal, onProgress: (event) => onProgress?.({ attempt: number, step, event }) },
    );
    if (report.outcome !== 'check-failed' && report.rewrittenBytes < floorSize) {
      floorSize = report.rewrittenBytes;
      floor = {
        otherBytes: report.rewrittenBytes - weights.totalBytes,
        imageBytes: weights.totalBytes,
      };
    }
    return {
      size: bytes.length,
      payload: {
        bytes,
        weights,
        recompressed: report.images.recompressed,
        downscaled: report.images.downscaled,
      },
      fixed: setting !== undefined && imagesFixed(report),
    };
  };

  const search = await searchKeepingText<Made>({
    target,
    originalBytes: data.length,
    imageCount: session.imageCount,
    attempt,
    signal,
  });
  return {
    pageCount: session.pageCount,
    signed: session.signed,
    imageCount: session.imageCount,
    before: session.originalWeights,
    search,
    floor,
  };
}
