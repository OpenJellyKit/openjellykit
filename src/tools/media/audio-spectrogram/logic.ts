import {
  averageSpectrum,
  dominantFrequency,
  noteOf,
  spectrogram,
  type Spectrogram,
} from '@/engines/audio-analysis';
import { synthesize } from '@/engines/tone-synth';
import { PLOT, SAMPLE_SPEC, WINDOW_SIZES, type Analysis } from './view';

export {
  IMAGE,
  MARGIN,
  PLOT,
  SAMPLE_SPEC,
  WINDOW_SIZES,
  backgroundOf,
  colorAt,
  frequencyTicks,
  imageName,
  renderPlot,
  rowFrequency,
  spectrogramReadout,
  timeTicks,
  upperFrequency,
  type Analysis,
  type Tick,
} from './view';

/** The window for the strongest frequency: long, for a fine reading between notes. */
const DOMINANT_WINDOW = 16_384;

/** Mixes the channels and measures everything the picture and readout need. Runs in a worker. */
export function analyse(audio: { sampleRate: number; channels: Float32Array[] }): Analysis {
  const count = audio.channels.length;
  const frames = audio.channels[0]?.length ?? 0;
  let mono = audio.channels[0] ?? new Float32Array(0);
  if (count > 1) {
    mono = new Float32Array(frames);
    for (const channel of audio.channels) {
      for (let index = 0; index < frames; index += 1) {
        mono[index] = (mono[index] ?? 0) + (channel[index] ?? 0) / count;
      }
    }
  }
  const grids: Record<string, Spectrogram> = {};
  for (const windowSize of WINDOW_SIZES) {
    grids[String(windowSize)] = spectrogram(mono, audio.sampleRate, {
      windowSize,
      columns: PLOT.width,
    });
  }
  const average = averageSpectrum(mono, audio.sampleRate, {
    windowSize: DOMINANT_WINDOW,
    maxFrames: 256,
  });
  const peak = dominantFrequency(average.db, average.binHz);
  return {
    grids,
    dominant: peak ? { ...peak, note: noteOf(peak.frequency) } : null,
    seconds: frames / audio.sampleRate,
    sampleRate: audio.sampleRate,
    channels: count,
  };
}

/**
 * A sound that shows what a spectrogram is for: a rising sweep, then a chord
 * of three notes over quiet noise.
 */
export function sampleAudio(): { sampleRate: number; channels: Float32Array[] } {
  return synthesize(SAMPLE_SPEC);
}
