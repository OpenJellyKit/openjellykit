import {
  averageSpectrum,
  dominantFrequency,
  noteOf,
  spectrogram,
  type Spectrogram,
} from '@/engines/audio-analysis';
import { synthesize } from '@/engines/tone-synth';
import { baseName } from '@/lib/files';
import { formatDuration, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** The picture: one spectrum per pixel column, so the work follows the width, not the length. */
export const PLOT = { width: 1200, height: 480 } as const;
export const MARGIN = { left: 56, right: 12, top: 8, bottom: 28 } as const;
export const IMAGE = {
  width: PLOT.width + MARGIN.left + MARGIN.right,
  height: PLOT.height + MARGIN.top + MARGIN.bottom,
} as const;
export const WINDOW_SIZES = [512, 1024, 2048, 4096, 8192] as const;
/** The window for the strongest frequency: long, for a fine reading between notes. */
const DOMINANT_WINDOW = 16_384;
const LOWEST_LOG_HZ = 20;

export type Analysis = {
  /** One grid per window size, so switching sizes needs no new work. */
  grids: Record<string, Spectrogram>;
  dominant: { frequency: number; levelDb: number } | null;
  seconds: number;
  sampleRate: number;
  channels: number;
};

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
  return {
    grids,
    dominant: dominantFrequency(average.db, average.binHz),
    seconds: frames / audio.sampleRate,
    sampleRate: audio.sampleRate,
    channels: count,
  };
}

/** The top of the picture in Hz: the chosen limit, or half the sample rate if lower. */
export function upperFrequency(options: Options, sampleRate: number): number {
  const nyquist = sampleRate / 2;
  return options.upper === 'full' ? nyquist : Math.min(nyquist, Number(options.upper));
}

/** The frequency at the centre of pixel row `row` (0 at the top). */
export function rowFrequency(row: number, options: Options, sampleRate: number): number {
  const top = upperFrequency(options, sampleRate);
  const fraction = 1 - (row + 0.5) / PLOT.height;
  if (options.scale === 'linear') return fraction * top;
  const bottom = Math.min(LOWEST_LOG_HZ, top / 2);
  return bottom * (top / bottom) ** fraction;
}

type Rgb = readonly [number, number, number];
const MAPS: Record<Options['colorMap'], readonly Rgb[]> = {
  ember: [
    [0, 0, 0],
    [59, 10, 69],
    [179, 32, 42],
    [242, 140, 40],
    [255, 244, 176],
  ],
  ocean: [
    [0, 0, 0],
    [10, 26, 74],
    [31, 95, 139],
    [63, 181, 176],
    [230, 255, 247],
  ],
  gray: [
    [0, 0, 0],
    [255, 255, 255],
  ],
  paper: [
    [255, 255, 255],
    [0, 0, 0],
  ],
};

/** The colour for a level from 0 (quietest shown) to 1 (full scale), between evenly spaced stops. */
export function colorAt(map: Options['colorMap'], level: number): Rgb {
  const stops = MAPS[map];
  const position = Math.min(1, Math.max(0, level)) * (stops.length - 1);
  const index = Math.min(stops.length - 2, Math.floor(position));
  const t = position - index;
  const from = stops[index] ?? [0, 0, 0];
  const to = stops[index + 1] ?? from;
  return [
    Math.round(from[0] + (to[0] - from[0]) * t),
    Math.round(from[1] + (to[1] - from[1]) * t),
    Math.round(from[2] + (to[2] - from[2]) * t),
  ];
}

/** The colour of silence in a map, for the margins and the area above the file's limit. */
export const backgroundOf = (map: Options['colorMap']): Rgb => colorAt(map, 0);

/**
 * Paints the plot area as RGBA pixels: each column is one spectrum, each row
 * reads the level at its frequency (interpolated between bins), and the level
 * picks a colour from `range` dB below full scale up to full scale.
 */
export function renderPlot(
  grid: Spectrogram,
  options: Options,
  sampleRate: number,
): Uint8ClampedArray<ArrayBuffer> {
  const { width, height } = PLOT;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const range = Math.max(1, options.range);
  const rows = Array.from({ length: height }, (_, row) => {
    const bin = Math.min(grid.bins - 1, rowFrequency(row, options, sampleRate) / grid.binHz);
    const low = Math.floor(bin);
    return { low, high: Math.min(grid.bins - 1, low + 1), t: bin - low };
  });
  const palette = Array.from({ length: 256 }, (_, index) => colorAt(options.colorMap, index / 255));
  for (let column = 0; column < Math.min(width, grid.columns); column += 1) {
    const base = column * grid.bins;
    for (let row = 0; row < height; row += 1) {
      const { low, high, t } = rows[row] ?? { low: 0, high: 0, t: 0 };
      const a = grid.data[base + low] ?? -200;
      const b = grid.data[base + high] ?? -200;
      const db = a + (b - a) * t;
      const level = Math.min(1, Math.max(0, (db + range) / range));
      const [red, green, blue] = palette[Math.round(level * 255)] ?? [0, 0, 0];
      const offset = (row * width + column) * 4;
      pixels[offset] = red;
      pixels[offset + 1] = green;
      pixels[offset + 2] = blue;
      pixels[offset + 3] = 255;
    }
  }
  return pixels;
}

