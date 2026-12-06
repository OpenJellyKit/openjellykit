import { encodeWav, peak, type AudioData, type WavBitDepth } from '@/engines/audio-buffer';
import {
  BUTTERWORTH_4_Q,
  checkBand,
  filterChannels,
  type FilterBand,
} from '@/engines/audio-filters';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options, PresetId } from './options';
import { s } from './strings';

const steep = (kind: 'highpass' | 'lowpass', frequency: number): FilterBand[] =>
  BUTTERWORTH_4_Q.map((q) => ({ kind, frequency, q }));

/** The bands each named preset stands for. */
export const PRESETS: Record<Exclude<PresetId, 'custom'>, readonly FilterBand[]> = {
  'bass-boost': [{ kind: 'lowshelf', frequency: 100, gainDb: 6 }],
  'bass-cut': [{ kind: 'lowshelf', frequency: 150, gainDb: -6 }],
  'treble-boost': [{ kind: 'highshelf', frequency: 6000, gainDb: 6 }],
  'treble-cut': [{ kind: 'highshelf', frequency: 5000, gainDb: -6 }],
  voice: [
    { kind: 'highpass', frequency: 80 },
    { kind: 'peaking', frequency: 250, gainDb: -3, q: 1 },
    { kind: 'peaking', frequency: 3000, gainDb: 3, q: 1 },
  ],
  'de-mud': [{ kind: 'peaking', frequency: 300, gainDb: -5, q: 1.2 }],
  harsh: [{ kind: 'peaking', frequency: 3500, gainDb: -4, q: 1.4 }],
  rumble: steep('highpass', 80),
  smile: [
    { kind: 'lowshelf', frequency: 100, gainDb: 4 },
    { kind: 'highshelf', frequency: 8000, gainDb: 4 },
  ],
  telephone: [...steep('highpass', 300), ...steep('lowpass', 3400)],
};

/** The bands the options stand for, checked. Throws when they would change nothing. */
export function bandsFor(options: Options): FilterBand[] {
  const bands: FilterBand[] =
    options.preset === 'custom' ? customBands(options) : [...PRESETS[options.preset]];
  for (const band of bands) checkBand(band);
  if (bands.length === 0) throw new ToolError(s.flat, { detail: s.flatDetail });
  return bands;
}

function customBands(options: Options): FilterBand[] {
  const bands: FilterBand[] = [];
  if (options.lowCut) bands.push({ kind: 'highpass', frequency: options.lowCutHz });
  if (options.lowGain !== 0) {
    bands.push({ kind: 'lowshelf', frequency: options.lowFreq, gainDb: options.lowGain });
  }
  if (options.mid1Gain !== 0) {
    bands.push({
      kind: 'peaking',
      frequency: options.mid1Freq,
      gainDb: options.mid1Gain,
      q: options.mid1Q,
    });
  }
  if (options.mid2Gain !== 0) {
    bands.push({
      kind: 'peaking',
      frequency: options.mid2Freq,
      gainDb: options.mid2Gain,
      q: options.mid2Q,
    });
  }
  if (options.highGain !== 0) {
    bands.push({ kind: 'highshelf', frequency: options.highFreq, gainDb: options.highGain });
  }
  if (options.highCut) bands.push({ kind: 'lowpass', frequency: options.highCutHz });
  return bands;
}

/** The loudest peak the headroom setting allows: -0.1 dBFS. */
export const CEILING = 10 ** (-0.1 / 20);

export type Equalized = { audio: AudioData; gainDb: number };

/**
 * Filters every channel through the bands. With `headroom`, a result whose
 * peak would pass full scale is lowered as a whole to `CEILING`; `gainDb` is
 * that change (0 when none was needed).
 */
export function equalize(
  audio: AudioData,
  bands: readonly FilterBand[],
  headroom: boolean,
): Equalized {
  const channels = filterChannels(audio.channels, bands, audio.sampleRate);
  const result: AudioData = { sampleRate: audio.sampleRate, channels };
  const top = peak(result);
  if (!headroom || top <= 1) return { audio: result, gainDb: 0 };
  const gain = CEILING / top;
  for (const channel of channels) {
    for (let index = 0; index < channel.length; index += 1) {
      channel[index] = (channel[index] ?? 0) * gain;
    }
  }
  return { audio: result, gainDb: 20 * Math.log10(gain) };
}

/** Equalizes and writes the WAV, for the worker. */
export function renderEqualized(
  audio: AudioData,
  bands: readonly FilterBand[],
  headroom: boolean,
  bitDepth: WavBitDepth,
): Uint8Array {
  const { audio: result } = equalize(audio, bands, headroom);
  return encodeWav(result.channels, result.sampleRate, { bitDepth });
}

export function outputName(name: string): string {
  return code`${baseName(name) || 'audio'}-eq.wav`;
}
