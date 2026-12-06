import { describe, expect, it } from 'vitest';
import { whiteBalance, type Pixels } from '@/engines/image-tone';
import { effectOutputName } from '@/engines/pixel-effects';
import { balanceOf, KEEP_FORMAT, SUFFIX } from './logic';
import type { Options } from './options';

function px(colors: number[][]): Pixels {
  return {
    width: colors.length,
    height: colors.length ? 1 : 0,
    data: Uint8ClampedArray.from(colors.flat()),
  };
}

const base: Options = { method: 'gray-world', color: '#d8cbb4', strength: 100 };
const run = (pixels: Pixels, options: Partial<Options>) =>
  Array.from(whiteBalance(pixels, balanceOf({ ...base, ...options })).pixels.data);

describe('balanceOf', () => {
  it('maps each method and scales the strength', () => {
    expect(balanceOf(base)).toEqual({ method: 'gray-world', strength: 1 });
    expect(balanceOf({ ...base, method: 'white-patch', strength: 40 })).toEqual({
      method: 'white-patch',
      strength: 0.4,
    });
    expect(balanceOf({ ...base, method: 'neutral', color: '#a0a0a0' })).toEqual({
      method: 'neutral',
      color: '#a0a0a0',
      strength: 1,
    });
  });
  it('clamps a strength out of range', () => {
    expect(balanceOf({ ...base, strength: 250 }).strength).toBe(1);
    expect(balanceOf({ ...base, strength: -5 }).strength).toBe(0);
    expect(balanceOf({ ...base, strength: NaN }).strength).toBe(1);
  });
});

describe('correction', () => {
  it('neutralises a warm cast on a uniform picture', () => {
    const [r, g, b, a] = run(px([[200, 170, 130, 255]]), {});
    expect(Math.max(r!, g!, b!) - Math.min(r!, g!, b!)).toBeLessThanOrEqual(1);
    expect(a).toBe(255);
  });
  it('leaves the picture alone at 0 % strength', () => {
    expect(run(px([[200, 170, 130, 255]]), { strength: 0 })).toEqual([200, 170, 130, 255]);
  });
  it('makes the chosen neutral colour grey', () => {
    const [r, g, b] = run(
      px([
        [0xd8, 0xcb, 0xb4, 255],
        [40, 50, 60, 9],
      ]),
      { method: 'neutral' },
    );
    expect(Math.max(r!, g!, b!) - Math.min(r!, g!, b!)).toBeLessThanOrEqual(1);
  });
  it('explains a neutral colour it cannot use', () => {
    expect(() => run(px([[1, 2, 3, 255]]), { method: 'neutral', color: '#000000' })).toThrow(
      'black or almost black',
    );
  });
  it('explains a picture with nothing visible', () => {
    expect(() => run(px([[1, 2, 3, 0]]), {})).toThrow('no visible pixels');
    expect(() => run(px([]), { method: 'white-patch' })).toThrow('no visible pixels');
  });
});

describe('output name', () => {
  it('adds the suffix and keeps Unicode names', () => {
    expect(effectOutputName('Été 🌅.JPG', SUFFIX, 'jpg')).toBe('Été 🌅-balanced.jpg');
    expect(effectOutputName('  ', SUFFIX, 'png')).toBe('image-balanced.png');
    expect(KEEP_FORMAT).toBe(true);
  });
});

describe('review probes', () => {
  it('limits the gains on a picture with only one colour, and keeps alpha', () => {
    const out = run(
      px([
        [255, 0, 0, 255],
        [200, 0, 0, 10],
      ]),
      {},
    );
    expect(out.every((v) => Number.isInteger(v) && v >= 0 && v <= 255)).toBe(true);
    expect(out[3]).toBe(255);
    expect(out[7]).toBe(10);
  });

  it('uses the clipped pixels when every pixel is clipped (white patch)', () => {
    const out = run(
      px([
        [255, 240, 200, 255],
        [255, 250, 210, 255],
      ]),
      { method: 'white-patch' },
    );
    expect(out.every((v) => Number.isInteger(v) && v >= 0 && v <= 255)).toBe(true);
  });

  it('refuses a malformed neutral colour in words', () => {
    expect(() => run(px([[100, 100, 100, 255]]), { method: 'neutral', color: 'red' })).toThrow(
      /#rrggbb/,
    );
  });
});
