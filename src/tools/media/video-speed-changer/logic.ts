import {
  makeRequest,
  MAX_SPEED,
  MIN_SPEED,
  type JobRequest,
  type Plan,
  type SourceFacts,
} from '@/engines/video-transcode';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { formatBytes, formatDuration } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** The speed as the slider gives it, held to the engine's range and to two decimals. */
export function speedOf(options: Pick<Options, 'speed'>): number {
  const value = Number.isFinite(options.speed) ? options.speed : 1;
  return Math.round(Math.min(MAX_SPEED, Math.max(MIN_SPEED, value)) * 100) / 100;
}

/** "2", "0.5", "1.25": the factor as people write it. */
export function speedText(speed: number): string {
  return String(Math.round(speed * 100) / 100);
}

/** The engine request: the speed and what happens to the sound. Throws at 1×. */
export function requestFor(options: Options): JobRequest {
  const speed = speedOf(options);
  if (Math.abs(speed - 1) < 1e-9) throw new ToolError(s.nothingToDo);
  return makeRequest({
    speed,
    audio: options.audio === 'drop' ? 'drop' : 'keep',
    speedAudio: options.audio === 'change-pitch' ? 'change-pitch' : 'keep-pitch',
  });
}

/** "walk.MOV" at 2× -> "walk-2x.mp4"; at 0.5× -> "walk-0.5x.mp4". */
export function outputName(name: string, speed: number, extension: string): string {
  return `${baseName(name)}-${speedText(speed)}x.${extension}`;
}

export function progressLabel(plan: Plan): string {
  return plan.source === 'element' ? s.reencodingSlow : s.reencoding;
}

/** What the new video will be, before anything is saved. */
export function describePlan(plan: Plan, facts: SourceFacts, speed: number): Readout {
  const stats: ReadoutSection = {
    kind: 'stats',
    stats: [
      {
        label: s.newLength,
        value: formatDuration(plan.outputDuration),
        hint: s.oldLength(formatDuration(plan.end - plan.start)),
      },
      { label: s.factor, value: s.factorValue(speedText(speed)) },
      { label: s.estimate, value: formatBytes(plan.estimatedBytes) },
    ],
  };
  const notes: ReadoutSection[] = [];
  const note = (text: string, tone: 'info' | 'warn' | 'neutral' = 'neutral') =>
    notes.push({ kind: 'note', tone, text });
  note(s.reencoded);
  if (speed < 1) note(s.slower, 'info');
  if (plan.notes.includes('frame-rate-capped')) note(s.capped, 'info');
  if (plan.audio.mode === 'encode')
    note(plan.audio.pitch === 'change' ? s.soundTape : s.soundStretched);
  else if (plan.audio.mode === 'drop') {
    if (plan.audio.why === 'asked') note(s.soundRemoved);
    else if (plan.audio.why === 'none' || !facts.audio) note(s.noSound);
    else note(s.soundDropped, 'warn');
  }
  if (plan.notes.includes('not-mp4') || plan.notes.includes('fragmented')) note(s.notMp4);
  if (plan.notes.includes('webm-output')) note(s.webm);
  return { sections: [stats, ...notes] };
}
