import { makeRequest, type JobReport, type JobRequest, type Plan } from '@/engines/video-transcode';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { formatBytes, formatDuration } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** Range of the slider, in decibels. */
export const MIN_DB = -20;
export const MAX_DB = 20;

/** The change as the slider gives it, held to its range and to half a decibel. */
export function gainOf(options: Pick<Options, 'gain'>): number {
  const value = Number.isFinite(options.gain) ? options.gain : 0;
  return Math.round(Math.min(MAX_DB, Math.max(MIN_DB, value)) * 2) / 2;
}

/** "+6", "-3.5", "0": a change in decibels as people write it, to a tenth. */
export function dbText(db: number): string {
  const rounded = Math.round(db * 10) / 10;
  if (rounded === 0) return '0';
  return rounded > 0 ? `+${rounded}` : String(rounded);
}

/** The engine request: the change and the clipping guard. Throws at 0 dB. */
export function requestFor(options: Options): JobRequest {
  const gain = gainOf(options);
  if (gain === 0) throw new ToolError(s.nothingToDo);
  return makeRequest({ audioGain: gain, gainGuard: options.guard });
}

/** "party.MOV" made louder -> "party-louder.mp4"; quieter -> "party-quieter.mp4". */
export function outputName(name: string, gain: number, extension: string): string {
  return `${baseName(name)}-${gain > 0 ? s.louderSuffix : s.quieterSuffix}.${extension}`;
}

export function progressLabel(plan: Plan): string {
  return plan.video.mode === 'copy' ? s.working : s.workingAll;
}

/** What the new video will be, before anything is saved. */
export function describePlan(plan: Plan, gain: number, guard: boolean): Readout {
  const stats: ReadoutSection = {
    kind: 'stats',
    stats: [
      { label: s.change, value: s.db(dbText(gain)) },
      { label: s.length, value: formatDuration(plan.outputDuration) },
      { label: s.estimate, value: formatBytes(plan.estimatedBytes) },
    ],
  };
  const notes: ReadoutSection[] = [];
  const note = (text: string, tone: 'info' | 'warn' | 'neutral' = 'neutral') =>
    notes.push({ kind: 'note', tone, text });
  note(plan.video.mode === 'copy' ? s.pictureCopied : s.pictureReencoded);
  if (plan.notes.includes('webm-output')) note(s.soundWebm, 'info');
  else if (plan.notes.includes('audio-opus-in-mp4')) note(s.soundOpus, 'info');
  else note(s.soundAac);
  if (gain < 0) note(s.quieter);
  else if (guard) note(s.guardOn, 'info');
  else note(s.guardOff, 'warn');
  if (plan.notes.includes('slow-source')) note(s.slow);
  return { sections: [stats, ...notes] };
}

/** What was done to the sound, in one sentence, from what the job measured. */
export function describeReport(report: JobReport | null, gain: number): string {
  const audio = report?.audio;
  if (!audio) return s.applied(dbText(gain));
  if (audio.peakDb === null) return s.silent(dbText(audio.appliedDb));
  if (audio.limited && audio.appliedDb <= 0) return s.noRoom(dbText(audio.peakDb));
  if (audio.limited) return s.limited(dbText(audio.appliedDb), dbText(audio.requestedDb));
  if (audio.clippedSamples > 0) return s.clipped(audio.clippedSamples, dbText(audio.appliedDb));
  return s.applied(dbText(audio.appliedDb));
}
