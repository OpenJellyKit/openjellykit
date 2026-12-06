import { gainToDb, type AudioOp, type RenderReport, type WavOutput } from '@/engines/audio-buffer';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

const positive = (value: number) => (Number.isFinite(value) && value > 0 ? value : 0);

/** "+6", "-3.5", "0". */
export function signed(value: number): string {
  const text = String(Math.round(value * 10) / 10);
  return value > 0 ? `+${text}` : text;
}

/** The engine steps and WAV settings the options stand for. */
export function plan(options: Options): { ops: AudioOp[]; output: WavOutput } {
  const change = Number.isFinite(options.change) ? options.change : 0;
  const fadeIn = positive(options.fadeIn);
  const fadeOut = positive(options.fadeOut);
  const ops: AudioOp[] = [];
  if (change !== 0) ops.push({ op: 'gain', db: change });
  if (fadeIn > 0 || fadeOut > 0) ops.push({ op: 'fade', fadeIn, fadeOut, curve: 'equal-power' });
  if (ops.length === 0) throw new ToolError(s.nothingToDo);
  return { ops, output: { bitDepth: options.bitDepth } };
}

/**
 * Throws when the person asked to be stopped and the result has samples
 * beyond full scale. The advice names the largest change, to a tenth of a dB,
 * that keeps the peak at or below full scale.
 */
export function checkClipping(report: RenderReport, options: Options): void {
  if (!options.stopOnClip || report.clippedSamples === 0) return;
  const peakDb = gainToDb(report.outputPeak);
  const shown = Math.max(0.1, Math.ceil(peakDb * 10) / 10);
  const safe = Math.floor((options.change - peakDb) * 10) / 10;
  throw new ToolError(s.wouldClip(signed(options.change), signed(shown)), {
    detail: s.clipAdvice(signed(safe)),
  });
}

export function outputName(name: string): string {
  return code`${baseName(name) || 'audio'}-volume.wav`;
}
