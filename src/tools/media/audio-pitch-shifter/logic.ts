import type { AudioOp, WavOutput } from '@/engines/audio-buffer';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** The whole shift in semitones: +2 semitones and -50 cents is 1.5. */
export function totalShift({ semitones, cents }: Pick<Options, 'semitones' | 'cents'>): number {
  if (!(Number.isInteger(semitones) && Math.abs(semitones) <= 12)) {
    throw new ToolError(s.badSemitones);
  }
  if (!(Number.isInteger(cents) && Math.abs(cents) <= 100)) throw new ToolError(s.badCents);
  return (semitones * 100 + cents) / 100;
}

/** The engine steps and WAV settings the options stand for. */
export function plan(options: Options): { ops: AudioOp[]; output: WavOutput } {
  const shift = totalShift(options);
  if (shift === 0) throw new ToolError(s.noShift, { detail: s.noShiftDetail });
  return { ops: [{ op: 'pitch', semitones: shift }], output: { bitDepth: options.bitDepth } };
}

/** "song.mp3" at +2 semitones -> "song-pitch+2.wav"; -1.25 -> "song-pitch-1.25.wav". */
export function outputName(name: string, shift: number): string {
  const sign = shift > 0 ? '+' : '';
  return code`${baseName(name) || 'audio'}-pitch${sign}${String(Math.round(shift * 100) / 100)}.wav`;
}
