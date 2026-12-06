import { describe, expect, it } from 'vitest';
import type { Options } from './options';
import { colorsFor, outputName, planFor, STYLES } from './logic';

const base: Options = {
  style: 'dark',
  paper: '#101418',
  ink: '#d8e0e8',
  dpi: '150',
  quality: 85,
};

function run(options: Options, pixels: number[]): number[] {
  const data = new Uint8ClampedArray(pixels);
  planFor(options).pixels(data);
  return [...data];
}

describe('planFor', () => {
  it('draws at the chosen DPI as JPEG', () => {
    const plan = planFor({ ...base, dpi: '200', quality: 90.4 });
    expect(plan.dpi).toBe(200);
    expect(plan.encoding).toEqual({ kind: 'jpeg', quality: 90 });
  });

  it('inverts exactly in the Inverted style', () => {
    expect(
      run({ ...base, style: 'invert' }, [255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 7]),
    ).toEqual([0, 0, 0, 255, 255, 255, 255, 255, 0, 255, 255, 7]);
  });

  it('turns white paper into the style background and black text into its text color', () => {
    const { paper, ink } = STYLES.dark;
    expect(run(base, [255, 255, 255, 255, 0, 0, 0, 255])).toEqual([
      paper.r,
      paper.g,
      paper.b,
      255,
      ink.r,
      ink.g,
      ink.b,
      255,
    ]);
    const warm = STYLES.warm;
    expect(run({ ...base, style: 'warm' }, [255, 255, 255, 255])).toEqual([
      warm.paper.r,
      warm.paper.g,
      warm.paper.b,
      255,
    ]);
  });

  it('uses the custom colors, in any case', () => {
    expect(
      run(
        { ...base, style: 'custom', paper: '#000000', ink: '#FFB000' },
        [255, 255, 255, 255, 0, 0, 0, 255],
      ),
    ).toEqual([0, 0, 0, 255, 255, 176, 0, 255]);
  });

  it('refuses a resolution out of range', () => {
    expect(() => planFor({ ...base, dpi: '1000' as '150' })).toThrow('between 36 and 600 DPI');
  });
});

describe('colorsFor', () => {
  it('has no colors for a plain negative', () => {
    expect(colorsFor({ style: 'invert', paper: '#000000', ink: '#ffffff' })).toBeNull();
  });

  it('keeps every style readable: light text on a dark background', () => {
    for (const { paper, ink } of Object.values(STYLES)) {
      const light = (c: { r: number; g: number; b: number }) =>
        0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
      expect(light(ink) - light(paper)).toBeGreaterThan(150);
    }
  });

  it('refuses the same color twice, and colors that are not #rrggbb', () => {
    expect(() => colorsFor({ style: 'custom', paper: '#123456', ink: '#123456' })).toThrow(
      'Choose a background and a text color that differ.',
    );
    expect(() => colorsFor({ style: 'custom', paper: 'black', ink: '#ffffff' })).toThrow(
      '“black” is not a color in #rrggbb form.',
    );
  });
});

describe('outputName', () => {
  it('marks the file as dark', () => {
    expect(outputName('Thesis.pdf')).toBe('Thesis-dark.pdf');
    expect(outputName('Ελληνικά.PDF')).toBe('Ελληνικά-dark.pdf');
  });
});
