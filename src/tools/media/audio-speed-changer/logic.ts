import type { AudioOp, WavOutput } from '@/engines/audio-buffer';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/**
 * The engine steps and WAV settings the options stand for. A speed out of
 * range is refused by the engine with its own message.
 */
export function plan(options: Options): { ops: AudioOp[]; output: WavOutput } {
  if (options.speed === 1) throw new ToolError(s.sameSpeed, { detail: s.sameSpeedDetail });
  return { ops: [{ op: 'speed', factor: options.speed }], output: { bitDepth: options.bitDepth } };
}

/** "song.mp3" at 1.25 -> "song-1.25x.wav". */
export function outputName(name: string, speed: number): string {
  return code`${baseName(name) || 'audio'}-${String(Math.round(speed * 1000) / 1000)}x.wav`;
}
