import { describe, expect, it } from 'vitest';
import { isToolError } from '@/lib/errors';
import {
  calculate,
  chromaticity,
  describe as describeLight,
  RANGE,
  strip,
  STRIP,
  swatchHex,
  temperatureToColor,
} from './logic';
import { s } from './strings';

function errorOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (isToolError(error)) return error.message;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('chromaticity', () => {
  it('puts CIE illuminant A (2856 K) near x 0.4476, y 0.4074', () => {
    // A was defined with the older radiation constant c2 = 0.01435, so on today's
    // scale it sits about 8 K lower; 0.001 covers that shift.
    const { x, y } = chromaticity(2856, 'planck');
    expect(Math.abs(x - 0.4476)).toBeLessThan(0.001);
    expect(Math.abs(y - 0.4074)).toBeLessThan(0.001);
  });

  it('puts the black body at 5000 K at x 0.3451, y 0.3516', () => {
    const { x, y } = chromaticity(5000, 'planck');
    expect(x).toBeCloseTo(0.3451, 3);
    expect(y).toBeCloseTo(0.3516, 3);
  });

  it('puts D65 (6504 K daylight) at x 0.3127, y 0.3290', () => {
    const { x, y } = chromaticity(6504, 'daylight');
    expect(x).toBeCloseTo(0.3127, 3);
    expect(y).toBeCloseTo(0.329, 3);
  });

  it('puts D50 (5003 K daylight) at x 0.3457, y 0.3585', () => {
    const { x, y } = chromaticity(5003, 'daylight');
    expect(x).toBeCloseTo(0.3457, 3);
    expect(y).toBeCloseTo(0.3585, 3);
  });

  it('is continuous where the formulas change pieces', () => {
    for (const [t, locus] of [
      [2222, 'planck'],
      [4000, 'planck'],
      [7000, 'daylight'],
    ] as const) {
      const below = chromaticity(t - 0.001, locus);
      const above = chromaticity(t + 0.001, locus);
      expect(Math.abs(below.x - above.x)).toBeLessThan(5e-4);
      expect(Math.abs(below.y - above.y)).toBeLessThan(5e-4);
    }
  });
});

describe('temperatureToColor', () => {
  it('gives pure white for D65 daylight', () => {
    expect(temperatureToColor(6504, 'daylight').hex).toBe('#ffffff');
  });

  it('gives a slightly warm-green white for a 6500 K black body', () => {
    const { rgb } = temperatureToColor(6500, 'planck');
    expect(Math.max(...rgb)).toBe(255);
    expect(Math.min(...rgb)).toBeGreaterThan(240);
  });

  it('orders the channels warm below 6500 K and cool above it', () => {
    const warm = temperatureToColor(2700, 'planck').rgb;
    expect(warm[0]).toBe(255);
    expect(warm[0]).toBeGreaterThan(warm[1]);
    expect(warm[1]).toBeGreaterThan(warm[2]);
    const cool = temperatureToColor(10000, 'planck').rgb;
    expect(cool[2]).toBe(255);
    expect(cool[2]).toBeGreaterThan(cool[0]);
  });

  it('gets bluer as the temperature rises', () => {
    let previous = -1;
    for (let t = 2000; t <= 25000; t += 500) {
      const [r, , b] = temperatureToColor(t, 'planck').rgb;
      const ratio = b / r;
      expect(ratio).toBeGreaterThanOrEqual(previous);
      previous = ratio;
    }
  });

  it('flags light more saturated than sRGB and only that', () => {
    expect(temperatureToColor(1667, 'planck').clipped).toBe(true);
    expect(temperatureToColor(1800, 'planck').clipped).toBe(true);
    expect(temperatureToColor(2000, 'planck').clipped).toBe(false);
    expect(temperatureToColor(6500, 'planck').clipped).toBe(false);
    expect(temperatureToColor(25000, 'planck').clipped).toBe(false);
  });

  it('accepts both ends of each range and refuses beyond them', () => {
    for (const locus of ['planck', 'daylight'] as const) {
      const { min, max } = RANGE[locus];
      expect(temperatureToColor(min, locus).hex).toMatch(/^#[0-9a-f]{6}$/);
      expect(temperatureToColor(max, locus).hex).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(errorOf(() => temperatureToColor(1666, 'planck'))).toBe(s.outOfRangePlanck(1667, 25000));
    expect(errorOf(() => temperatureToColor(3999, 'daylight'))).toBe(
      s.outOfRangeDaylight(4000, 25000),
    );
    expect(errorOf(() => temperatureToColor(40000, 'planck'))).toBe(
      s.outOfRangePlanck(1667, 25000),
    );
    expect(errorOf(() => temperatureToColor(Number.NaN, 'planck'))).toBe(s.enterKelvin);
  });
});

describe('readout', () => {
  it('reports hex, rgb, chromaticity and mired', () => {
    const readout = calculate({ kelvin: 6504, locus: 'daylight' });
    expect(readout.summary?.text).toBe(s.summary('6,504', '#ffffff', s.daylightLike));
    const rows = readout.sections[1];
    expect(rows?.kind).toBe('rows');
    if (rows?.kind !== 'rows') return;
    expect(rows.rows.map((r) => r.value)).toEqual([
      '#ffffff',
      'rgb(255 255 255)',
      s.xyValue('0.3127', '0.3291'),
      '153.8',
    ]);
  });

  it('adds a note only when the color was clipped', () => {
    const has = (k: number) =>
      calculate({ kelvin: k, locus: 'planck' }).sections.some(
        (x) => x.kind === 'note' && x.text === s.clipped,
      );
    expect(has(1700)).toBe(true);
    expect(has(3000)).toBe(false);
  });

  it('names the kind of light', () => {
    expect(describeLight(1800)).toBe(s.candle);
    expect(describeLight(2700)).toBe(s.warm);
    expect(describeLight(4000)).toBe(s.neutral);
    expect(describeLight(6500)).toBe(s.daylightLike);
    expect(describeLight(9000)).toBe(s.cool);
  });

  it('has a valid swatch for every strip temperature, and none when out of range', () => {
    for (const locus of ['planck', 'daylight'] as const) {
      expect(strip(locus).map((x) => x.kelvin)).toEqual(STRIP[locus]);
    }
    expect(swatchHex({ kelvin: 1000, locus: 'planck' })).toBeNull();
    expect(swatchHex({ kelvin: 2700, locus: 'planck' })).toMatch(/^#ff/);
  });
});
