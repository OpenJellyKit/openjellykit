import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

const clamp = (value: number, min: number, max: number, fallback: number) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

const round = (value: number, places: number) => {
  const factor = 10 ** places;
  return String(Math.round(value * factor) / factor);
};

/**
 * The grain as a self-contained SVG: an feTurbulence filter painted over the whole
 * tile. stitchTiles makes the noise wrap at the tile edges so it repeats cleanly.
 * Single quotes keep it safe inside a double-quoted CSS url().
 */
export function noiseSvg(options: Options): string {
  const type = options.type === 'turbulence' ? 'turbulence' : 'fractalNoise';
  const tile = Math.round(clamp(options.tile, 32, 512, 200));
  const frequency = round(clamp(options.frequency, 0.01, 4, 0.8), 3);
  const octaves = Math.round(clamp(options.octaves, 1, 6, 3));
  const seed = Math.round(clamp(options.seed, 0, 99999, 1));
  const opacity = round(clamp(options.opacity, 0, 100, 35) / 100, 2);
  const grey = options.monochrome ? code`<feColorMatrix type='saturate' values='0'/>` : '';
  return (
    code`<svg xmlns='http://www.w3.org/2000/svg' width='${tile}' height='${tile}'>` +
    code`<filter id='n' x='0' y='0' width='100%' height='100%'>` +
    code`<feTurbulence type='${type}' baseFrequency='${frequency}' numOctaves='${octaves}' seed='${seed}' stitchTiles='stitch'/>` +
    grey +
    code`</filter><rect width='100%' height='100%' filter='url(#n)' opacity='${opacity}'/></svg>`
  );
}

/**
 * Percent-encodes only what a data URI inside url("…") cannot hold as it is.
 * This is far shorter than Base64 and stays readable.
 */
export function toDataUri(svg: string): string {
  const body = svg
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[%#<>"{}|\\^`]/g, (character) => encodeURIComponent(character));
  return code`data:image/svg+xml,${body}`;
}

export function dataUri(options: Options): string {
  return toDataUri(noiseSvg(options));
}

export function tileSize(options: Options): number {
  return Math.round(clamp(options.tile, 32, 512, 200));
}

export function buildCss(options: Options): string {
  const lines = [
    code`background-color: ${options.color};`,
    code`background-image: url("${dataUri(options)}");`,
    code`background-size: ${tileSize(options)}px ${tileSize(options)}px;`,
  ];
  if (options.blend !== 'normal') lines.push(code`background-blend-mode: ${options.blend};`);
  return lines.join('\n');
}

export function previewStyle(options: Options) {
  const side = tileSize(options);
  return {
    backgroundColor: options.color,
    backgroundImage: code`url("${dataUri(options)}")`,
    backgroundSize: code`${side}px ${side}px`,
    backgroundBlendMode: options.blend,
  };
}

/** UTF-8 bytes of the data URI, which is what a stylesheet pays for it. */
export function uriBytes(options: Options): number {
  return new TextEncoder().encode(dataUri(options)).length;
}

export function describeNoise(options: Options): string {
  return s.describe(Math.round(options.opacity), options.color);
}
