import {
  patternSvg,
  tileShapes,
  type Colors,
  type PatternSpec,
  type TileShape,
} from '@/engines/tile-pattern';
import type { Options } from './options';
import { s } from './strings';

/** iOS Safari draws nothing on a canvas larger than 4096 × 4096, so no export may exceed it. */
export const MAX_EDGE = 4096;

export function toSpec(options: Options): PatternSpec {
  return {
    kind: options.kind,
    size: Math.round(options.size),
    weight: options.weight,
    direction: options.direction,
    stagger: options.stagger,
  };
}

export function colors(options: Options): Colors {
  return {
    foreground: options.foreground,
    background: options.transparent ? null : options.background,
  };
}

export function tilesAcross(options: Options): number {
  const repeat = Math.round(options.repeat);
  const size = Math.max(1, Math.round(options.size));
  return Math.max(1, Math.min(repeat, Math.floor(MAX_EDGE / size)));
}

/** Pixel edge of the exported square. */
export function edge(options: Options): number {
  return Math.round(options.size) * tilesAcross(options);
}

export type TileDrawing = {
  tile: number;
  count: number;
  background: string | null;
  foreground: string;
  shapes: TileShape[];
};

/** Everything the canvas needs, worked out without touching the canvas. */
export function drawing(options: Options): TileDrawing {
  const spec = toSpec(options);
  const { foreground, background } = colors(options);
  return {
    tile: spec.size,
    count: tilesAcross(options),
    background,
    foreground,
    shapes: tileShapes(spec),
  };
}

export function swatchSvg(options: Options): string {
  return patternSvg(toSpec(options), colors(options), tilesAcross(options));
}

export function tileSvg(options: Options): string {
  return patternSvg(toSpec(options), colors(options), 1);
}

const NAMES = {
  dots: s.dots,
  grid: s.grid,
  waves: s.waves,
  stripes: s.stripes,
  checks: s.checks,
  zigzag: s.zigzag,
} as const;

export function describePattern(options: Options): string {
  return s.describe(
    NAMES[options.kind],
    tilesAcross(options),
    options.foreground,
    options.transparent ? s.clear : options.background,
  );
}
