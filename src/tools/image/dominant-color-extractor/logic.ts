import type { Swatch } from '@/engines/color-quantize';
import { code } from '@/lib/strings';
import type { Options } from './options';

/** Pictures are reduced to about this many pixels before counting: plenty for a palette. */
export const ANALYSIS_PIXELS = 250_000;

/** Longest side analysed: a sliver of a picture should not ask for a canvas wider than this. */
export const ANALYSIS_SIDE = 4096;

/** The size to analyse a picture at: the same shape, at most `ANALYSIS_PIXELS`, never enlarged. */
export function analysisSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, Math.sqrt(ANALYSIS_PIXELS / Math.max(1, width * height)));
  const side = (value: number) => Math.min(ANALYSIS_SIDE, Math.max(1, Math.round(value * scale)));
  return { width: side(width), height: side(height) };
}

function hsl({ r, g, b }: Swatch): { h: number; s: number; l: number } {
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const sat = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === red) h = ((green - blue) / d) % 6;
  else if (max === green) h = (blue - red) / d + 2;
  else h = (red - green) / d + 4;
  return { h: (h * 60 + 360) % 360, s: sat, l };
}

/** Relative luminance (WCAG), 0 to 1. */
export function luminance({ r, g, b }: Pick<Swatch, 'r' | 'g' | 'b'>): number {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Below this saturation a color reads as grey and is placed after the hues. */
const GREY = 0.1;

export function sortSwatches(colors: readonly Swatch[], order: Options['order']): Swatch[] {
  const list = [...colors];
  if (order === 'lightness') return list.sort((a, b) => luminance(b) - luminance(a));
  if (order === 'hue') {
    return list.sort((a, b) => {
      const x = hsl(a);
      const y = hsl(b);
      const greyX = x.s < GREY;
      const greyY = y.s < GREY;
      if (greyX !== greyY) return greyX ? 1 : -1;
      if (greyX) return luminance(b) - luminance(a);
      return x.h - y.h || y.l - x.l;
    });
  }
  return list;
}

/** A safe identifier for variable names: lower-case letters, digits and hyphens. */
export function variableName(name: string): string {
  const clean = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  if (!clean) return code`palette`;
  return /^[0-9]/.test(clean) ? code`c-${clean}` : clean;
}

/** Share as a percentage rounded to one decimal place. */
export function percent(share: number): number {
  return Math.round(share * 1000) / 10;
}

/** The palette written out in the chosen format. */
export function exportPalette(
  colors: readonly Swatch[],
  format: Options['format'],
  name: string,
): string {
  const id = variableName(name);
  const lines = colors.map((color, index) => ({ n: index + 1, hex: color.hex }));
  switch (format) {
    case 'hex':
      return lines.map((line) => line.hex).join('\n');
    case 'css':
      return code`:root {\n${lines.map((l) => code`  --${id}-${l.n}: ${l.hex};`).join('\n')}\n}`;
    case 'scss':
      return lines.map((l) => code`$${id}-${l.n}: ${l.hex};`).join('\n');
    case 'tailwind4':
      return code`@theme {\n${lines.map((l) => code`  --color-${id}-${l.n}: ${l.hex};`).join('\n')}\n}`;
    case 'tailwind3': {
      const entries = lines.map((l) => code`          ${l.n}: '${l.hex}',`).join('\n');
      return code`/** @type {import('tailwindcss').Config} */\nmodule.exports = {\n  theme: {\n    extend: {\n      colors: {\n        '${id}': {\n${entries}\n        },\n      },\n    },\n  },\n};`;
    }
    case 'json':
      return JSON.stringify(
        {
          name: id,
          colors: colors.map((color) => ({
            hex: color.hex,
            rgb: [color.r, color.g, color.b],
            percent: percent(color.share),
          })),
        },
        null,
        2,
      );
  }
}

const EXTENSION: Record<Options['format'], string> = {
  hex: 'txt',
  css: 'css',
  scss: 'scss',
  tailwind4: 'css',
  tailwind3: 'js',
  json: 'json',
};

const MIME: Record<Options['format'], string> = {
  hex: 'text/plain',
  css: 'text/css',
  scss: 'text/x-scss',
  tailwind4: 'text/css',
  tailwind3: 'text/javascript',
  json: 'application/json',
};

export function exportFile(format: Options['format'], name: string) {
  const id = variableName(name);
  const stem = format === 'tailwind3' ? code`tailwind.${id}.config` : id;
  return { filename: code`${stem}.${EXTENSION[format]}`, mime: MIME[format] };
}
