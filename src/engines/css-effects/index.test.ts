import { describe, expect, it } from 'vitest';
import {
  contrastRatio,
  declarations,
  luminance,
  mix,
  num,
  parseHex,
  px,
  readableOn,
  rule,
  seededRandom,
  shade,
  shadowLayer,
  shadowList,
  toHex,
  toStyleObject,
  withAlpha,
} from './index';

describe('parseHex and toHex', () => {
  it('reads six- and three-digit hex in either case', () => {
    expect(parseHex('#0b7c78')).toEqual({ r: 11, g: 124, b: 120 });
    expect(parseHex('#FFF')).toEqual({ r: 255, g: 255, b: 255 });
    expect(parseHex('  a0b  ')).toEqual({ r: 170, g: 0, b: 187 });
  });

  it('refuses anything else with a readable message', () => {
    for (const bad of ['', '#12', '#12345', '#ggg', 'red', '#1234567', '#😀😀😀']) {
      expect(() => parseHex(bad)).toThrow('is not a color in #rrggbb form.');
    }
  });

  it('round-trips and clamps', () => {
    expect(toHex(parseHex('#7c3aed'))).toBe('#7c3aed');
    expect(toHex({ r: -4, g: 300, b: 127.5 })).toBe('#00ff80');
  });
});

describe('num and px', () => {
  it('rounds, trims zeros and never prints -0', () => {
    expect(num(1.005, 2)).toBe('1');
    expect(num(0.1 + 0.2)).toBe('0.3');
    expect(num(-0.001)).toBe('0');
    expect(num(2.5)).toBe('2.5');
    expect(num(1e6)).toBe('1000000');
  });

  it('writes zero lengths without a unit', () => {
    expect(px(0)).toBe('0');
    expect(px(-0.0001)).toBe('0');
    expect(px(12)).toBe('12px');
    expect(px(-3.25)).toBe('-3.25px');
    expect(px(40, '%')).toBe('40%');
  });
});

describe('colors', () => {
  it('adds alpha as rgba and keeps opaque colors as hex', () => {
    expect(withAlpha('#0f172a', 0.25)).toBe('rgba(15, 23, 42, 0.25)');
    expect(withAlpha('#0F172A', 1)).toBe('#0f172a');
    expect(withAlpha('#ffffff', 0)).toBe('rgba(255, 255, 255, 0)');
    expect(withAlpha('#ffffff', 2)).toBe('#ffffff');
    expect(withAlpha('#000000', 1 / 3)).toBe('rgba(0, 0, 0, 0.333)');
  });

  it('mixes in sRGB and shades towards white or black', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mix('#ff0000', '#0000ff', 0)).toBe('#ff0000');
    expect(mix('#ff0000', '#0000ff', 1)).toBe('#0000ff');
    expect(mix('#ff0000', '#0000ff', 5)).toBe('#0000ff');
    expect(shade('#e0e0e0', -0.15)).toBe('#bebebe');
    expect(shade('#e0e0e0', 0.15)).toBe('#e5e5e5');
    expect(shade('#123456', 0)).toBe('#123456');
  });

  it('computes WCAG luminance and contrast with known values', () => {
    expect(luminance('#ffffff')).toBeCloseTo(1, 6);
    expect(luminance('#000000')).toBe(0);
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 6);
    expect(contrastRatio('#ffffff', '#ffffff')).toBe(1);
    // A widely published pair: #767676 on white is 4.54:1.
    expect(contrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });

  it('picks the readable text color', () => {
    expect(readableOn('#ffffff')).toBe('#111111');
    expect(readableOn('#0b7c78')).toBe('#ffffff');
    expect(readableOn('#ffd60a')).toBe('#111111');
  });
});

describe('shadows', () => {
  it('writes box-shadow layers in CSS order', () => {
    expect(shadowLayer({ x: 0, y: 10, blur: 30, spread: -5, color: '#000' })).toBe(
      '0 10px 30px -5px #000',
    );
    expect(shadowLayer({ x: 2, y: 2, blur: 0, spread: 0, color: 'red', inset: true })).toBe(
      'inset 2px 2px 0 red',
    );
    expect(shadowLayer({ x: -1.5, y: 0, blur: -4, color: 'red' })).toBe('-1.5px 0 0 red');
  });

  it('drops spread and inset for text-shadow', () => {
    expect(
      shadowLayer({ x: 1, y: 1, blur: 2, spread: 9, color: '#111', inset: true }, 'text'),
    ).toBe('1px 1px 2px #111');
  });

  it('joins layers, and says none for an empty list', () => {
    expect(shadowList([])).toBe('none');
    expect(
      shadowList([
        { x: 1, y: 1, blur: 0, color: 'a' },
        { x: 2, y: 2, blur: 0, color: 'b' },
      ]),
    ).toBe('1px 1px 0 a, 2px 2px 0 b');
  });
});

describe('seededRandom', () => {
  it('repeats for a seed and differs between seeds', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    const c = seededRandom(43);
    const first = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(first);
    expect(c()).not.toBe(first[0]);
  });

  it('stays in [0, 1) over many draws, including odd seeds', () => {
    for (const seed of [0, -1, 2 ** 40, 1.9, Number.MAX_SAFE_INTEGER]) {
      const next = seededRandom(seed);
      let min = 1;
      let max = 0;
      for (let index = 0; index < 20_000; index += 1) {
        const value = next();
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
      expect(min).toBeGreaterThanOrEqual(0);
      expect(max).toBeLessThan(1);
      expect(max - min).toBeGreaterThan(0.9);
    }
  });
});

describe('rules', () => {
  it('formats declarations and rules', () => {
    expect(declarations({ color: 'red', 'box-shadow': 'none' })).toBe(
      'color: red;\nbox-shadow: none;',
    );
    expect(rule('.card', { color: 'red' })).toBe('.card {\n  color: red;\n}');
  });

  it('turns properties into React style keys, vendor prefixes included', () => {
    expect(
      toStyleObject({
        'box-shadow': 'none',
        '-webkit-backdrop-filter': 'blur(2px)',
        'border-top-left-radius': '1px',
      }),
    ).toEqual({
      boxShadow: 'none',
      WebkitBackdropFilter: 'blur(2px)',
      borderTopLeftRadius: '1px',
    });
  });
});
