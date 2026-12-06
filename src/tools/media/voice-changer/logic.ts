import {
  PREVIEW_SECONDS,
  maxFilterFrequency,
  wavBytes,
  type ChainShape,
  type EffectChain,
  type SourceFacts,
} from '@/engines/audio-effects';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { formatDuration, formatNumber } from '@/lib/format';
import { code } from '@/lib/strings';
import type { Options, Voice } from './options';
import { s } from './strings';

/** The longest file taken, in minutes: voice clips, with room for a long take. */
export const MAX_MINUTES = 15;
export const MAX_SECONDS = MAX_MINUTES * 60;
/** A recording made in the page stops by itself after this long. */
export const MAX_RECORDING_MINUTES = 10;
export const MAX_RECORDING_BYTES = 64 * 1024 * 1024;
/** Every voice ends in a limiter with this ceiling, so nothing clips. */
export const CEILING_DB = -1;

export const VOICES: readonly Voice[] = ['deep', 'chipmunk', 'robot', 'echo', 'radio', 'hall'];

/** The strength as a fraction from 0 to 1. */
export function strengthOf({ strength }: Pick<Options, 'strength'>): number {
  if (!(Number.isInteger(strength) && strength >= 0 && strength <= 100)) {
    throw new ToolError(s.badStrength);
  }
  return strength / 100;
}

/** Semitones for deep and chipmunk: 3 at strength 0, 9 at strength 100. */
export const pitchSteps = (amount: number): number => Math.round((3 + 6 * amount) * 100) / 100;

/**
 * The effect chain of a voice at a strength. Filter corners are kept below
 * the file's Nyquist frequency, so a low-rate recording still works.
 */
export function voiceChain(
  options: Pick<Options, 'voice' | 'strength'>,
  sampleRate: number,
): EffectChain {
  if (!VOICES.includes(options.voice)) throw new ToolError(s.badVoice);
  const amount = strengthOf(options);
  const top = Math.floor(maxFilterFrequency(sampleRate) * 0.9);
  const hz = (frequency: number) => Math.min(frequency, top);
  const limit = { effect: 'limit', params: { ceilingDb: CEILING_DB } } as const;
  switch (options.voice) {
    case 'deep':
      return [{ effect: 'pitch', params: { semitones: -pitchSteps(amount) } }, limit];
    case 'chipmunk':
      return [{ effect: 'pitch', params: { semitones: pitchSteps(amount) } }, limit];
    case 'robot':
      // A low carrier makes the buzz; a short echo with feedback adds a metallic ring.
      return [
        { effect: 'ringMod', params: { frequency: 60 - 20 * amount, mix: 0.6 + 0.4 * amount } },
        { effect: 'echo', params: { time: 0.011, feedback: 0.3 + 0.3 * amount, mix: 0.35 } },
        { effect: 'filter', params: { type: 'highpass', frequency: hz(90) } },
        limit,
      ];
    case 'echo':
      return [
        {
          effect: 'echo',
          params: {
            time: 0.15 + 0.3 * amount,
            feedback: 0.2 + 0.4 * amount,
            mix: 0.3 + 0.15 * amount,
          },
        },
        limit,
      ];
    case 'radio': {
      // A narrow band, a nasal bump and gentle saturation: a small loudspeaker.
      const low = hz(300 + 300 * amount);
      const high = hz(3400 - 1200 * amount);
      return [
        { effect: 'filter', params: { type: 'highpass', frequency: low } },
        { effect: 'filter', params: { type: 'highpass', frequency: low } },
        { effect: 'filter', params: { type: 'lowpass', frequency: high } },
        { effect: 'filter', params: { type: 'lowpass', frequency: high } },
        { effect: 'filter', params: { type: 'peaking', frequency: hz(1500), q: 1, gainDb: 5 } },
        { effect: 'saturate', params: { drive: 1.5 + 6.5 * amount } },
        { effect: 'gain', params: { db: 4 } },
        limit,
      ];
    }
    case 'hall':
      return [
        {
          effect: 'reverb',
          params: {
            size: 0.5 + 0.5 * amount,
            decay: 1 + 4 * amount,
            damping: 0.35,
            mix: 0.25 + 0.3 * amount,
            preDelay: 0.02,
          },
        },
        limit,
      ];
  }
}

/** "interview.m4a" with the robot voice -> "interview-robot.wav". */
export function outputName(name: string, voice: Voice): string {
  return code`${baseName(name) || 'voice'}-${voice}.wav`;
}

/** The line under the settings: what the file will be. */
export function describeResult(
  shape: ChainShape,
  sampleRate: number,
  bitDepth: Options['bitDepth'],
) {
  return s.willMake(bitDepth, formatDuration(shape.frames / sampleRate), wavBytes(shape, bitDepth));
}

/** The facts about the loaded file. */
export function describeSource(facts: SourceFacts): string {
  return s.facts(
    formatDuration(facts.seconds),
    formatNumber(facts.sampleRate / 1000, 1),
    facts.channels,
  );
}

/** The latest moment a full-length preview can start, in whole seconds. */
export const latestPreviewStart = (seconds: number): number =>
  Math.max(0, Math.floor(seconds - PREVIEW_SECONDS));

/** The stretch a preview from `start` covers, for its caption. */
export function previewCaption(start: number, seconds: number): string {
  const from = Math.min(Math.max(0, start), latestPreviewStart(seconds));
  const to = Math.min(seconds, from + PREVIEW_SECONDS);
  return s.previewOf(formatDuration(from), formatDuration(to));
}
