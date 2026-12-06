import { makeRequest, type Plan, type SourceFacts } from '@/engines/video-transcode';
import { ToolError } from '@/lib/errors';
import { formatDuration } from '@/lib/format';
import { baseName } from '@/lib/files';
import { s } from './strings';

/** Everything kept but the sound. */
export const MUTE_REQUEST = makeRequest({ audio: 'drop' });

/** Containers whose tracks are read in full, so "no sound track" is a fact, not a guess. */
const READ_IN_FULL = new Set(['mp4', 'mov', 'm4v', 'm4a', '3gp', 'webm', 'matroska']);

/** Refuses a video that is known to be silent already. */
export function checkHasSound(facts: SourceFacts): void {
  if (!facts.audio && READ_IN_FULL.has(facts.container)) {
    throw new ToolError(s.noSound, { detail: s.noSoundDetail });
  }
}

/** "holiday.MOV" muted as MP4 -> "holiday-muted.mp4". */
export function mutedName(name: string, extension: string): string {
  return `${baseName(name)}-muted.${extension}`;
}

/** What the progress bar says while the plan runs. */
export function progressLabel(plan: Plan): string {
  if (plan.lossless) return s.copying;
  return plan.source === 'element' ? s.reencodingSlow : s.reencoding;
}

/** The detail shown next to a queued file: its length, and whether it has sound. */
export function describeFacts(facts: SourceFacts): string | undefined {
  if (facts.duration === null) return undefined;
  const length = formatDuration(facts.duration);
  if (!facts.audio && !READ_IN_FULL.has(facts.container)) return length;
  return facts.audio ? s.withSound(length) : s.silent(length);
}
