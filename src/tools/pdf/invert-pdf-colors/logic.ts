import {
  checkDpi,
  invertPixels,
  parseHexColor,
  recolorPixels,
  type RasterEncoding,
  type Rgb,
} from '@/engines/pdf-page-raster';
import { pdfFileName } from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

/** The fixed styles: white paper becomes `paper`, black ink becomes `ink`. */
export const STYLES = {
  dark: { paper: { r: 0x1b, g: 0x1c, b: 0x1f }, ink: { r: 0xe6, g: 0xe4, b: 0xe0 } },
  warm: { paper: { r: 0x22, g: 0x1b, b: 0x14 }, ink: { r: 0xf0, g: 0xd9, b: 0xb5 } },
} as const satisfies Record<string, { paper: Rgb; ink: Rgb }>;

export type RecolorPlan = {
  dpi: number;
  encoding: RasterEncoding;
  /** What happens to each page's pixels, in place. */
  pixels: (data: Uint8ClampedArray | Uint8Array) => void;
};

/** The colors a style maps paper and ink to, or null for a plain negative. */
export function colorsFor(options: Pick<Options, 'style' | 'paper' | 'ink'>): {
  paper: Rgb;
  ink: Rgb;
} | null {
  if (options.style === 'invert') return null;
  if (options.style !== 'custom') return STYLES[options.style];
  const paper = parseHexColor(options.paper);
  const ink = parseHexColor(options.ink);
  if (paper.r === ink.r && paper.g === ink.g && paper.b === ink.b) {
    throw new ToolError(s.sameColors, { detail: s.sameColorsDetail });
  }
  return { paper, ink };
}

export function planFor(options: Options): RecolorPlan {
  const dpi = Number(options.dpi);
  checkDpi(dpi);
  const quality = Math.min(100, Math.max(1, Math.round(options.quality)));
  const colors = colorsFor(options);
  return {
    dpi,
    encoding: { kind: 'jpeg', quality },
    pixels: colors
      ? (data) => recolorPixels(data, colors.paper, colors.ink)
      : (data) => invertPixels(data),
  };
}

/** "Thesis.pdf" -> "Thesis-dark.pdf". */
export function outputName(name: string): string {
  return pdfFileName(name, 'dark');
}
