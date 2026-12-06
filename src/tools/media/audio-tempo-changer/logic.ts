import type { AudioOp, WavOutput } from '@/engines/audio-buffer';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export const MIN_TEMPO = 0.5;
export const MAX_TEMPO = 2;

/** The engine steps and WAV settings the options stand for. */
export function plan(options: Options): { ops: AudioOp[]; output: WavOutput } {
  const { tempo } = options;
  if (!(tempo >= MIN_TEMPO && tempo <= MAX_TEMPO)) throw new ToolError(s.badTempo);
  if (tempo === 1) throw new ToolError(s.sameTempo, { detail: s.sameTempoDetail });
  return { ops: [{ op: 'tempo', factor: tempo }], output: { bitDepth: options.bitDepth } };
}

/** "song.mp3" at 0.8 -> "song-tempo-0.8x.wav". */
export function outputName(name: string, tempo: number): string {
  return code`${baseName(name) || 'audio'}-tempo-${String(Math.round(tempo * 1000) / 1000)}x.wav`;
}
