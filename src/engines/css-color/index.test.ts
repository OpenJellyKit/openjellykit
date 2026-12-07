import { describe, expect, it } from 'vitest';
import {
  composite,
  contrastRatio,
  couldBeExtendedCssColor,
  fromOklch,
  parseBasicCssColor,
  parseCssColor,
  parseHexColor,
  parseOklchCssColor,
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

describe('parseHexColor and toHex', () => {
  it('reads 3, 4, 6 and 8-digit hex with or without leading #', () => {
    expect(parseHexColor('#0B7C78')).toEqual({
      r: 0x0b / 255,
      g: 0x7c / 255,
      b: 0x78 / 255,
      alpha: 1,
    });
    expect(toHex(parseHexColor('  0b7c78  '))).toBe('#0b7c78');
    expect(parseHexColor('#fff')).toEqual({ r: 1, g: 1, b: 1, alpha: 1 });
    expect(parseHexColor('f0a8')).toEqual({
      r: 1,
      g: 0,
      b: 0xa / 15,
      alpha: 0x8 / 15,
    });
    expect(parseHexColor('#ff000080')).toEqual({ r: 1, g: 0, b: 0, alpha: 128 / 255 });
  });

  it('clamps channels cleanly in toHex', () => {
    expect(toHex({ r: -0.2, g: 0.5, b: 1.5 })).toBe('#0080ff');
    expect(toHex({ r: Number.NaN, g: 0, b: 1 })).toBe('#0000ff');
  });

  it('refuses empty, invalid lengths, named colors, emoji and over-long input', () => {
    expect(() => parseHexColor('   ')).toThrow('Enter a color.');
    expect(() => parseHexColor('#12')).toThrow('is not a color');
    expect(() => parseHexColor('#12345')).toThrow('is not a color');
    expect(() => parseHexColor('#1234567')).toThrow('is not a color');
    expect(() => parseHexColor('rebeccapurple')).toThrow('is not a color');
    expect(() => parseHexColor('🎨')).toThrow('is not a color');
    expect(() => parseHexColor('#'.padEnd(500, 'f'))).toThrow('too long');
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

  it('round-trips sRGB colors through OKLCH exactly', () => {
    for (const hex of [
      '#0b7c78',
      '#ff0000',
      '#00ff00',
      '#0000ff',
      '#ffffff',
      '#000000',
      '#7f5af0',
      '#ffd166',
      '#121417',
    ]) {
      const rgb = parseHexColor(hex);
      const parts = toOklchParts(rgb);
      expect(toHex(fromOklch(parts.l, parts.c, parts.h))).toBe(hex);
    }
    expect(toOklchParts(WHITE).l).toBeCloseTo(1, 4);
    expect(toOklchParts(BLACK).l).toBeCloseTo(0, 4);
  });

  it('reports zero chroma and hue for achromatic grays', () => {
    for (const level of [0, 0.25, 0.5, 0.75, 1]) {
      const parts = toOklchParts({ r: level, g: level, b: level });
      expect(parts.c).toBe(0);
      expect(parts.h).toBe(0);
    }
  });

  it('clamps out-of-gamut OKLCH chroma while preserving lightness and hue', () => {
    const color = fromOklch(0.65, 0.4, 30);
    for (const channel of [color.r, color.g, color.b]) {
      expect(channel).toBeGreaterThanOrEqual(0);
      expect(channel).toBeLessThanOrEqual(1);
    }
    const back = toOklchParts(color);
    expect(back.l).toBeCloseTo(0.65, 3);
    expect(back.h).toBeCloseTo(30, 1);
    expect(back.c).toBeGreaterThan(0.15);
    expect(back.c).toBeLessThan(0.4);
  });

  it('fits out-of-range OKLCH input and wraps hue', () => {
    const color = fromOklch(0.6, 1, -30);
    for (const channel of [color.r, color.g, color.b]) {
      expect(channel).toBeGreaterThanOrEqual(0);
      expect(channel).toBeLessThanOrEqual(1);
    }
    expect(toOklchParts(color).h).toBeCloseTo(330, 1);
    expect(toHex(fromOklch(2, 0, 0))).toBe('#ffffff');
    expect(toHex(fromOklch(-0.5, 0.2, 120))).toBe('#000000');
  });
});

describe('parseBasicCssColor and parseOklchCssColor', () => {
  it('matches parseCssColor on hex, rgb/rgba, hsl/hsla (comma and space/slash), and basic keywords', () => {
    const samples = [
      '#0b7c78',
      '0B7C78',
      '#f0a8',
      '#ff000080',
      'rgb(255, 0, 128)',
      'rgba(255, 0, 128, 0.5)',
      'rgb(100%, 50%, 0%, 25%)',
      'rgb(255 0 0)',
      'rgb(0 128 255 / 0.25)',
      'rgb(0 128 255 / 50%)',
      'rgb(0 0 0 / none)',
      'rgb(none 128 64)',
      'hsl(120, 100%, 25%)',
      'hsla(240deg, 100%, 50%, 0.5)',
      'hsl(120 100% 25%)',
      'hsl(0.5turn 100% 50% / 75%)',
      'hsl(200grad 50% 50% / none)',
      'hsl(3.14159265rad 100% 50%)',
      'white',
      'black',
      'red',
      'teal',
      'transparent',
    ];
    for (const sample of samples) {
      const basic = parseBasicCssColor(sample);
      const full = parseCssColor(sample);
      expect(basic, sample).not.toBeNull();
      expect(basic!.r, `${sample}.r`).toBeCloseTo(full.r, 5);
      expect(basic!.g, `${sample}.g`).toBeCloseTo(full.g, 5);
      expect(basic!.b, `${sample}.b`).toBeCloseTo(full.b, 5);
      expect(basic!.alpha, `${sample}.alpha`).toBeCloseTo(full.alpha, 5);
    }
  });

  it('returns null for extended named colors and CSS Color 4 syntax so callers can lazy-load culori', () => {
    for (const extended of [
      'rebeccapurple',
      'coral',
      'cornflowerblue',
      'oklch(70% 0.4 30)',
      'lab(50% 40 30)',
      'lch(50% 40 30)',
      'hwb(120 20% 30%)',
      'color(display-p3 1 0.5 0)',
    ]) {
      expect(parseBasicCssColor(extended), extended).toBeNull();
      expect(couldBeExtendedCssColor(extended), extended).toBe(true);
    }
    expect(couldBeExtendedCssColor('🎨')).toBe(false);
    expect(couldBeExtendedCssColor('__proto__')).toBe(false);
  });

  it('parses oklch() strings to match parseCssColor', () => {
    for (const sample of [
      'oklch(50% 0.1 30)',
      'oklch(0.7 0.4 30 / 0.5)',
      'oklch(60% 50% 0.25turn / none)',
      'oklch(none 0.1 none)',
    ]) {
      const parsed = parseOklchCssColor(sample);
      const full = parseCssColor(sample);
      expect(parsed, sample).not.toBeNull();
      expect(parsed!.r, `${sample}.r`).toBeCloseTo(full.r, 3);
      expect(parsed!.g, `${sample}.g`).toBeCloseTo(full.g, 3);
      expect(parsed!.b, `${sample}.b`).toBeCloseTo(full.b, 3);
      expect(parsed!.alpha, `${sample}.alpha`).toBeCloseTo(full.alpha, 5);
    }
  });
});