export type Tick = { position: number; label: string };

const frequencyLabel = (hz: number) =>
  hz >= 1000 ? s.kHzLabel(formatNumber(hz / 1000, 1)) : formatNumber(hz, 0);

/** Frequency gridlines: octaves of 1 kHz down to 31.25 Hz on a log scale, round steps on a linear one. */
export function frequencyTicks(options: Options, sampleRate: number): Tick[] {
  const top = upperFrequency(options, sampleRate);
  const candidates: number[] = [];
  if (options.scale === 'log') {
    for (const hz of [50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000]) {
      candidates.push(hz);
    }
  } else {
    const step = [500, 1000, 2000, 5000, 10_000, 20_000].find((size) => top / size <= 8) ?? 50_000;
    for (let hz = step; hz < top; hz += step) candidates.push(hz);
  }
  const bottom = options.scale === 'log' ? Math.min(LOWEST_LOG_HZ, top / 2) : 0;
  return candidates
    .filter((hz) => hz > bottom && hz < top)
    .map((hz) => {
      const fraction =
        options.scale === 'log' ? Math.log(hz / bottom) / Math.log(top / bottom) : hz / top;
      return {
        position: Math.round((1 - fraction) * PLOT.height * 10) / 10,
        label: frequencyLabel(hz),
      };
    });
}

/** Time gridlines at a round step that gives at most about ten of them. */
export function timeTicks(seconds: number): Tick[] {
  if (!(seconds > 0)) return [];
  const step =
    [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((size) => seconds / size <= 10) ??
    900;
  const ticks: Tick[] = [];
  for (let time = 0; time <= seconds + 1e-9; time += step) {
    const at = Math.round(time * 1000) / 1000;
    ticks.push({
      position: Math.round((at / seconds) * PLOT.width * 10) / 10,
      label: step >= 60 ? formatDuration(at) : s.secondsLabel(formatNumber(at, 2)),
    });
  }
  return ticks;
}

export function spectrogramReadout(analysis: Analysis, options: Options): Readout {
  const grid = analysis.grids[options.windowSize];
  const dominant = analysis.dominant;
  const note = dominant ? noteOf(dominant.frequency) : null;
  const noteText = note ? s.noteName(note.name, note.octave, note.cents) : '–';
  const facts = {
    kind: 'rows' as const,
    rows: [
      { label: s.length, value: formatDuration(analysis.seconds) },
      { label: s.sampleRate, value: s.hz(formatNumber(analysis.sampleRate, 0)) },
      { label: s.channels, value: formatNumber(analysis.channels, 0) },
      { label: s.resolution, value: s.hz(formatNumber(grid?.binHz ?? 0, 2)) },
      { label: s.timeStep, value: s.ms(formatNumber((grid?.secondsPerColumn ?? 0) * 1000, 1)) },
    ],
  };
  const notes: Readout['sections'] = [];
  if (analysis.channels > 1) notes.push({ kind: 'note', tone: 'neutral', text: s.mixedNote });
  if (options.upper !== 'full' && Number(options.upper) > analysis.sampleRate / 2) {
    notes.push({
      kind: 'note',
      tone: 'info',
      text: s.upperAboveNyquist(formatNumber(analysis.sampleRate / 2, 0)),
    });
  }
  if (!dominant) {
    return { summary: { tone: 'warn', text: s.silent }, sections: [facts, ...notes] };
  }
  const frequency = formatNumber(dominant.frequency, 1);
  return {
    summary: { tone: 'ok', text: s.summary(frequency, noteText) },
    sections: [
      {
        kind: 'stats',
        stats: [
          {
            label: s.strongest,
            value: s.hz(frequency),
            hint: s.levelOf(formatNumber(dominant.levelDb, 1)),
          },
          { label: s.nearestNote, value: noteText },
        ],
      },
      facts,
      ...notes,
    ],
  };
}

export function imageName(fileName: string): string {
  return code`${baseName(fileName) || 'audio'}-spectrogram.png`;
}

/**
 * A sound that shows what a spectrogram is for: a rising sweep, then a chord
 * of three notes over quiet noise.
 */
export function sampleAudio(): { sampleRate: number; channels: Float32Array[] } {
  return synthesize({
    sampleRate: 22_050,
    seconds: 4,
    channels: [
      {
        tones: [
          { waveform: 'sine', frequency: 100, endFrequency: 8000, gain: 0.4, end: 2 },
          { waveform: 'sine', frequency: 440, gain: 0.2, start: 2.2, end: 4 },
          { waveform: 'sine', frequency: 554.37, gain: 0.15, start: 2.2, end: 4 },
          { waveform: 'triangle', frequency: 659.26, gain: 0.15, start: 2.2, end: 4 },
        ],
        noise: { color: 'pink', gain: 0.02 },
      },
    ],
    ramp: 0.02,
  });
}
