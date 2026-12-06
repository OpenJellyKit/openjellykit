import { describe, expect, it } from 'vitest';
import type { Pixels } from '@/engines/pixel-effects';
import {
  colorText,
  hslToRgb,
  loupeCells,
  makeSample,
  moveBy,
  pickReadout,
  pointToPixel,
  rgbToHsl,
  sampleColor,
  toHex,
} from './logic';
import { s } from './strings';

/** A 3 × 2 picture from [r, g, b, a] colours, row by row. */
function pic(width: number, colors: number[][]): Pixels {
  return {
    width,
    height: colors.length / width,
    data: Uint8ClampedArray.from(colors.flat()),
  };
}

const p = pic(3, [
  [255, 0, 0, 255],
  [0, 255, 0, 255],
  [0, 0, 255, 255],
  [0, 0, 0, 255],
  [255, 255, 255, 255],
  [10, 20, 30, 0],
]);

describe('sampleColor', () => {
  it('reads single pixels exactly, first and last', () => {
    expect(sampleColor(p, 0, 0)).toEqual({ r: 255, g: 0, b: 0, a: 255 });
    expect(sampleColor(p, 1, 1)).toEqual({ r: 255, g: 255, b: 255, a: 255 });
    expect(sampleColor(p, 2, 1)).toEqual({ r: 0, g: 0, b: 0, a: 0 });
  });

  it('averages a 3 × 3 square clipped at the edges, ignoring invisible colour', () => {
    // Around (0, 0): red, green, black, white; all opaque.
    expect(sampleColor(p, 0, 0, 3)).toEqual({ r: 128, g: 128, b: 64, a: 255 });
    // Around (2, 1): green, blue, white and an invisible pixel whose colour must not count.
    expect(sampleColor(p, 2, 1, 3)).toEqual({ r: 85, g: 170, b: 170, a: 191 });
  });

  it('copes with points outside and an empty picture', () => {
    expect(sampleColor(p, 99, 99)).toEqual({ r: 0, g: 0, b: 0, a: 0 });
    expect(sampleColor({ width: 0, height: 0, data: new Uint8ClampedArray(0) }, 0, 0, 5)).toEqual({
      r: 0,
      g: 0,
      b: 0,
      a: 0,
    });
  });
});

describe('colour text', () => {
  it('writes hex, with alpha only when needed', () => {
    expect(toHex({ r: 26, g: 43, b: 60, a: 255 })).toBe('#1a2b3c');
    expect(toHex({ r: 0, g: 0, b: 0, a: 128 })).toBe('#00000080');
    expect(toHex({ r: 300, g: -4, b: 255.4, a: 255 })).toBe('#ff00ff');
  });

  it('converts to HSL against known values', () => {
    expect(rgbToHsl(255, 0, 0)).toEqual([0, 100, 50]);
    expect(rgbToHsl(0, 128, 0)).toEqual([120, 100, 25]);
    expect(rgbToHsl(128, 128, 128)).toEqual([0, 0, 50]);
    expect(rgbToHsl(12, 34, 56)).toEqual([210, 65, 13]);
    expect(rgbToHsl(255, 0, 128)).toEqual([330, 100, 50]);
    expect(rgbToHsl(255, 255, 255)).toEqual([0, 0, 100]);
  });

  it('converts HSL back to RGB', () => {
    expect(hslToRgb(0, 1, 0.5)).toEqual([255, 0, 0]);
    expect(hslToRgb(240, 1, 0.5)).toEqual([0, 0, 255]);
    expect(hslToRgb(-120, 1, 0.5)).toEqual([0, 0, 255]);
    expect(hslToRgb(60, 0, 0.2)).toEqual([51, 51, 51]);
    for (const [r, g, b] of [
      [12, 200, 99],
      [250, 128, 3],
      [77, 77, 200],
    ] as const) {
      const [h, sat, l] = rgbToHsl(r, g, b);
      const back = hslToRgb(h, sat / 100, l / 100);
      back.forEach((v, i) => expect(Math.abs(v - [r, g, b][i]!)).toBeLessThanOrEqual(3));
    }
  });

  it('writes CSS colours, with alpha forms for see-through pixels', () => {
    expect(colorText({ r: 12, g: 34, b: 56, a: 255 })).toEqual({
      hex: '#0c2238',
      rgb: 'rgb(12, 34, 56)',
      hsl: 'hsl(210, 65%, 13%)',
      alpha: 100,
    });
    const half = colorText({ r: 255, g: 0, b: 0, a: 128 });
    expect(half.rgb).toBe('rgba(255, 0, 0, 0.5)');
    expect(half.hsl).toBe('hsla(0, 100%, 50%, 0.5)');
    expect(half.alpha).toBe(50);
  });
});

