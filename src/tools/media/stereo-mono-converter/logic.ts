import type { AudioOp, ChannelMode, WavOutput } from '@/engines/audio-buffer';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';

/** The engine steps and WAV settings the options stand for. */
export function plan(options: Options): { ops: AudioOp[]; output: WavOutput } {
  return {
    ops: [{ op: 'channels', mode: options.mode }],
    output: { bitDepth: options.bitDepth },
  };
}

const SUFFIX: Record<ChannelMode, string> = {
  mono: code`mono`,
  stereo: code`stereo`,
  swap: code`swapped`,
  left: code`left`,
  right: code`right`,
};

export function outputName(name: string, mode: ChannelMode): string {
  return code`${baseName(name) || 'audio'}-${SUFFIX[mode]}.wav`;
}
