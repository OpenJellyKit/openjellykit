import { reducePeaks, waveformPeaks, type Peaks } from '@/engines/audio-analysis';
import { synthesize } from '@/engines/tone-synth';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';

export const MIN_SIZE = { width: 100, height: 20 };
export const MAX_SIZE = { width: 4000, height: 1000 };
/** Peaks measured once per file; every drawing is reduced from these. */
export const FINE_BUCKETS = 8192;

export type Rect = { x: number; y: number; width: number; height: number };

export type Geometry = {
  width: number;
  height: number;
  color: string;
  /** Null for a transparent background. */
  background: string | null;
  /** Corner radius of every bar, 0 for square ones. */
  radius: number;
  /** Bars, for the bar styles. */
  bars: Rect[];
  /** Outline of the solid shape: along the tops left to right, back along the bottoms. */
  outline: [number, number][];
};

/** The peaks the worker measures for one file: all channels mixed, then the first two. */
export type FilePeaks = {
  mix: Peaks;
  left: Peaks;
  right: Peaks;
  channels: number;
  seconds: number;
};

/** Measures what every drawing of this audio will need. Runs in the tool's worker. */
export function measureFile(audio: { sampleRate: number; channels: Float32Array[] }): FilePeaks {
  const count = audio.channels.length;
  const mix = waveformPeaks(audio.channels, FINE_BUCKETS, 'mix');
  const left = count > 1 ? waveformPeaks(audio.channels, FINE_BUCKETS, 0) : mix;
  const right = count > 1 ? waveformPeaks(audio.channels, FINE_BUCKETS, 1) : mix;
  const frames = audio.channels[0]?.length ?? 0;
  return { mix, left, right, channels: count, seconds: frames / audio.sampleRate };
}

const HEX = /^#[0-9a-f]{6}$/i;
/** Only a plain #rrggbb colour ever reaches the SVG text. */
const safeColor = (value: string, fallback: string) =>
  HEX.test(value) ? value.toLowerCase() : fallback;

const clampSize = (value: number, min: number, max: number) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : min;

export function imageSize(options: Options): { width: number; height: number } {
  return {
    width: clampSize(options.width, MIN_SIZE.width, MAX_SIZE.width),
    height: clampSize(options.height, MIN_SIZE.height, MAX_SIZE.height),
  };
}

function barMetrics(options: Options, width: number) {
  const barWidth = clampSize(options.barWidth, 1, 50);
  const gap = clampSize(options.gap, 0, 50);
  const count = Math.max(1, Math.floor((width + gap) / (barWidth + gap)));
  return { barWidth, gap, count };
}

/** How many buckets the drawing needs: one per bar, or one per pixel for the solid style. */
export function bucketCount(options: Options): number {
  const { width } = imageSize(options);
  return options.style === 'solid' ? width : barMetrics(options, width).count;
}

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * Lays out the waveform. Each bar (or each pixel column of the solid shape)
 * spans from its bucket's lowest to highest sample around the centre line,
 * at least one pixel tall so that silence still shows as a line. With `fit`
 * the loudest peak touches the edges; without it the edges are full scale.
 */
export function waveformGeometry(fine: Peaks, options: Options): Geometry {
  const { width, height } = imageSize(options);
  const peaks = reducePeaks(fine, bucketCount(options));
  let loudest = 0;
  for (let index = 0; index < peaks.max.length; index += 1) {
    loudest = Math.max(loudest, Math.abs(peaks.max[index] ?? 0), Math.abs(peaks.min[index] ?? 0));
  }
  const scale = options.fit && loudest > 0 ? 1 / loudest : 1;
  const half = height / 2;
  const clamp = (value: number) => Math.max(-1, Math.min(1, value * scale));
  const span = (index: number) => {
    let top = half - clamp(peaks.max[index] ?? 0) * half;
    let bottom = half - clamp(peaks.min[index] ?? 0) * half;
    if (bottom - top < 1) {
      const middle = (top + bottom) / 2;
      top = middle - 0.5;
      bottom = middle + 0.5;
    }
    return { top, bottom };
  };

  const geometry: Geometry = {
    width,
    height,
    color: safeColor(options.color, '#000000'),
    background: options.transparent ? null : safeColor(options.background, '#ffffff'),
    radius: 0,
    bars: [],
    outline: [],
  };

  if (options.style === 'solid') {
    const count = peaks.max.length;
    const step = width / count;
    const tops: [number, number][] = [];
    const bottoms: [number, number][] = [];
    for (let index = 0; index < count; index += 1) {
      const { top, bottom } = span(index);
      tops.push([round(index * step), round(top)], [round((index + 1) * step), round(top)]);
      bottoms.push(
        [round(index * step), round(bottom)],
        [round((index + 1) * step), round(bottom)],
      );
    }
    geometry.outline = [...tops, ...bottoms.reverse()];
    return geometry;
  }

  const { barWidth, gap, count } = barMetrics(options, width);
  const used = count * barWidth + (count - 1) * gap;
  const offset = (width - used) / 2;
  for (let index = 0; index < count; index += 1) {
    const { top, bottom } = span(index);
    geometry.bars.push({
      x: round(offset + index * (barWidth + gap)),
      y: round(top),
      width: barWidth,
      height: round(bottom - top),
    });
  }
  geometry.radius = options.style === 'rounded' ? barWidth / 2 : 0;
  return geometry;
}

/** The geometry as a standalone SVG document. */
export function geometryToSvg(geometry: Geometry): string {
  const { width, height } = geometry;
  const parts = [
    code`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
  ];
  if (geometry.background) {
    parts.push(code`<rect width="${width}" height="${height}" fill="${geometry.background}"/>`);
  }
  if (geometry.outline.length > 0) {
    const points = geometry.outline.map(([x, y]) => code`${x},${y}`).join(' ');
    parts.push(code`<polygon points="${points}" fill="${geometry.color}"/>`);
  } else {
    parts.push(code`<g fill="${geometry.color}">`);
    for (const bar of geometry.bars) {
      const radius = round(Math.min(geometry.radius, bar.height / 2));
      const corner = radius > 0 ? code` rx="${radius}"` : '';
      parts.push(
        code`<rect x="${bar.x}" y="${bar.y}" width="${bar.width}" height="${bar.height}"${corner}/>`,
      );
    }
    parts.push(code`</g>`);
  }
  parts.push(code`</svg>`);
  return parts.join('\n');
}

export function imageName(fileName: string, format: Options['format']): string {
  return code`${baseName(fileName) || 'audio'}-waveform.${format}`;
}

/**
 * A short sound to try the tool with: six falling notes at different levels
 * over quiet pink noise, so the drawing has some shape to it.
 */
export function sampleAudio(): { sampleRate: number; channels: Float32Array[] } {
  const tones = [0, 1, 2, 3, 4, 5].map((index) => ({
    waveform: 'sine' as const,
    frequency: 440 - index * 40,
    gain: 0.15 + 0.12 * (index % 3),
    start: index * 0.5,
    end: index * 0.5 + 0.45,
  }));
  return synthesize({
    sampleRate: 22_050,
    seconds: 3,
    channels: [{ tones, noise: { color: 'pink', gain: 0.05 } }],
    ramp: 0.12,
  });
}
