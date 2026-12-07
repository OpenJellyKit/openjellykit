import { parseCssColor, type Srgb } from '@/engines/css-color';
import type { Options } from './options';
import {
  canvasSizeForCount,
  CONFUSABLE,
  confusablePairs,
  describe,
  GAP,
  kindName,
  mappingText,
  MAX_COLORS,
  MAX_SIDE,
  paneSize,
  parsePaletteWith,
  simulateImage,
  simulatePalette,
  SWATCH,
  type Simulated,
  type Size,
} from './palette';

export {
  CONFUSABLE,
  confusablePairs,
  describe,
  GAP,
  kindName,
  mappingText,
  MAX_COLORS,
  MAX_SIDE,
  paneSize,
  simulateImage,
  simulatePalette,
  SWATCH,
  type Simulated,
  type Size,
};

export function parsePalette(text: string): Srgb[] {
  return parsePaletteWith(text, parseCssColor);
}

export function canvasSize(options: Options, source: Size | null): Size {
  let count = 1;
  if (!source) {
    try {
      count = parsePalette(options.palette).length;
    } catch {
      // The drawing step reports the problem; the size only needs to be sane.
    }
  }
  return canvasSizeForCount(options, source, count);
}
