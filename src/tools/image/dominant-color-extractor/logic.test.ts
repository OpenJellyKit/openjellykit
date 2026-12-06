import { describe, expect, it } from 'vitest';
import { toHex, type Swatch } from '@/engines/color-quantize';
import {
  analysisSize,
  ANALYSIS_PIXELS,
  exportFile,
  exportPalette,
  luminance,
  percent,
  sortSwatches,
  variableName,
} from './logic';

function swatch(r: number, g: number, b: number, share: number): Swatch {
  return { r, g, b, hex: toHex(r, g, b), count: Math.round(share * 1000), share };
}

const RED = swatch(220, 30, 30, 0.5);
const NAVY = swatch(20, 30, 90, 0.3);
const GREY = swatch(200, 200, 200, 0.15);
const GREEN = swatch(40, 160, 60, 0.05);
const PALETTE = [RED, NAVY, GREY, GREEN];

describe('analysisSize', () => {
  it('leaves a small picture alone', () => {
    expect(analysisSize(300, 200)).toEqual({ width: 300, height: 200 });
  });

  it('shrinks a 12-megapixel photo to the budget, keeping its shape', () => {
    const size = analysisSize(4000, 3000);
    expect(size).toEqual({ width: 577, height: 433 });
    expect(size.width * size.height).toBeLessThanOrEqual(ANALYSIS_PIXELS + 600);
  });

  it('never goes below one pixel a side', () => {
    expect(analysisSize(100_000, 1)).toEqual({ width: 4096, height: 1 });
    expect(analysisSize(1, 1_000_000)).toEqual({ width: 1, height: 4096 });
    expect(analysisSize(0, 0)).toEqual({ width: 1, height: 1 });
  });
});

describe('luminance', () => {
  it('matches WCAG for black, white and pure green', () => {
    expect(luminance({ r: 0, g: 0, b: 0 })).toBe(0);
    expect(luminance({ r: 255, g: 255, b: 255 })).toBeCloseTo(1, 10);
    expect(luminance({ r: 0, g: 255, b: 0 })).toBeCloseTo(0.7152, 4);
  });
});

describe('sortSwatches', () => {
  it('keeps the given (most used first) order for share', () => {
    expect(sortSwatches(PALETTE, 'share')).toEqual(PALETTE);
  });

  it('orders light to dark', () => {
    expect(sortSwatches(PALETTE, 'lightness').map((c) => c.hex)).toEqual([
      GREY.hex,
      GREEN.hex,
      RED.hex,
      NAVY.hex,
    ]);
  });

  it('orders by hue with greys last', () => {
    expect(sortSwatches(PALETTE, 'hue').map((c) => c.hex)).toEqual([
      RED.hex,
      GREEN.hex,
      NAVY.hex,
      GREY.hex,
    ]);
  });

  it('does not change its input', () => {
    const copy = [...PALETTE];
    sortSwatches(PALETTE, 'lightness');
    expect(PALETTE).toEqual(copy);
  });
});

describe('variableName', () => {
  it('makes a safe identifier', () => {
    expect(variableName('Brand Colors!')).toBe('brand-colors');
    expect(variableName('  Café  Crème ')).toBe('cafe-creme');
    expect(variableName('2024 theme')).toBe('c-2024-theme');
  });

  it('falls back to palette for empty, emoji-only or non-Latin names', () => {
    expect(variableName('')).toBe('palette');
    expect(variableName('🎨🎨')).toBe('palette');
    expect(variableName('配色')).toBe('palette');
    expect(variableName('__proto__')).toBe('proto');
  });

  it('keeps names to 40 characters without a trailing hyphen', () => {
    const name = variableName(`${'a'.repeat(39)} b`);
    expect(name).toBe('a'.repeat(39));
  });
});

describe('percent', () => {
  it('rounds to one decimal', () => {
    expect(percent(0.12345)).toBe(12.3);
    expect(percent(1)).toBe(100);
    expect(percent(0)).toBe(0);
    expect(percent(1 / 3)).toBe(33.3);
  });
});

describe('exportPalette', () => {
  const two = [RED, NAVY];

  it('writes a hex list', () => {
    expect(exportPalette(two, 'hex', 'x')).toBe('#dc1e1e\n#141e5a');
  });

  it('writes CSS custom properties', () => {
    expect(exportPalette(two, 'css', 'Brand')).toBe(
      ':root {\n  --brand-1: #dc1e1e;\n  --brand-2: #141e5a;\n}',
    );
  });

  it('writes Sass variables', () => {
    expect(exportPalette(two, 'scss', 'brand')).toBe('$brand-1: #dc1e1e;\n$brand-2: #141e5a;');
  });

  it('writes a Tailwind v4 theme block', () => {
    expect(exportPalette(two, 'tailwind4', 'brand')).toBe(
      '@theme {\n  --color-brand-1: #dc1e1e;\n  --color-brand-2: #141e5a;\n}',
    );
  });

  it('writes a Tailwind v3 config', () => {
    const text = exportPalette(two, 'tailwind3', 'brand');
    expect(text).toContain(
      "'brand': {\n          1: '#dc1e1e',\n          2: '#141e5a',\n        },",
    );
    expect(text).toContain('module.exports = {');
  });

  it('writes JSON with rgb and percentages', () => {
    expect(JSON.parse(exportPalette(two, 'json', 'brand'))).toEqual({
      name: 'brand',
      colors: [
        { hex: '#dc1e1e', rgb: [220, 30, 30], percent: 50 },
        { hex: '#141e5a', rgb: [20, 30, 90], percent: 30 },
      ],
    });
  });

  it('writes nothing for no colors', () => {
    expect(exportPalette([], 'hex', 'x')).toBe('');
    expect(exportPalette([], 'css', 'x')).toBe(':root {\n\n}');
  });
});

describe('exportFile', () => {
  it('names the file for each format', () => {
    expect(exportFile('hex', 'Brand')).toEqual({ filename: 'brand.txt', mime: 'text/plain' });
    expect(exportFile('css', '')).toEqual({ filename: 'palette.css', mime: 'text/css' });
    expect(exportFile('scss', 'a').filename).toBe('a.scss');
    expect(exportFile('tailwind4', 'a').filename).toBe('a.css');
    expect(exportFile('tailwind3', 'a').filename).toBe('tailwind.a.config.js');
    expect(exportFile('json', 'a')).toEqual({ filename: 'a.json', mime: 'application/json' });
  });
});

describe('hostile names and boundaries', () => {
  it('strips accents, emoji and quotes from variable names', () => {
    expect(variableName('Café Été')).toBe('cafe-ete');
    expect(variableName('🎨🎨')).toBe('palette');
    expect(variableName("a'];alert(1)//")).toBe('a-alert-1');
    expect(variableName('2024 brand')).toBe('c-2024-brand');
    expect(variableName('x'.repeat(200))).toHaveLength(40);
  });

  it('never asks for a canvas larger than the analysis budget or side', () => {
    const shapes = [
      [1, 1],
      [100_000, 1],
      [1, 100_000],
      [20_000, 20_000],
    ] as const;
    for (const [w, h] of shapes) {
      const size = analysisSize(w, h);
      expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(1);
      expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(4096);
      expect(size.width * size.height).toBeLessThanOrEqual(ANALYSIS_PIXELS * 1.01);
    }
  });

  it('exports valid JSON with an empty palette name', () => {
    const parsed = JSON.parse(exportPalette([RED], 'json', '')) as { name: string };
    expect(parsed.name).toBe('palette');
  });
});
