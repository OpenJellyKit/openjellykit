import {
  formatTimecode,
  parseTimecode,
  type AudioOp,
  type WavBitDepth,
  type WavOutput,
} from '@/engines/audio-buffer';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

type WavFormat = Exclude<Options['format'], 'mp3'>;
const BIT_DEPTH: Record<WavFormat, WavBitDepth> = { wav: '16', wav24: '24', wav32f: '32f' };
const MAX_FADE = 600;

export type ExtractPlan =
  | { kind: 'wav'; ops: AudioOp[]; output: WavOutput; name: string }
  | { kind: 'mp3'; ops: AudioOp[]; bitrateKbps: number; name: string };

function fadeSeconds(value: number): number {
  if (!Number.isFinite(value) || value < 0 || value > MAX_FADE) throw new ToolError(s.badFade);
  return value;
}

/**
 * The engine steps for one video: cut to the typed times, mix to mono if
 * asked, fade, and write a WAV or MP3 named after the video. `duration` is what
 * the browser reported before decoding, when it could, so a start past the end
 * is caught without decoding anything.
 */
export function planExtraction(fileName: string, options: Options, duration?: number): ExtractPlan {
  const start = parseTimecode(options.start) ?? 0;
  const end = parseTimecode(options.end);
  if (end !== null && end <= start) throw new ToolError(s.endBeforeStart);
  if (duration !== undefined && Number.isFinite(duration) && duration > 0 && start >= duration) {
    throw new ToolError(s.startPastEnd, { detail: s.videoIs(formatTimecode(duration)) });
  }
  const fadeIn = fadeSeconds(options.fadeIn);
  const fadeOut = fadeSeconds(options.fadeOut);

  const ops: AudioOp[] = [];
  if (start > 0 || end !== null) ops.push({ op: 'trim', start, end });
  if (options.channels === 'mono') ops.push({ op: 'channels', mode: 'mono' });
  if (fadeIn > 0 || fadeOut > 0) ops.push({ op: 'fade', fadeIn, fadeOut, curve: 'equal-power' });

  const base = baseName(fileName) || code`audio`;
  if (options.format === 'mp3') {
    return {
      kind: 'mp3',
      ops,
      bitrateKbps: Number(options.bitrate),
      name: code`${base}.mp3`,
    };
  }
  return {
    kind: 'wav',
    ops,
    output: { bitDepth: BIT_DEPTH[options.format] },
    name: code`${base}.wav`,
  };
}
