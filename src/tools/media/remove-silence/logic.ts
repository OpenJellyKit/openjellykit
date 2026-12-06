import type { AudioOp, WavOutput } from '@/engines/audio-buffer';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

const within = (value: number, min: number, max: number) => value >= min && value <= max;

/**
 * The engine step and WAV settings the options stand for. With scope 'edges'
 * the pause settings are hidden, so they are ignored rather than checked.
 */
export function plan(options: Options): { ops: AudioOp[]; output: WavOutput } {
  const { scope, thresholdDb, minSilence, keep } = options;
  if (!within(thresholdDb, -90, -10)) throw new ToolError(s.badThreshold);
  if (scope === 'all') {
    if (!within(minSilence, 0.05, 60)) throw new ToolError(s.badMinSilence);
    if (!within(keep, 0, 10)) throw new ToolError(s.badKeep);
    if (keep >= minSilence) throw new ToolError(s.keepTooLong, { detail: s.keepTooLongDetail });
  }
  return {
    ops: [
      {
        op: 'silence',
        scope,
        thresholdDb,
        minSilence: scope === 'all' ? minSilence : 0,
        keep: scope === 'all' ? keep : 0,
      },
    ],
    output: { bitDepth: options.bitDepth },
  };
}

/** "talk.m4a" -> "talk-no-silence.wav". */
export function outputName(name: string): string {
  return code`${baseName(name) || 'audio'}-no-silence.wav`;
}
