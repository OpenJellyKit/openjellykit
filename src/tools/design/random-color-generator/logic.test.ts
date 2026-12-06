import { describe, expect, it } from 'vitest';
import {
  formatColor,
  generateColor,
  hslToRgb,
  pickHsl,
  randomColor,
  readGenerated,
  rgbToHsl,
  secureRandomInt,
  type RandomInt,
} from './logic';
import type { Options } from './options';

const all: Options = {
  format: 'hex',
  hueFrom: 0,
  hueTo: 360,
  satMin: 0,
  satMax: 100,
  lightMin: 0,
  lightMax: 100,
};

/** Always the lowest value, or always the highest. */
const lowest: RandomInt = () => 0;
const highest: RandomInt = (max) => max - 1;

describe('hslToRgb', () => {
  it('matches CSS reference colors', () => {
    expect(formatColor({ h: 0, s: 100, l: 50, ...hslToRgb({ h: 0, s: 100, l: 50 }) }).hex).toBe(
      '#ff0000',
    );
    expect(hslToRgb({ h: 120, s: 100, l: 25 })).toEqual({ r: 0, g: 128, b: 0 });
    expect(hslToRgb({ h: 210, s: 50, l: 40 })).toEqual({ r: 51, g: 102, b: 153 });
    expect(hslToRgb({ h: 0, s: 0, l: 100 })).toEqual({ r: 255, g: 255, b: 255 });
    expect(hslToRgb({ h: 300, s: 100, l: 0 })).toEqual({ r: 0, g: 0, b: 0 });
  });
});

describe('rgbToHsl', () => {
  it('reverses hslToRgb for clean values', () => {
    expect(rgbToHsl(51, 102, 153)).toEqual({ h: 210, s: 50, l: 40 });
    expect(rgbToHsl(255, 0, 0)).toEqual({ h: 0, s: 100, l: 50 });
    expect(rgbToHsl(128, 128, 128)).toEqual({ h: 0, s: 0, l: 50 });
    expect(rgbToHsl(255, 0, 128).h).toBe(330);
  });
});

describe('pickHsl', () => {
  it('reaches both ends of every range', () => {
    expect(pickHsl(all, lowest)).toEqual({ h: 0, s: 0, l: 0 });
    expect(pickHsl(all, highest)).toEqual({ h: 359, s: 100, l: 100 });
  });

  it('draws from 360 hues for the full circle, never 361', () => {
    const asked: number[] = [];
    pickHsl(all, (max) => {
      asked.push(max);
      return 0;
    });
    expect(asked).toEqual([360, 101, 101]);
  });

  it('wraps a hue range through red', () => {
    const reds = { ...all, hueFrom: 330, hueTo: 30 };
    expect(pickHsl(reds, lowest).h).toBe(330);
    expect(pickHsl(reds, highest).h).toBe(30);
    expect(pickHsl(reds, () => 30).h).toBe(0);
  });

  it('gives one hue when the range is a single point, including 360 as 0', () => {
    expect(pickHsl({ ...all, hueFrom: 200, hueTo: 200 }, highest).h).toBe(200);
    expect(pickHsl({ ...all, hueFrom: 360, hueTo: 360 }, highest).h).toBe(0);
  });

  it('stays inside every constraint over many secure draws', () => {
    const options = {
      ...all,
      hueFrom: 100,
      hueTo: 140,
      satMin: 40,
      satMax: 60,
      lightMin: 70,
      lightMax: 75,
    };
    for (let index = 0; index < 2000; index += 1) {
      const color = pickHsl(options);
      expect(color.h).toBeGreaterThanOrEqual(100);
      expect(color.h).toBeLessThanOrEqual(140);
      expect(color.s).toBeGreaterThanOrEqual(40);
      expect(color.s).toBeLessThanOrEqual(60);
      expect(color.l).toBeGreaterThanOrEqual(70);
      expect(color.l).toBeLessThanOrEqual(75);
    }
  });

  it('explains reversed saturation and lightness ranges', () => {
    expect(() => pickHsl({ ...all, satMin: 80, satMax: 20 })).toThrow(
      'The lowest saturation is above the highest.',
    );
    expect(() => pickHsl({ ...all, lightMin: 51, lightMax: 50 })).toThrow(
      'The lowest lightness is above the highest.',
    );
  });

  it('clamps nonsense numbers from an edited link', () => {
    const color = pickHsl({ ...all, hueFrom: Number.NaN, satMax: 1e9, lightMin: -5 }, highest);
    expect(color).toEqual({ h: 359, s: 100, l: 100 });
  });
});

describe('secureRandomInt', () => {
  it('stays in range and covers it', () => {
    const seen = new Set<number>();
    for (let index = 0; index < 500; index += 1) {
      const value = secureRandomInt(6);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(6);
      seen.add(value);
    }
    expect(seen.size).toBe(6);
    expect(secureRandomInt(1)).toBe(0);
  });
});

describe('generateColor', () => {
  const fixed: RandomInt = (max) => (max === 360 ? 210 : max === 101 ? 50 : 0);

  it('writes each format', () => {
    // h 210, s 50, l 50 is rgb(64 128 191).
    expect(generateColor({ ...all, format: 'hex' }, fixed)).toBe('#4080bf');
    expect(generateColor({ ...all, format: 'rgb' }, fixed)).toBe('rgb(64 128 191)');
    expect(generateColor({ ...all, format: 'hsl' }, fixed)).toBe('hsl(210 50% 50%)');
    expect(generateColor({ ...all, format: 'all' }, fixed)).toBe(
      '#4080bf  rgb(64 128 191)  hsl(210 50% 50%)',
    );
  });

  it('is a valid hex color every time', () => {
    for (let index = 0; index < 200; index += 1) {
      expect(generateColor(all)).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(randomColor(all).r).toBeLessThanOrEqual(255);
  });
});

describe('readGenerated', () => {
  it('reads back every format to the same three notations', () => {
    expect(readGenerated('hsl(210 50% 50%)')).toEqual({
      hex: '#4080bf',
      rgb: 'rgb(64 128 191)',
      hsl: 'hsl(210 50% 50%)',
    });
    expect(readGenerated('#336699')!.hsl).toBe('hsl(210 50% 40%)');
    expect(readGenerated('rgb(51 102 153)')!.hex).toBe('#336699');
    expect(readGenerated('#4080bf  rgb(64 128 191)  hsl(210 50% 50%)')!.hsl).toBe(
      'hsl(210 50% 50%)',
    );
    expect(readGenerated('')).toBeNull();
  });
});
