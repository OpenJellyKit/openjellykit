import { formatTimecode, parseTimecode } from '@/engines/audio-buffer';
import { makeRequest, type JobRequest, type Plan } from '@/engines/video-transcode';
import { baseName } from '@/lib/files';
import { formatBytes } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** The engine request for the chosen times. Throws a `ToolError` naming a time it cannot read. */
export function requestFor(options: Options): JobRequest {
  const start = parseTimecode(options.start) ?? 0;
  const end = parseTimecode(options.end);
  return makeRequest({ start, end, cut: options.cut, audio: 'keep' });
}

/** A time as the start and end fields hold it, to the millisecond: 12.5 -> "0:12.5". */
export function timeText(seconds: number): string {
  return formatTimecode(seconds);
}

/** "beach.MOV" cut to a WebM -> "beach-clip.webm". */
export function clipName(name: string, extension: string): string {
  return `${baseName(name)}-clip.${extension}`;
}

export function progressLabel(plan: Plan): string {
  if (plan.video.mode === 'copy') return s.copying;
  return plan.source === 'element' ? s.reencodingSlow : s.reencoding;
}

function round3(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

/** What the clip will be, in figures and plain sentences, before anything is saved. */
export function describePlan(plan: Plan): Readout {
  const moved = plan.requestedStart - plan.start;
  const stats: ReadoutSection = {
    kind: 'stats',
    stats: [
      { label: s.length, value: timeText(plan.outputDuration) },
      {
        label: s.realStart,
        value: timeText(plan.start),
        hint: moved > 1e-4 ? s.movedBack(round3(moved)) : s.asAsked,
      },
      { label: s.realEnd, value: timeText(plan.end) },
      { label: s.estimate, value: formatBytes(plan.estimatedBytes) },
    ],
  };
  const notes: ReadoutSection[] = [];
  const note = (text: string, tone: 'info' | 'warn' | 'neutral' = 'neutral') =>
    notes.push({ kind: 'note', tone, text });
  if (plan.notes.includes('start-moved')) note(s.startMoved(timeText(plan.start)), 'info');
  if (plan.lossless) note(s.lossless);
  else {
    if (plan.notes.includes('not-mp4') || plan.notes.includes('fragmented')) note(s.notMp4);
    note(plan.video.mode === 'copy' ? s.pictureCopied : s.reencoded);
    if (plan.audio.mode === 'copy') note(s.soundCopied);
    if (plan.audio.mode === 'encode') note(s.soundReencoded);
  }
  if (plan.notes.includes('audio-not-encodable')) note(s.soundDropped, 'warn');
  if (plan.notes.includes('webm-output')) note(s.webm);
  if (plan.notes.includes('slow-source')) note(s.slow);
  return { sections: [stats, ...notes] };
}

/** Clamps a playhead time to the video and to the millisecond. */
export function clampPlayhead(time: number, duration: number): number {
  const top = Math.max(0, duration - 0.001);
  return Math.round(Math.min(top, Math.max(0, time)) * 1000) / 1000;
}

/** One frame at the video's own rate, for the frame buttons; 30 fps when the file does not say. */
export function frameStep(frameRate: number | null): number {
  return frameRate && Number.isFinite(frameRate) && frameRate > 0 ? 1 / frameRate : 1 / 30;
}
