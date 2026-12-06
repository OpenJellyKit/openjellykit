import {
  MAX_RATE,
  MIN_RATE,
  checkBudget,
  countClipped,
  dbToGain,
  encodeWav,
  fade,
  frameCount,
  gainToDb,
  peak,
  resample,
  type AudioData,
  type FadeCurve,
  type WavBitDepth,
} from '@/engines/audio-buffer';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export const MAX_TRACKS = 8;
export const MAX_OFFSET_SECONDS = 600;
export const MAX_FADE_SECONDS = 600;
export const MIN_GAIN_DB = -60;
export const MAX_GAIN_DB = 12;

/**
 * Every track is held decoded (32-bit samples) on the page, copied once to the
 * worker for a mix, and the result and its WAV are held as well. Eight minutes
 * of 48 kHz stereo is 184 MB of samples: the tracks together, and the result,
 * are each kept under that so the whole job stays well inside what a phone
 * browser gives one tab.
 */
export const BUDGET_MINUTES = 8;
export const MAX_SAMPLES = BUDGET_MINUTES * 60 * 48_000 * 2;

export type TrackSettings = {
  /** Seconds from the start of the mix. Negative: the track's first seconds are left out. */
  offset: number;
  /** Volume change in dB. */
  gainDb: number;
  /** Seconds of fade-in from where the track is first heard. */
  fadeIn: number;
  /** Seconds of fade-out to the track's end. */
  fadeOut: number;
  mute: boolean;
  solo: boolean;
};

export const DEFAULT_SETTINGS: TrackSettings = {
  offset: 0,
  gainDb: 0,
  fadeIn: 0,
  fadeOut: 0,
  mute: false,
  solo: false,
};

/** What the layout needs to know about a track: no samples. */
export type TrackShape = {
  name: string;
  sampleRate: number;
  channels: number;
  frames: number;
  settings: TrackSettings;
};

export type MixTrack = { name: string; audio: AudioData; settings: TrackSettings };

export type MixOptions = {
  /** The rate of the result; null for the highest rate among the tracks that are heard. */
  sampleRate: number | null;
  curve: FadeCurve;
  /** Lower the whole mix just enough when the sum passes full scale. */
  autoLower: boolean;
};

/** Where one track sits in the result, in frames at the result's rate. */
export type TrackPlacement = {
  index: number;
  name: string;
  heard: boolean;
  /** Its length at the result's rate. */
  frames: number;
  /** Frames cut from its start by a negative offset. */
  skip: number;
  /** First frame of the result it is heard in. */
  start: number;
  /** One past the last frame of the result it is heard in. */
  end: number;
  fadeIn: number;
  fadeOut: number;
  /** A fade was longer than the part of the track that is heard, and now covers all of it. */
  fadeInClamped: boolean;
  fadeOutClamped: boolean;
};

export type MixLayout = {
  sampleRate: number;
  channels: number;
  frames: number;
  tracks: TrackPlacement[];
};

export type MixReport = {
  sampleRate: number;
  channels: number;
  frames: number;
  seconds: number;
  heardTracks: number;
  /** The peak of the plain sum, before any lowering (1 is full scale). */
  peakBefore: number;
  /** The peak of what is written. */
  peak: number;
  /** How far the whole mix was lowered, in dB (0 when it was not). */
  loweredDb: number;
  /** Samples beyond full scale in what is written (each channel counted). */
  clippedSamples: number;
};

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function checkSettings(name: string, settings: TrackSettings): void {
  const { offset, gainDb, fadeIn, fadeOut } = settings;
  if (!isNumber(offset) || Math.abs(offset) > MAX_OFFSET_SECONDS) {
    throw new ToolError(s.badOffset(name, MAX_OFFSET_SECONDS));
  }
  if (!isNumber(gainDb) || gainDb < MIN_GAIN_DB || gainDb > MAX_GAIN_DB) {
    throw new ToolError(s.badGain(name, MIN_GAIN_DB, MAX_GAIN_DB));
  }
  for (const seconds of [fadeIn, fadeOut]) {
    if (!isNumber(seconds) || seconds < 0 || seconds > MAX_FADE_SECONDS) {
      throw new ToolError(s.badFade(name, MAX_FADE_SECONDS));
    }
  }
}

/** Heard: not muted, and one of the soloed tracks when any track is soloed. Mute wins over solo. */
export function heardFlags(settings: readonly TrackSettings[]): boolean[] {
  const anySolo = settings.some((track) => track.solo);
  return settings.map((track) => !track.mute && (!anySolo || track.solo));
}

