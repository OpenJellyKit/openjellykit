import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  applyLuts,
  balanceGains,
  channelStats,
  composeLuts,
  curveLut,
  gainLut,
  gainsFor,
  grayWorldReference,
  hexToLinear,
  histogram,
  identityLut,
  isIdentityLut,
  levelsLut,
  linearToByte,
  MAX_GAIN,
  NEUTRAL_LEVELS,
  neutralGains,
  percentile,
  SRGB_TO_LINEAR,
  whiteBalance,
  whitePatchReference,
  type Pixels,
} from './index';

/** One row of pixels from [r, g, b, a] colours. */
function px(colors: number[][]): Pixels {
  return {
    width: colors.length,
    height: colors.length ? 1 : 0,
    data: Uint8ClampedArray.from(colors.flat()),
  };
}

function filled(color: number[], count: number): Pixels {
  return px(Array.from({ length: count }, () => color));
}

describe('levelsLut', () => {
  it('is the identity at neutral settings', () => {
    expect(isIdentityLut(levelsLut(NEUTRAL_LEVELS))).toBe(true);
  });
  it('stretches between the input points', () => {
    const lut = levelsLut({ ...NEUTRAL_LEVELS, inBlack: 50, inWhite: 200 });
    expect(lut[10]).toBe(0);
    expect(lut[50]).toBe(0);
    // (125 - 50) / 150 = 0.5 of 255 = 127.5, rounded up.
    expect(lut[125]).toBe(128);
    expect(lut[200]).toBe(255);
    expect(lut[230]).toBe(255);
  });
  it('lifts midtones with a gamma above 1', () => {
    // (64 / 255) ^ (1 / 2) × 255 = 127.75.
    expect(levelsLut({ ...NEUTRAL_LEVELS, gamma: 2 })[64]).toBe(128);
    expect(levelsLut({ ...NEUTRAL_LEVELS, gamma: 0.5 })[128]).toBe(64);
  });
  it('maps onto the output range, and inverts when it is reversed', () => {
    const narrow = levelsLut({ ...NEUTRAL_LEVELS, outBlack: 20, outWhite: 220 });
    expect([narrow[0], narrow[255], narrow[128]]).toEqual([20, 220, 120]);
    const inverted = levelsLut({ ...NEUTRAL_LEVELS, outBlack: 255, outWhite: 0 });
    expect([inverted[0], inverted[100], inverted[255]]).toEqual([255, 155, 0]);
  });
  it('keeps the white point above the black point and clamps nonsense', () => {
    const lut = levelsLut({ ...NEUTRAL_LEVELS, inBlack: 100, inWhite: 50 });
    expect([lut[100], lut[101]]).toEqual([0, 255]);
    const nan = levelsLut({
      inBlack: NaN,
      inWhite: Infinity,
      gamma: NaN,
      outBlack: -9,
      outWhite: 999,
    });
    expect(isIdentityLut(nan)).toBe(true);
  });
});

describe('curveLut', () => {
  it('is the identity on the diagonal and with no points', () => {
    expect(
      isIdentityLut(
        curveLut([
          [0, 0],
          [255, 255],
        ]),
      ),
    ).toBe(true);
    expect(isIdentityLut(curveLut([]))).toBe(true);
  });
  it('passes through every point and is straight through collinear ones', () => {
    const lut = curveLut([
      [0, 0],
      [100, 50],
      [200, 100],
    ]);
    expect([lut[100], lut[150], lut[200]]).toEqual([50, 75, 100]);
    expect(lut[255]).toBe(100);
  });
  it('rises smoothly through a lifted midpoint without overshooting', () => {
    const lut = curveLut([
      [0, 0],
      [128, 192],
      [255, 255],
    ]);
    expect(lut[128]).toBe(192);
    for (let v = 1; v < 256; v++) expect(lut[v]!).toBeGreaterThanOrEqual(lut[v - 1]!);
    expect(Math.max(...lut)).toBe(255);
  });
  it('never leaves the range of two neighbouring points', () => {
    const lut = curveLut([
      [0, 0],
      [64, 200],
      [128, 100],
      [255, 255],
    ]);
    expect(lut[64]).toBe(200);
    expect(lut[128]).toBe(100);
    for (let v = 64; v <= 128; v++) {
      expect(lut[v]!).toBeLessThanOrEqual(200);
      expect(lut[v]!).toBeGreaterThanOrEqual(100);
    }
  });
  it('sorts points, lets the later of two equal inputs win, and clamps', () => {
    const lut = curveLut([
      [255, 300],
      [0, -5],
      [128, 10],
      [128, 64],
    ]);
    expect([lut[0], lut[128], lut[255]]).toEqual([0, 64, 255]);
    expect(Array.from(curveLut([[40, 90]])).every((v) => v === 90)).toBe(true);
    expect(
      isIdentityLut(
        curveLut([
          [NaN, 3],
          [0, 0],
          [255, 255],
        ]),
      ),
    ).toBe(true);
  });
});

