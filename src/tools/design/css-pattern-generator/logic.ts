import { patternCss, patternCssBlock, type Colors, type PatternSpec } from '@/engines/tile-pattern';
import type { Options } from './options';
import { s } from './strings';

export function toSpec(options: Options): PatternSpec {
  return {
    kind: options.kind,
    size: options.size,
    weight: options.weight,
    direction: options.direction,
    stagger: options.stagger,
  };
}

function colors(options: Options): Colors {
  return {
    foreground: options.foreground,
    background: options.transparent ? null : options.background,
  };
}

/** Inline style for the live preview: the same values the copied CSS holds. */
export function previewStyle(options: Options): {
  backgroundColor?: string;
  backgroundImage: string;
  backgroundSize: string;
  backgroundPosition: string;
} {
  const css = patternCss(toSpec(options), options.foreground);
  const style = {
    backgroundImage: css.image,
    backgroundSize: css.size,
    backgroundPosition: css.position,
  };
  return options.transparent ? style : { ...style, backgroundColor: options.background };
}

export function buildCss(options: Options): string {
  return patternCssBlock(toSpec(options), colors(options));
}

export function backgroundImage(options: Options): string {
  return patternCss(toSpec(options), options.foreground).image;
}

const NAMES = {
  dots: s.dots,
  stripes: s.stripes,
  checks: s.checks,
  grid: s.grid,
  zigzag: s.zigzag,
} as const;

export function describePattern(options: Options): string {
  return s.describe(
    NAMES[options.kind],
    options.size,
    options.foreground,
    options.transparent ? s.clear : options.background,
  );
}
