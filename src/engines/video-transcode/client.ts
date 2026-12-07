/**
 * The page's side of this engine's worker, and what its page functions share: the worker client,
 * a file's facts completed from a <video>, whether a <video> plays a file, and the explanation
 * that goes with an error come back from the worker. Kept apart from `index.ts` so that the parts
 * of the engine a page does not use (joining clips) stay out of that page.
 */
import { isToolError, ToolError } from '@/lib/errors';
import { createWorkerClient } from '@/lib/worker';
import type { TranscodeWorkerApi } from './job.worker';
import { s } from './strings';
import type { SourceFacts, VideoTrackFacts } from './types';
import { STALL_SECONDS } from './watchdog';

export const worker = createWorkerClient<TranscodeWorkerApi>(
  () => new Worker(new URL('./job.worker.ts', import.meta.url), { type: 'module' }),
);

const READABLE = new Set(['mp4', 'mov', 'm4v', 'm4a', '3gp', 'webm', 'matroska']);

/** A picture track known only from a playing <video>: size, nothing else. */
export function elementVideo(width: number, height: number): VideoTrackFacts {
  return {
    codec: '',
    family: 'other',
    width,
    height,
    rotation: 0,
    mirrored: false,
    matrix: null,
    frameRate: null,
    bitRate: null,
    frameCount: null,
    keyframes: [],
    colorSpace: null,
  };
}

/** Fills in, from a <video>, the picture size and length an index did not give. */
export async function completeFacts(
  file: Blob,
  facts: SourceFacts,
  signal?: AbortSignal,
): Promise<SourceFacts> {
  if (facts.video && facts.duration !== null && facts.duration > 0) return facts;
  if (!facts.video && READABLE.has(facts.container)) {
    throw new ToolError(s.noVideo);
  }
  const { openVideo } = await import('@/engines/video-frames');
  const opened = await openVideo(file, { signal });
  try {
    return {
      ...facts,
      duration: opened.duration,
      video: facts.video ?? elementVideo(opened.width, opened.height),
    };
  } finally {
    opened.close();
  }
}

/** The MIME type, with codecs where known, that a <video> would be asked about. */
export function playbackMime(file: Blob, facts: SourceFacts): string[] {
  const codecs = [facts.video?.codec, facts.audio?.codec].filter((c): c is string => Boolean(c));
  const withCodecs = (base: string) =>
    codecs.length ? `${base}; codecs="${codecs.join(', ')}"` : base;
  const types = [file.type];
  if (facts.container === 'webm' || facts.container === 'matroska')
    types.push(withCodecs('video/webm'));
  else if (READABLE.has(facts.container)) types.push(withCodecs('video/mp4'));
  return types.filter(Boolean);
}

/** Whether a <video> on this page says it can play the file. False where there is no page. */
export function playsInElement(file: Blob, facts: SourceFacts): boolean {
  if (typeof document === 'undefined') return false;
  const element = document.createElement('video');
  return playbackMime(file, facts).some((type) => element.canPlayType(type) !== '');
}

/**
 * The explanation that goes with each of this engine's errors. A ToolError keeps its message but
 * loses its detail on the way back from the worker; this puts the detail back.
 */
export function withDetail(error: unknown): unknown {
  if (!isToolError(error) || error.detail) return error;
  const details: Record<string, string> = {
    [s.encodeFailed]: s.encodeFailedDetail,
    [s.decodeFailed]: s.decodeFailedDetail,
    [s.cannotDecode]: s.cannotDecodeDetail,
    [s.outputTooLarge]: s.outputTooLargeDetail,
    [s.codecsStalled]: s.codecsStalledDetail(STALL_SECONDS),
    [s.repeatOpenGop]: s.repeatOpenGopDetail,
  };
  const detail = details[error.message];
  return detail ? new ToolError(error.message, { detail, cause: error }) : error;
}