/** Frames a track of `frames` at `from` Hz has once resampled to `to` Hz (as the engine does it). */
export function framesAt(frames: number, from: number, to: number): number {
  return from === to ? frames : Math.round(frames / (from / to));
}

/**
 * Works out where every track sits, the length, rate and channel count of the
 * result, without touching a sample. An offset is rounded once, to the nearest
 * frame at the result's rate. Throws a ToolError, naming the track, for any
 * setting out of range.
 */
export function planMix(shapes: readonly TrackShape[], options: MixOptions): MixLayout {
  if (shapes.length === 0) throw new ToolError(s.noTracks);
  if (shapes.length > MAX_TRACKS) throw new ToolError(s.tooManyTracks(MAX_TRACKS));
  for (const shape of shapes) checkSettings(shape.name, shape.settings);
  const heard = heardFlags(shapes.map((shape) => shape.settings));
  const audible = shapes.filter((_, index) => heard[index]);
  if (audible.length === 0) throw new ToolError(s.nothingHeard);

  const rate = options.sampleRate ?? Math.max(...audible.map((shape) => shape.sampleRate));
  if (!(rate >= MIN_RATE && rate <= MAX_RATE)) throw new ToolError(s.badRate);
  const channels = Math.max(...audible.map((shape) => shape.channels));

  const tracks = shapes.map((shape, index): TrackPlacement => {
    const frames = framesAt(shape.frames, shape.sampleRate, rate);
    const offset = Math.round(shape.settings.offset * rate);
    const skip = offset < 0 ? -offset : 0;
    const start = offset < 0 ? 0 : offset;
    const length = frames - skip;
    const isHeard = heard[index] ?? false;
    if (isHeard && length <= 0) throw new ToolError(s.startsTooEarly(shape.name));
    const fadeIn = Math.round(shape.settings.fadeIn * rate);
    const fadeOut = Math.round(shape.settings.fadeOut * rate);
    const heardLength = Math.max(0, length);
    return {
      index,
      name: shape.name,
      heard: isHeard,
      frames,
      skip,
      start,
      end: start + heardLength,
      fadeIn: Math.min(fadeIn, heardLength),
      fadeOut: Math.min(fadeOut, heardLength),
      fadeInClamped: fadeIn > heardLength,
      fadeOutClamped: fadeOut > heardLength,
    };
  });

  const frames = Math.max(...tracks.filter((track) => track.heard).map((track) => track.end));
  if (frames * channels > MAX_SAMPLES) throw new ToolError(s.resultTooLong(BUDGET_MINUTES));
  return { sampleRate: rate, channels, frames, tracks };
}

/** The shape of decoded audio, for `planMix`. */
export function shapeOf(name: string, audio: AudioData, settings: TrackSettings): TrackShape {
  return {
    name,
    sampleRate: audio.sampleRate,
    channels: audio.channels.length,
    frames: frameCount(audio),
    settings,
  };
}

/** True when adding `samples` (frames × channels) keeps the decoded tracks within the budget. */
export function fitsBudget(heldSamples: number, samples: number): boolean {
  return heldSamples + samples <= MAX_SAMPLES;
}

/** The words the decoder refuses audio over its own memory budget with. */
function decoderBudgetMessage(): string | null {
  try {
    checkBudget(Number.MAX_SAFE_INTEGER);
  } catch (error) {
    if (error instanceof ToolError) return error.message;
  }
  return null;
}

/**
 * The decoder refuses audio past its own budget, which is larger than this
 * tool's, and names that larger limit. A refusal like that is reported with
 * this tool's limit instead; every other error is returned as it is.
 */
export function trackError(error: unknown): unknown {
  if (error instanceof ToolError && error.message === decoderBudgetMessage()) {
    return new ToolError(s.overBudget(BUDGET_MINUTES), {
      detail: s.overBudgetDetail,
      cause: error,
    });
  }
  return error;
}

/** The fade curve over `frames` frames, from the engine: in rises from 0, out falls to 0. */
function envelope(frames: number, rate: number, curve: FadeCurve, way: 'in' | 'out') {
  if (frames === 0) return new Float32Array(0);
  const ones: AudioData = { sampleRate: rate, channels: [new Float32Array(frames).fill(1)] };
  const seconds = frames / rate;
  const shaped = fade(ones, {
    fadeIn: way === 'in' ? seconds : 0,
    fadeOut: way === 'out' ? seconds : 0,
    curve,
  });
  return shaped.channels[0] ?? new Float32Array(frames);
}

export type MixProgress = (done: number, total: number) => void;

