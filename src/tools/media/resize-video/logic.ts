import {
  fitSize,
  makeRequest,
  shownSize,
  type JobRequest,
  type Plan,
  type SourceFacts,
} from '@/engines/video-transcode';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { formatDuration } from '@/lib/format';
import type { Options } from './options';
import { s } from './strings';

/** The picture as players show it: the stored size turned by the file's rotation. */
export function shownOf(facts: SourceFacts): { width: number; height: number } {
  const video = facts.video;
  if (!video) return { width: 0, height: 0 };
  return shownSize(video.width, video.height, video.rotation);
}

/**
 * The new size for these options. A preset sets the shorter side (720p of a portrait video is
 * 720 wide); an exact size is fitted inside, or taken as it is with the shape unlocked. Never
 * larger than the source unless enlarging is allowed.
 */
export function targetSize(
  shown: { width: number; height: number },
  options: Options,
): { width: number; height: number; limited: boolean } {
  const upscale = options.upscale;
  if (options.size === 'custom') {
    return fitSize(
      shown,
      { width: options.width || null, height: options.height || null },
      { keepAspect: options.keepAspect, upscale },
    );
  }
  const side = Number(options.size);
  const landscape = shown.width >= shown.height;
  return fitSize(shown, landscape ? { width: null, height: side } : { width: side, height: null }, {
    upscale,
  });
}

/** The engine request: the new size. Throws when the video would come out as it is. */
export function requestFor(facts: SourceFacts, options: Options): JobRequest {
  const shown = shownOf(facts);
  const size = targetSize(shown, options);
  const unchanged = size.width === shown.width && size.height === shown.height;
  if (unchanged && size.limited) {
    throw new ToolError(s.alreadySmaller(shown.width, shown.height), {
      detail: s.alreadySmallerDetail,
    });
  }
  if (unchanged) {
    throw new ToolError(s.sameSize(shown.width, shown.height), { detail: s.sameSizeDetail });
  }
  return makeRequest({ size: { width: size.width, height: size.height } });
}

/** "beach.MOV" at 1280 × 720 -> "beach-1280x720.mp4". */
export function outputName(name: string, plan: Plan): string {
  const size =
    plan.video.mode === 'encode' ? `-${plan.video.width}x${plan.video.height}` : '-resized';
  return `${baseName(name)}${size}.${plan.extension}`;
}

export function progressLabel(plan: Plan): string {
  if (plan.video.mode !== 'encode') return s.working;
  const { width, height } = plan.video;
  return plan.source === 'element' ? s.reencodingSlow(width, height) : s.reencoding(width, height);
}

/** Length and size as shown. */
export function describeFacts(facts: SourceFacts): string | undefined {
  if (facts.duration === null || !facts.video) return undefined;
  const { width, height } = shownOf(facts);
  return s.facts(formatDuration(facts.duration), width, height);
}
