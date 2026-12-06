import type { Transition, WavOutput } from '@/engines/audio-buffer';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

/** What goes between the files, and the WAV settings, from the options. */
export function plan(options: Options): { transition: Transition; output: WavOutput } {
  const output: WavOutput = { bitDepth: options.bitDepth };
  if (options.sampleRate !== 'highest') output.sampleRate = Number(options.sampleRate);
  if (options.transition === 'none') return { transition: { kind: 'none' }, output };
  const { seconds } = options;
  if (!(seconds >= 0.05 && seconds <= 10)) throw new ToolError(s.badSeconds);
  return { transition: { kind: options.transition, seconds }, output };
}

export const OUTPUT_NAME = 'joined.wav';