describe('composeLuts and applyLuts', () => {
  const invert = levelsLut({ ...NEUTRAL_LEVELS, outBlack: 255, outWhite: 0 });
  it('composes in order', () => {
    expect(isIdentityLut(composeLuts(invert, invert))).toBe(true);
    const half = levelsLut({ ...NEUTRAL_LEVELS, outWhite: 128 });
    // Halve, then invert: 255 -> 128 -> 127. Invert, then halve: 255 -> 0 -> 0.
    expect(composeLuts(half, invert)[255]).toBe(127);
    expect(composeLuts(invert, half)[255]).toBe(0);
    expect(isIdentityLut(composeLuts())).toBe(true);
  });
  it('maps each channel by its own table and keeps alpha', () => {
    const out = applyLuts(px([[10, 20, 30, 77]]), {
      red: invert,
      green: identityLut(),
      blue: levelsLut({ ...NEUTRAL_LEVELS, outBlack: 100, outWhite: 100 }),
    });
    expect(Array.from(out.data)).toEqual([245, 20, 100, 77]);
    expect(
      Array.from(applyLuts(px([]), { red: invert, green: invert, blue: invert }).data),
    ).toEqual([]);
  });
  it('refuses a table of the wrong length', () => {
    const short = new Uint8Array(10);
    expect(() => applyLuts(px([[1, 2, 3, 4]]), { red: short, green: short, blue: short })).toThrow(
      'A tone table needs 256 entries, not 10.',
    );
  });
});

describe('histogram and stats', () => {
  it('counts visible pixels by channel and Rec. 601 luma', () => {
    const h = histogram(
      px([
        [255, 0, 0, 255],
        [0, 0, 0, 0],
        [10, 20, 30, 1],
      ]),
    );
    expect(h.count).toBe(2);
    expect(h.red[255]).toBe(1);
    expect(h.red[10]).toBe(1);
    expect(h.red[0]).toBe(0);
    // 0.299 × 255 = 76.2; 0.299×10 + 0.587×20 + 0.114×30 = 18.1.
    expect(h.luma[76]).toBe(1);
    expect(h.luma[18]).toBe(1);
  });
  it('counts a large picture exactly', () => {
    const h = histogram(filled([128, 128, 128, 255], 1_000_000));
    expect(h.count).toBe(1_000_000);
    expect(h.luma[128]).toBe(1_000_000);
  });
  it('summarises bins', () => {
    const bins = new Uint32Array(256);
    bins[0] = 1;
    bins[255] = 1;
    const stats = channelStats(bins);
    expect(stats).toMatchObject({ count: 2, mean: 127.5, median: 0, min: 0, max: 255 });
    expect(stats.standardDeviation).toBeCloseTo(127.5, 10);
    expect([stats.atBlack, stats.atWhite]).toEqual([0.5, 0.5]);
    expect(percentile(bins, 0.99)).toBe(255);
    expect(percentile(new Uint32Array(256), 0.5)).toBe(0);
  });
  it('refuses a picture with nothing visible', () => {
    expect(() => channelStats(histogram(px([[1, 2, 3, 0]])).luma)).toThrow(ToolError);
    expect(() => channelStats(new Uint32Array(256))).toThrow('no visible pixels');
  });
});