/**
 * Sums the heard tracks sample by sample at their offsets. A track at another
 * rate is resampled to the result's; a mono track goes to every channel (it is
 * centred); a track with more channels fills its own, and channels it lacks
 * stay silent. A sample that is not a finite number counts as silence. Each track's fades and gain are applied as it is added. If the
 * sum passes full scale and `autoLower` is on, every sample is divided by the
 * peak, so the peak becomes exactly full scale or just under.
 */
export function mixTracks(
  tracks: readonly MixTrack[],
  options: MixOptions,
  onProgress?: MixProgress,
): { audio: AudioData; report: MixReport } {
  const layout = planMix(
    tracks.map((track) => shapeOf(track.name, track.audio, track.settings)),
    options,
  );
  const { sampleRate: rate, frames } = layout;
  const out = Array.from({ length: layout.channels }, () => new Float32Array(frames));
  const heard = layout.tracks.filter((placement) => placement.heard);

  heard.forEach((placement, done) => {
    onProgress?.(done, heard.length);
    const track = tracks[placement.index];
    if (!track) return;
    const audio = track.audio.sampleRate === rate ? track.audio : resample(track.audio, rate);
    const gain = dbToGain(track.settings.gainDb);
    const length = placement.end - placement.start;
    const rise = envelope(placement.fadeIn, rate, options.curve, 'in');
    const fall = envelope(placement.fadeOut, rate, options.curve, 'out');
    const fallFrom = length - placement.fadeOut;
    out.forEach((target, channelIndex) => {
      const source = audio.channels.length === 1 ? audio.channels[0] : audio.channels[channelIndex];
      if (!source) return;
      for (let k = 0; k < length; k += 1) {
        const raw = source[placement.skip + k] ?? 0;
        // A float WAV can hold infinities or NaN; one of them would turn the
        // peak, and so the whole lowered mix, into NaN. They count as silence.
        let value = Number.isFinite(raw) ? raw * gain : 0;
        if (k < placement.fadeIn) value *= rise[k] ?? 1;
        if (k >= fallFrom) value *= fall[k - fallFrom] ?? 1;
        const at = placement.start + k;
        target[at] = (target[at] ?? 0) + value;
      }
    });
  });
  onProgress?.(heard.length, heard.length);

  const mix: AudioData = { sampleRate: rate, channels: out };
  const peakBefore = peak(mix);
  let loweredDb = 0;
  if (options.autoLower && peakBefore > 1) {
    // Dividing (not multiplying by 1 / peak) keeps every sample at or under full scale.
    for (const channel of out) {
      for (let index = 0; index < channel.length; index += 1) {
        channel[index] = (channel[index] ?? 0) / peakBefore;
      }
    }
    loweredDb = gainToDb(peakBefore);
  }
  return {
    audio: mix,
    report: {
      sampleRate: rate,
      channels: out.length,
      frames,
      seconds: frames / rate,
      heardTracks: heard.length,
      peakBefore,
      peak: peak(mix),
      loweredDb,
      clippedSamples: countClipped(mix),
    },
  };
}

export type MixOutput = MixOptions & { bitDepth: WavBitDepth };

/** Mixes and writes the result as WAV. */
export function renderMix(
  tracks: readonly MixTrack[],
  output: MixOutput,
  onProgress?: MixProgress,
): { wav: Uint8Array; report: MixReport } {
  const { audio, report } = mixTracks(tracks, output, onProgress);
  return {
    wav: encodeWav(audio.channels, audio.sampleRate, { bitDepth: output.bitDepth }),
    report,
  };
}

const BYTES_PER_SAMPLE: Record<WavBitDepth, number> = { '16': 2, '24': 3, '32f': 4 };

/** The size of the WAV the layout makes: a 44-byte header and the samples. */
export function wavBytes(layout: MixLayout, bitDepth: WavBitDepth): number {
  return 44 + layout.frames * layout.channels * BYTES_PER_SAMPLE[bitDepth];
}

/** Moves the item at `from` one place up (-1) or down (+1); an unchanged copy when it cannot. */
export function move<T>(items: readonly T[], from: number, by: -1 | 1): T[] {
  const to = from + by;
  if (from < 0 || from >= items.length || to < 0 || to >= items.length) return [...items];
  const next = [...items];
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}

export const OUTPUT_NAME = 'mix.wav';

/** The mix settings from the options. */
export function outputFrom(options: {
  sampleRate: 'highest' | '44100' | '48000';
  curve: FadeCurve;
  autoLower: boolean;
  bitDepth: WavBitDepth;
}): MixOutput {
  return {
    sampleRate: options.sampleRate === 'highest' ? null : Number(options.sampleRate),
    curve: options.curve,
    autoLower: options.autoLower,
    bitDepth: options.bitDepth,
  };
}