describe('pointer and keys', () => {
  it('maps a point on a scaled-down box to the picture', () => {
    const picture = { width: 4000, height: 3000 };
    expect(pointToPixel(0, 0, { width: 400, height: 300 }, picture)).toEqual({ x: 0, y: 0 });
    expect(pointToPixel(200.5, 150, { width: 400, height: 300 }, picture)).toEqual({
      x: 2005,
      y: 1500,
    });
    // The far edge, and beyond it, stay on the last pixel.
    expect(pointToPixel(400, 300, { width: 400, height: 300 }, picture)).toEqual({
      x: 3999,
      y: 2999,
    });
    expect(pointToPixel(-5, Number.NaN, { width: 400, height: 300 }, picture)).toEqual({
      x: 0,
      y: 0,
    });
    expect(pointToPixel(3, 3, { width: 0, height: 0 }, picture)).toEqual({ x: 3, y: 3 });
  });

  it('moves by keys and stops at the edges', () => {
    const picture = { width: 10, height: 5 };
    expect(moveBy({ x: 5, y: 2 }, 1, 0, picture)).toEqual({ x: 6, y: 2 });
    expect(moveBy({ x: 5, y: 2 }, 10, -10, picture)).toEqual({ x: 9, y: 0 });
    expect(moveBy({ x: 0, y: 4 }, -1, 1, picture)).toEqual({ x: 0, y: 4 });
  });
});

describe('loupeCells', () => {
  it('returns the square around a point, null outside the picture', () => {
    const cells = loupeCells(p, 0, 0, 3);
    expect(cells).toHaveLength(9);
    expect(cells.slice(0, 3)).toEqual([null, null, null]);
    expect(cells[3]).toBeNull();
    expect(cells[4]).toEqual({ r: 255, g: 0, b: 0, a: 255 });
    expect(cells[8]).toEqual({ r: 255, g: 255, b: 255, a: 255 });
    expect(loupeCells(p, 1, 0)).toHaveLength(121);
  });
});

describe('sample and readout', () => {
  it('makes a hue sweep from light to dark', () => {
    const sample = makeSample(360, 100);
    expect(sample.data).toHaveLength(360 * 100 * 4);
    const top = sampleColor(sample, 0, 0);
    const bottom = sampleColor(sample, 0, 99);
    expect(top.r).toBeGreaterThan(bottom.r);
    expect(
      rgbToHsl(
        ...([sampleColor(sample, 120, 50)].map((c) => [c.r, c.g, c.b])[0] as [
          number,
          number,
          number,
        ]),
      )[0],
    ).toBeCloseTo(120, -1);
  });

  it('builds a readout with copyable values and an announced summary', () => {
    const readout = pickReadout({ r: 255, g: 255, b: 255, a: 255 }, { x: 3, y: 7 });
    expect(readout.summary?.text).toBe(s.picked('#ffffff', 3, 7));
    const section = readout.sections?.[0];
    expect(section?.kind).toBe('rows');
    if (section?.kind === 'rows') {
      expect(section.rows.map((row) => row.value)).toEqual([
        '#ffffff',
        'rgb(255, 255, 255)',
        'hsl(0, 0%, 100%)',
        s.percent(100),
        s.positionValue(3, 7),
      ]);
    }
  });
});
