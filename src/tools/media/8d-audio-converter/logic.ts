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

export const MAX_MINUTES = 15;
export const MAX_SECONDS = MAX_MINUTES * 60;
export const CEILING_DB = -1;
export const MIN_PERIOD = 2;
export const MAX_PERIOD = 30;

/** The reverb a room amount stands for: more room is larger, longer and wetter. */
export function roomReverb(room: number) {
  const amount = room / 100;
  return {
    size: Math.round((0.3 + 0.4 * amount) * 1000) / 1000,
    decay: Math.round((0.6 + 2.4 * amount) * 1000) / 1000,
    damping: 0.5,
    mix: Math.round((0.1 + 0.3 * amount) * 1000) / 1000,
    preDelay: 0.015,
    seed: 1,
  };
}

/**
 * Rotation around the listener, then reverb (unless the room is 0), then a
 * limiter 1 dB under full scale. The result is always stereo.
 */
export function rotationChain({
  period,
  direction,
  room,
}: Pick<Options, 'period' | 'direction' | 'room'>): EffectChain {
  if (!(period >= MIN_PERIOD && period <= MAX_PERIOD)) throw new ToolError(s.badPeriod);
  if (direction !== 'clockwise' && direction !== 'counterclockwise') {
    throw new ToolError(s.badDirection);
  }
  if (!(Number.isInteger(room) && room >= 0 && room <= 100)) throw new ToolError(s.badRoom);
  const chain: EffectStep[] = [{ effect: 'rotate', params: { period, direction } }];
  if (room > 0) chain.push({ effect: 'reverb', params: roomReverb(room) });
  chain.push({ effect: 'limit', params: { ceilingDb: CEILING_DB } });
  return chain;
}

/** "song.mp3" -> "song-8d.wav". */
export function outputName(name: string): string {
  return code`${baseName(name) || 'song'}-8d.wav`;
}

export function describeResult(
  shape: ChainShape,
  sampleRate: number,
  bitDepth: Options['bitDepth'],
) {
  return s.willMake(bitDepth, formatDuration(shape.frames / sampleRate), wavBytes(shape, bitDepth));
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
