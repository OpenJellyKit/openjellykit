import { describe, expect, it } from 'vitest';
import {
  composite,
  contrastRatio,
  fromOklch,
  parseCssColor,
  readableOn,
  relativeLuminance,
  toHex,
  toOklchParts,
} from './index';

const WHITE = { r: 1, g: 1, b: 1 };
const BLACK = { r: 0, g: 0, b: 0 };

describe('parseCssColor', () => {
  it('reads hex, bare hex, names and functions', () => {
    expect(toHex(parseCssColor('#0B7C78'))).toBe('#0b7c78');
    expect(toHex(parseCssColor('0b7c78'))).toBe('#0b7c78');
    expect(toHex(parseCssColor('  rebeccapurple '))).toBe('#663399');
    expect(toHex(parseCssColor('rgb(255 0 0)'))).toBe('#ff0000');
    expect(toHex(parseCssColor('hsl(120 100% 25%)'))).toBe('#008000');
    expect(toHex(parseCssColor('fff'))).toBe('#ffffff');
  });

  it('keeps alpha, including / none as fully transparent', () => {
    expect(parseCssColor('#ff000080').alpha).toBeCloseTo(128 / 255, 6);
    expect(parseCssColor('rgb(0 0 0 / 0.25)').alpha).toBe(0.25);
    expect(parseCssColor('rgb(0 0 0 / none)').alpha).toBe(0);
    expect(parseCssColor('red').alpha).toBe(1);
  });

  it('brings wide-gamut colors inside sRGB without clipping hue to grey', () => {
    const color = parseCssColor('oklch(70% 0.4 30)');
    for (const channel of [color.r, color.g, color.b]) {
      expect(channel).toBeGreaterThanOrEqual(0);
      expect(channel).toBeLessThanOrEqual(1);
    }
    expect(color.r).toBeGreaterThan(color.g);
  });

  it('refuses empty, unknown, emoji and over-long input with a readable message', () => {
    expect(() => parseCssColor('   ')).toThrow('Enter a color.');
    expect(() => parseCssColor('blurple')).toThrow(
      '“blurple” is not a color this tool recognises.',
    );
    expect(() => parseCssColor('🎨')).toThrow('is not a color');
    expect(() => parseCssColor('#'.padEnd(500, 'f'))).toThrow('too long');
  });

  it('does not let __proto__ through', () => {
    expect(() => parseCssColor('__proto__')).toThrow('is not a color');
  });
});

describe('contrast', () => {
  it('gives the WCAG reference values', () => {
    expect(contrastRatio(BLACK, WHITE)).toBeCloseTo(21, 10);
    expect(contrastRatio(WHITE, WHITE)).toBe(1);
    // #767676 is the lightest grey that passes AA on white; #777777 is not.
    expect(contrastRatio(parseCssColor('#767676'), WHITE)).toBeCloseTo(4.54, 2);
    expect(contrastRatio(parseCssColor('#777777'), WHITE)).toBeLessThan(4.5);
  });

  it('is symmetric', () => {
    const a = parseCssColor('#0b7c78');
    const b = parseCssColor('#f4e9d8');
    expect(contrastRatio(a, b)).toBe(contrastRatio(b, a));
  });

  it('computes relative luminance per WCAG', () => {
    expect(relativeLuminance(WHITE)).toBeCloseTo(1, 10);
    expect(relativeLuminance(parseCssColor('#ff0000'))).toBeCloseTo(0.2126, 6);
  });

  it('picks black or white text, whichever reads better', () => {
    expect(readableOn(parseCssColor('#ffeb3b'))).toBe('#000000');
    expect(readableOn(parseCssColor('#1e3a8a'))).toBe('#ffffff');
  });
});

describe('composite and OKLCH', () => {
  it('blends a translucent color over its backdrop', () => {
    const half = composite({ r: 0, g: 0, b: 0, alpha: 0.5 }, WHITE);
    expect(toHex(half)).toBe('#808080');
    expect(composite({ r: 0.2, g: 0.4, b: 0.6, alpha: 1 }, BLACK)).toEqual({
      r: 0.2,
      g: 0.4,
      b: 0.6,
    });
  });

  it('round-trips through OKLCH', () => {
    const teal = parseCssColor('#0b7c78');
    const parts = toOklchParts(teal);
    expect(toHex(fromOklch(parts.l, parts.c, parts.h))).toBe('#0b7c78');
    expect(toOklchParts(WHITE).l).toBeCloseTo(1, 4);
  });

  it('fits out-of-range OKLCH input and wraps hue', () => {
    const color = fromOklch(0.6, 1, -30);
    for (const channel of [color.r, color.g, color.b]) {
      expect(channel).toBeGreaterThanOrEqual(0);
      expect(channel).toBeLessThanOrEqual(1);
    }
    expect(toHex(fromOklch(2, 0, 0))).toBe('#ffffff');
  });
});
