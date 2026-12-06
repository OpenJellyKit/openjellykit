import type { AudioOp, WavOutput } from '@/engines/audio-buffer';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

const seconds = (value: number) => (Number.isFinite(value) && value > 0 ? value : 0);

/** The engine steps and WAV settings the options stand for. */
export function plan(options: Options): { ops: AudioOp[]; output: WavOutput } {
  const fadeIn = seconds(options.fadeIn);
  const fadeOut = seconds(options.fadeOut);
  if (fadeIn === 0 && fadeOut === 0) throw new ToolError(s.noFade, { detail: s.noFadeDetail });
  return {
    ops: [{ op: 'fade', fadeIn, fadeOut, curve: options.curve }],
    output: { bitDepth: options.bitDepth },
  };
}

export function outputName(name: string): string {
  return code`${baseName(name) || 'audio'}-faded.wav`;
}
