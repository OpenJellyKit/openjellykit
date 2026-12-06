import {
  makeRequest,
  normalizeRotation,
  type JobRequest,
  type Plan,
  type SourceFacts,
} from '@/engines/video-transcode';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { formatDuration } from '@/lib/format';
import type { Options } from './options';
import { s } from './strings';

/** The engine request for these options. Throws when nothing would change. */
export function requestFor(options: Options): JobRequest {
  const rotate = normalizeRotation(Number(options.rotate));
  if (rotate === 0 && options.flip === 'none') throw new ToolError(s.nothingToDo);
  return makeRequest({
    rotate,
    flip: options.flip,
    bakeRotation: options.how === 'pixels' && rotate !== 0,
  });
}

/** "clip.MOV" turned -> "clip-rotated.mp4"; flipped too -> "clip-rotated-flipped.mp4". */
export function outputName(name: string, options: Options, extension: string): string {
  const parts = [baseName(name)];
  if (options.rotate !== '0') parts.push('rotated');
  if (options.flip !== 'none') parts.push('flipped');
  return `${parts.join('-')}.${extension}`;
}

export function progressLabel(plan: Plan): string {
  if (plan.video.mode === 'copy') return s.copying;
  return plan.source === 'element' ? s.reencodingSlow : s.reencoding;
}

/** Length, and the turn the file already asks players for. */
export function describeFacts(facts: SourceFacts): string | undefined {
  if (facts.duration === null) return undefined;
  const length = formatDuration(facts.duration);
  const turn = facts.video?.rotation ?? 0;
  return turn === 0 ? s.length(length) : s.turned(length, turn);
}
