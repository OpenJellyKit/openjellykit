import {
  applyGain,
  changeSpeed,
  countClipped,
  durationOf,
  fade,
  normalize,
  peak,
  remixChannels,
  resample,
  reverse,
  trim,
  type AudioData,
  type ChannelMode,
  type FadeCurve,
} from './dsp';
import { joinClips, type Transition } from './join';
import { removeSilence, type SilenceScope } from './silence';
import { pitchShift, timeStretch } from './stretch';
import { encodeWav, type WavBitDepth } from './wav';

/** One processing step, as plain data so that it can be sent to a worker. */
export type AudioOp =
  | { op: 'gain'; db: number }
  | { op: 'fade'; fadeIn: number; fadeOut: number; curve: FadeCurve }
  | { op: 'normalize'; peakDb: number }
  | { op: 'reverse' }
  | { op: 'channels'; mode: ChannelMode }
  | { op: 'trim'; start: number; end: number | null }
  | { op: 'speed'; factor: number }
  | { op: 'tempo'; factor: number }
  | { op: 'pitch'; semitones: number }
  | {
      op: 'silence';
      thresholdDb: number;
      minSilence: number;
      keep: number;
      scope: SilenceScope;
    };

export type WavOutput = {
  bitDepth: WavBitDepth;
  /** Resample to this rate at the end. Left out, the audio keeps its rate. */
  sampleRate?: number;
};

/** Facts about a render, for a tool to word as it likes. */
export type RenderReport = {
  sampleRate: number;
  channels: number;
  seconds: number;
  /** Peaks as gain factors (1 is full scale). */
  inputPeak: number;
  outputPeak: number;
  /** Samples beyond full scale in the result: clipped in 16 and 24-bit files, kept in float. */
  clippedSamples: number;
  /** The gain a normalize step applied, in dB. */
  normalizeGainDb?: number;
  /** What a silence step took out. */
  silence?: { removedSeconds: number; cuts: number };
};

export type RenderResult = { wav: Uint8Array; report: RenderReport };

/** Runs the steps in order. Pure: the input is not changed. */
export function applyOps(
  audio: AudioData,
  ops: readonly AudioOp[],
): { audio: AudioData; normalizeGainDb?: number; silence?: RenderReport['silence'] } {
  let current = audio;
  let normalizeGainDb: number | undefined;
  let silence: RenderReport['silence'];
  for (const step of ops) {
    switch (step.op) {
      case 'gain':
        current = applyGain(current, step.db);
        break;
      case 'fade':
        current = fade(current, step);
        break;
      case 'normalize': {
        const result = normalize(current, step.peakDb);
        current = result.audio;
        normalizeGainDb = result.gainDb;
        break;
      }
      case 'reverse':
        current = reverse(current);
        break;
      case 'channels':
        current = remixChannels(current, step.mode);
        break;
      case 'trim':
        current = trim(current, step.start, step.end);
        break;
      case 'speed':
        current = changeSpeed(current, step.factor);
        break;
      case 'tempo':
        current = timeStretch(current, step.factor);
        break;
      case 'pitch':
        current = pitchShift(current, step.semitones);
        break;
      case 'silence': {
        const result = removeSilence(current, step);
        current = result.audio;
        silence = { removedSeconds: result.removedSeconds, cuts: result.cuts };
        break;
      }
    }
  }
  return { audio: current, normalizeGainDb, silence };
}

/** Applies the steps, resamples if asked, and encodes the result as WAV. */
export function render(audio: AudioData, ops: readonly AudioOp[], output: WavOutput): RenderResult {
  const inputPeak = peak(audio);
  const processed = applyOps(audio, ops);
  return encode(processed.audio, output, inputPeak, {
    normalizeGainDb: processed.normalizeGainDb,
    silence: processed.silence,
  });
}

/** Joins clips (see `joinClips`) at `output.sampleRate` or the highest rate among them, and encodes. */
export function renderJoin(
  clips: readonly AudioData[],
  transition: Transition,
  output: WavOutput,
): RenderResult {
  const inputPeak = Math.max(0, ...clips.map(peak));
  return encode(joinClips(clips, transition, output.sampleRate), output, inputPeak, {});
}

function encode(
  audio: AudioData,
  output: WavOutput,
  inputPeak: number,
  extra: Pick<RenderReport, 'normalizeGainDb' | 'silence'>,
): RenderResult {
  let result = audio;
  if (output.sampleRate !== undefined && output.sampleRate !== result.sampleRate) {
    result = resample(result, output.sampleRate);
  }
  const wav = encodeWav(result.channels, result.sampleRate, { bitDepth: output.bitDepth });
  return {
    wav,
    report: {
      sampleRate: result.sampleRate,
      channels: result.channels.length,
      seconds: durationOf(result),
      inputPeak,
      outputPeak: peak(result),
      clippedSamples: countClipped(result),
      ...extra,
    },
  };
}
