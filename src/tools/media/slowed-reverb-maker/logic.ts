import {
  PREVIEW_SECONDS,
  wavBytes,
  type ChainShape,
  type EffectChain,
  type EffectStep,
  type SourceFacts,
} from '@/engines/audio-effects';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { formatDuration, formatNumber } from '@/lib/format';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** The longest song taken, in minutes. At 0.5× the result is twice as long. */
export const MAX_MINUTES = 15;
export const MAX_SECONDS = MAX_MINUTES * 60;
export const CEILING_DB = -1;
export const MIN_SPEED = 0.5;

const isPercent = (value: number) => Number.isInteger(value) && value >= 0 && value <= 100;

/** The reverb a room size and mix stand for: a larger room is also a longer one. */
export function reverbFor(size: number, mix: number) {
  const room = size / 100;
  return {
    size: room,
    decay: Math.round((1.2 + 4.8 * room) * 1000) / 1000,
    damping: 0.45,
    mix: mix / 100,
    preDelay: Math.round((0.01 + 0.04 * room) * 1000) / 1000,
    seed: 1,
  };
}

/**
 * Speed (tape-style, so the pitch falls with it), then reverb, then a limiter
 * 1 dB under full scale. Steps that would change nothing are left out.
 */
export function slowedChain({
  speed,
  size,
  mix,
}: Pick<Options, 'speed' | 'size' | 'mix'>): EffectChain {
  if (!(speed >= MIN_SPEED && speed <= 1)) throw new ToolError(s.badSpeed);
  if (!isPercent(size) || !isPercent(mix)) throw new ToolError(s.badPercent);
  if (speed === 1 && mix === 0) throw new ToolError(s.nothingToDo, { detail: s.nothingToDoDetail });
  const chain: EffectStep[] = [];
  if (speed < 1) chain.push({ effect: 'speed', params: { factor: speed } });
  if (mix > 0) chain.push({ effect: 'reverb', params: reverbFor(size, mix) });
  chain.push({ effect: 'limit', params: { ceilingDb: CEILING_DB } });
  return chain;
}

/** How many semitones lower a tape played at `speed` sounds: 12·log2(1 / speed). */
export const semitonesLower = (speed: number): number => 12 * Math.log2(1 / speed);

/** "song.mp3" -> "song-slowed-reverb.wav". */
export function outputName(name: string): string {
  return code`${baseName(name) || 'song'}-slowed-reverb.wav`;
}

export function describeResult(
  shape: ChainShape,
  sampleRate: number,
  bitDepth: Options['bitDepth'],
) {
  return s.willMake(
    bitDepth,
    shape.channels,
    formatDuration(shape.frames / sampleRate),
    wavBytes(shape, bitDepth),
  );
}

export function describePitch(speed: number): string | null {
  return speed < 1 ? s.semitonesLower(formatNumber(semitonesLower(speed), 1)) : null;
}

export function describeSource(facts: SourceFacts): string {
  return s.facts(
    formatDuration(facts.seconds),
    formatNumber(facts.sampleRate / 1000, 1),
    facts.channels,
  );
}

export const latestPreviewStart = (seconds: number): number =>
  Math.max(0, Math.floor(seconds - PREVIEW_SECONDS));

export function previewCaption(start: number, seconds: number): string {
  const from = Math.min(Math.max(0, start), latestPreviewStart(seconds));
  const to = Math.min(seconds, from + PREVIEW_SECONDS);
  return s.previewOf(formatDuration(from), formatDuration(to));
}
