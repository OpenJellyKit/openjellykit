import { mix, seededRandom } from '@/engines/css-effects';
import { num, polylinePath, smoothPath, svgDataUri, type Point } from '@/engines/svg-shape';
import { code } from '@/lib/strings';
import type { Options } from './options';

export type WaveLayer = { color: string; d: string };

export type WaveSize = { width: number; height: number };

const SAMPLES_PER_WAVE = 8;

/** The value forced into range; something that is not a number becomes the fallback. */
function bounded(value: number, min: number, max: number, fallback: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function whole(value: number, min: number, max: number, fallback: number): number {
  return Math.round(bounded(value, min, max, fallback));
}

/** The drawing size, forced into range, in whole pixels. */
export function waveSize(options: Pick<Options, 'width' | 'height'>): WaveSize {
  return {
    width: whole(options.width, 100, 3840, 1440),
    height: whole(options.height, 20, 1200, 320),
  };
}

type Settings = WaveSize & {
  layers: number;
  amplitude: number;
  frequency: number;
  seed: number;
};

function settingsOf(options: Options): Settings {
  return {
    ...waveSize(options),
    layers: whole(options.layers, 1, 6, 3),
    amplitude: bounded(options.amplitude, 0, 90, 30) / 100,
    // Half-wave steps keep the ends of a divider meeting the edges at the same height.
    frequency: Math.round(bounded(options.frequency, 0.5, 12, 2) * 2) / 2,
    seed: whole(options.seed, 1, 999_999, 1),
  };
}

/** Points along the wave's edge, from the left side to the right side. */
function edgePoints(
  shape: Options['shape'],
  width: number,
  frequency: number,
  y: (x: number) => number,
  phase: number,
): Point[] {
  if (shape === 'smooth') {
    const count = Math.max(2, Math.ceil(frequency * SAMPLES_PER_WAVE));
    return Array.from({ length: count + 1 }, (_, i) => {
      const x = (width * i) / count;
      return { x, y: y(x) };
    });
  }
  if (shape === 'peaks') {
    // The crests and troughs, where the sine turns: angle = π/2 + kπ.
    const points: Point[] = [{ x: 0, y: y(0) }];
    const halfWave = width / (2 * frequency);
    const first = ((Math.PI / 2 - phase) / (2 * Math.PI)) * (width / frequency);
    let start = first - Math.ceil(first / halfWave) * halfWave;
    while (start <= 0) start += halfWave;
    for (let x = start; x < width; x += halfWave) points.push({ x, y: y(x) });
    points.push({ x: width, y: y(width) });
    return points;
  }
  // Steps: four flat treads per wave, each at the height of the wave in its middle.
  const treads = Math.max(2, Math.round(frequency * 4));
  const points: Point[] = [];
  for (let i = 0; i < treads; i += 1) {
    const left = (width * i) / treads;
    const right = (width * (i + 1)) / treads;
    const level = y((left + right) / 2);
    points.push({ x: left, y: level }, { x: right, y: level });
  }
  return points;
}

/** The layers, back first. Each is a filled path from the wave to the chosen edge. */
export function waveLayers(options: Options): WaveLayer[] {
  const { width, height, layers, amplitude, frequency, seed } = settingsOf(options);
  const random = seededRandom(seed);
  const crest = amplitude * height;
  const top = options.edge === 'top';
  const result: WaveLayer[] = [];

  for (let i = 0; i < layers; i += 1) {
    const phase = random() * Math.PI * 2;
    // Every layer but the front one varies a little in height, so the stack looks natural.
    const scale = i === layers - 1 ? 1 : 0.7 + random() * 0.3;
    const centre = crest / 2 + ((height - crest) * (i + 1)) / (layers + 1);
    const half = (crest * scale) / 2;
    const y = (x: number) => {
      const value = centre + half * Math.sin((2 * Math.PI * frequency * x) / width + phase);
      return top ? height - value : value;
    };
    const points = edgePoints(options.shape, width, frequency, y, phase);
    const edge =
      options.shape === 'smooth'
        ? smoothPath(points, { digits: 1 })
        : polylinePath(points, false, 1);
    const close = top ? `L${width} 0 L0 0 Z` : `L${width} ${height} L0 ${height} Z`;
    const color = layers === 1 ? options.front : mix(options.back, options.front, i / (layers - 1));
    result.push({ color, d: `${edge} ${close}` });
  }
  return result;
}

/** The finished SVG file. It stretches to any box, so a divider can span the page. */
export function waveSvg(options: Options): string {
  const { width, height } = waveSize(options);
  const lines = [
    code`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" preserveAspectRatio="none">`,
  ];
  if (options.fillBackground) {
    lines.push(code`  <rect width="${width}" height="${height}" fill="${options.background}"/>`);
  }
  for (const layer of waveLayers(options)) {
    lines.push(code`  <path fill="${layer.color}" d="${layer.d}"/>`);
  }
  lines.push('</svg>');
  return lines.join('\n');
}

/** A full-width divider: the SVG as a background that stretches across the element. */
export function waveCss(options: Options): string {
  const { height } = waveSize(options);
  const position = options.edge === 'top' ? 'top' : 'bottom';
  return [
    '.wave-divider {',
    '  width: 100%;',
    code`  height: ${height}px;`,
    code`  background: url("${svgDataUri(waveSvg(options))}") center ${position} / 100% 100% no-repeat;`,
    '}',
  ].join('\n');
}

export function frequencyText(options: Options): string {
  return num(settingsOf(options).frequency, 1);
}

export function layerCount(options: Options): number {
  return settingsOf(options).layers;
}
