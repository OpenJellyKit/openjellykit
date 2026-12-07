import {
  openRecompressSession,
  reopenPageCount,
  type ImageCodec,
  type ImageWeights,
  type ProgressEvent,
} from '@/engines/pdf-recompress';
import { ToolError } from '@/lib/errors';
import {
  checkPageCount,
  chosen,
  IMAGE_LADDER,
  imagesFixed,
  searchKeepingText,
  type Found,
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
    // Defer the expensive pdf-lib reopen check until the search picks its winner.
    const { bytes, report, weights } = await session.run(
      setting && codec ? { ...setting, codec } : null,
      {
        signal,
        verify: false,
        onProgress: (event) => onProgress?.({ attempt: number, step, event }),
      },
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

  // Verify the winning candidate once before returning it.
  const verifyCandidate = async (candidate: Found<Made>): Promise<boolean> => {
    onProgress?.({ attempt: attempts, step: candidate.step, event: { stage: 'checking' } });
    const pages = await reopenPageCount(candidate.payload.bytes);
    signal?.throwIfAborted();
    return pages === session.pageCount;
  };
  const rejectCandidate = (candidate: Found<Made>): void => {
    const entry = search.attempts.find((a) => a.step === candidate.step);
    if (entry) {
      entry.size = data.length;
      entry.fits = false;
    }
    if (search.fit === candidate) search.fit = null;
    if (search.smallest === candidate) search.smallest = null;
  };

  const winner = chosen(search);
  if (winner && !(await verifyCandidate(winner))) {
    rejectCandidate(winner);
    if (search.smallest && !(await verifyCandidate(search.smallest))) {
      rejectCandidate(search.smallest);
    }
    if (!search.fit && search.smallest && search.smallest.size <= search.target) {
      search.fit = search.smallest;
    }
    if (!search.fit && search.stop === 'fits') {
      search.stop = session.imageCount === 0 ? 'no-images' : 'harshest';
    }
    if (!search.smallest) floor = null;
  }

  return {
    pageCount: session.pageCount,
    signed: session.signed,
    imageCount: session.imageCount,
    before: session.originalWeights,
    search,
    floor,
  };
}
