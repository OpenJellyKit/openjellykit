import type { AudioOp, WavOutput } from '@/engines/audio-buffer';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';

/** The engine steps and WAV settings the options stand for. */
export function plan(options: Options): { ops: AudioOp[]; output: WavOutput } {
  const ops: AudioOp[] =
    options.channels === 'keep' ? [] : [{ op: 'channels', mode: options.channels }];
  const output: WavOutput = { bitDepth: options.bitDepth };
  if (options.sampleRate !== 'original') output.sampleRate = Number(options.sampleRate);
  return { ops, output };
}

/**
 * "song.mp3" -> "song.wav". A file that was already WAV gets a suffix, so the
 * result is not mistaken for the original.
 */
export function outputName(name: string): string {
  const base = baseName(name) || code`audio`;
  return /\.wav$/i.test(name) ? code`${base}-converted.wav` : code`${base}.wav`;
}
