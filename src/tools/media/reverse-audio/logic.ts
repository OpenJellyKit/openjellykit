import type { AudioOp, WavOutput } from '@/engines/audio-buffer';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';

/** The engine steps and WAV settings the options stand for. */
export function plan(options: Options): { ops: AudioOp[]; output: WavOutput } {
  return { ops: [{ op: 'reverse' }], output: { bitDepth: options.bitDepth } };
}

export function outputName(name: string): string {
  return code`${baseName(name) || 'audio'}-reversed.wav`;
}
