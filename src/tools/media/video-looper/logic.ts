import { formatTimecode, parseTimecode } from '@/engines/audio-buffer';
import {
  makeRequest,
  planJob,
  type Capabilities,
  type JobRequest,
  type Plan,
  type SourceFacts,
} from '@/engines/video-transcode';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { formatBytes } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { MAX_BOUNCES, MAX_PLAYS, type Options } from './options';
import { s } from './strings';

function whole(value: number, low: number, high: number): number {
  return Number.isFinite(value) ? Math.round(Math.min(high, Math.max(low, value))) : low;
}

/** How many units the saved video holds: plays of the clip, or trips there and back. */
export function countOf(options: Pick<Options, 'mode' | 'plays' | 'bounces'>): number {
  return options.mode === 'boomerang'
    ? whole(options.bounces, 1, MAX_BOUNCES)
    : whole(options.plays, 2, MAX_PLAYS);
}

/**
 * The engine request. A repeat keeps the chosen cut (fast copies the frames); a boomerang decodes
 * every frame anyway, so it always starts exactly where asked. Throws a `ToolError` naming a time
 * it cannot read.
 */
export function requestFor(options: Options): JobRequest {
  const start = parseTimecode(options.start) ?? 0;
  const end = parseTimecode(options.end);
  const count = countOf(options);
  if (options.mode === 'boomerang') {
    return makeRequest({ start, end, cut: 'exact', audio: 'keep', boomerang: true, repeat: count });
  }
  return makeRequest({ start, end, cut: options.cut, audio: 'keep', repeat: count });
}

/**
 * The plan for these options. Where the browser has no WebCodecs a boomerang is refused in words
 * that say a repeat still works, rather than with the engine's general list.
 */
export function planLoop(facts: SourceFacts, options: Options, caps: Capabilities): Plan {
  if (options.mode === 'boomerang' && !caps.webCodecs) {
    throw new ToolError(s.boomerangNeedsCodecs, { detail: s.repeatStillWorks });
  }
  return planJob(facts, requestFor(options), caps);
}

/** A time as the fields hold it, to the millisecond: 12.5 -> "0:12.5". */
export function timeText(seconds: number): string {
  return formatTimecode(seconds);
}

/** "cat.MOV" -> "cat-loop.mp4", or "cat-boomerang.mp4". */
export function outputName(name: string, boomerang: boolean, extension: string): string {
  return `${baseName(name)}-${boomerang ? s.boomerangSuffix : s.loopSuffix}.${extension}`;
}

export function progressLabel(plan: Plan): string {
  if (plan.repeat?.boomerang) return s.boomeranging;
  if (plan.video.mode === 'copy') return s.copying;
  return plan.source === 'element' ? s.reencodingSlow : s.reencoding;
}

/** What the loop will be, in figures and plain sentences, before anything is saved. */
export function describePlan(plan: Plan, facts: SourceFacts): Readout {
  const boomerang = plan.repeat?.boomerang === true;
  const count = plan.repeat?.count ?? 1;
  const stats: ReadoutSection = {
    kind: 'stats',
    stats: [
      {
        label: s.newLength,
        value: timeText(plan.outputDuration),
        hint: s.clipLength(timeText(plan.end - plan.start)),
      },
      { label: s.played, value: boomerang ? s.thereAndBack(count) : s.times(count) },
      { label: s.estimate, value: formatBytes(plan.estimatedBytes) },
    ],
  };
  const notes: ReadoutSection[] = [];
  const note = (text: string, tone: 'info' | 'warn' | 'neutral' = 'neutral') =>
    notes.push({ kind: 'note', tone, text });
  if (plan.notes.includes('start-moved')) note(s.startMoved(timeText(plan.start)), 'info');
  if (plan.notes.includes('not-mp4') || plan.notes.includes('fragmented')) note(s.notMp4);
  if (boomerang) {
    note(s.boomerangPicture);
    if (plan.notes.includes('boomerang-scaled')) note(s.boomerangScaled, 'info');
  } else if (plan.lossless) note(s.lossless);
  else note(s.reencoded);
  if (!facts.audio) note(s.noSound);
  else if (plan.notes.includes('audio-reversed')) note(s.soundReversed);
  else if (plan.audio.mode === 'copy' && !plan.lossless) note(s.soundCopied);
  else if (plan.audio.mode === 'encode' && !boomerang) note(s.soundReencoded);
  else if (plan.audio.mode === 'drop') note(s.soundDropped, 'warn');
  if (plan.notes.includes('webm-output')) note(s.webm);
  if (plan.notes.includes('slow-source')) note(s.slow);
  return { sections: [stats, ...notes] };
}