describe('colour balance', () => {
  it('converts sRGB both ways losslessly', () => {
    expect(SRGB_TO_LINEAR[0]).toBe(0);
    expect(SRGB_TO_LINEAR[255]).toBe(1);
    // A published reference: sRGB 128 is about 21.6 % linear light.
    expect(SRGB_TO_LINEAR[128]).toBeCloseTo(0.2158605, 6);
    for (let v = 0; v < 256; v++) expect(linearToByte(SRGB_TO_LINEAR[v]!)).toBe(v);
    expect(linearToByte(NaN)).toBe(0);
    expect(linearToByte(2)).toBe(255);
  });
  it('turns a uniform cast into a neutral grey of the same luminance (grey world)', () => {
    const image = filled([180, 160, 140, 255], 4);
    const { pixels, gains } = whiteBalance(image, { method: 'gray-world', strength: 1 });
    const [r, g, b] = Array.from(pixels.data.slice(0, 3));
    expect(Math.abs(r! - g!)).toBeLessThanOrEqual(1);
    expect(Math.abs(b! - g!)).toBeLessThanOrEqual(1);
    expect(gains[0]).toBeLessThan(1);
    expect(gains[2]).toBeGreaterThan(1);
    expect(pixels.data[3]).toBe(255);
  });
  it('does nothing to a neutral picture or at zero strength', () => {
    const grey = filled([90, 90, 90, 255], 3);
    expect(gainsFor(grayWorldReference(grey))).toEqual([1, 1, 1]);
    const warm = filled([200, 150, 100, 255], 3);
    expect(balanceGains(warm, { method: 'gray-world', strength: 0 })).toEqual([1, 1, 1]);
  });
  it('limits the gains for a picture with almost none of a channel', () => {
    const gains = gainsFor(grayWorldReference(filled([200, 100, 0, 255], 2)));
    expect(gains[2]).toBe(MAX_GAIN);
    expect(gainsFor([0, 0, 0])).toEqual([1, 1, 1]);
  });
  it('takes the white patch from the brightest unclipped pixels', () => {
    const image = px([
      ...Array.from({ length: 98 }, () => [20, 30, 40, 255]),
      [250, 240, 220, 255],
      [255, 255, 255, 255],
    ]);
    const reference = whitePatchReference(image);
    expect(reference).toEqual([SRGB_TO_LINEAR[250], SRGB_TO_LINEAR[240], SRGB_TO_LINEAR[220]]);
    const { pixels } = whiteBalance(image, { method: 'white-patch', strength: 1 });
    const at = 98 * 4;
    const [r, g, b] = Array.from(pixels.data.slice(at, at + 3));
    expect(Math.abs(r! - b!)).toBeLessThanOrEqual(1);
    expect(Math.abs(g! - b!)).toBeLessThanOrEqual(1);
  });
  it('falls back to clipped pixels when every pixel is clipped', () => {
    const image = px([
      [255, 0, 0, 255],
      [255, 255, 200, 255],
    ]);
    expect(whitePatchReference(image, 0.5)).toEqual([1, 1, SRGB_TO_LINEAR[200]]);
  });
  it('corrects towards a chosen neutral colour', () => {
    expect(neutralGains('#808080')).toEqual([1, 1, 1]);
    const gains = neutralGains('#a08070');
    const lut = [gainLut(gains[0]), gainLut(gains[1]), gainLut(gains[2])];
    const out = [lut[0]![0xa0]!, lut[1]![0x80]!, lut[2]![0x70]!];
    expect(Math.max(...out) - Math.min(...out)).toBeLessThanOrEqual(1);
  });
  it('refuses a neutral colour it cannot use', () => {
    expect(() => neutralGains('#000000')).toThrow('black or almost black');
    expect(() => neutralGains('#ff0300')).toThrow('black or almost black');
    expect(() => hexToLinear('grey')).toThrow('“grey” is not a colour');
  });
  it('refuses a fully transparent picture', () => {
    const clear = filled([10, 10, 10, 0], 3);
    expect(() => grayWorldReference(clear)).toThrow('no visible pixels');
    expect(() => whitePatchReference(clear)).toThrow('no visible pixels');
  });
});
