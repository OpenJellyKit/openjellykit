import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { describeNoise, dimensions, renderNoise, seededRandom } from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);

const pixel = (data: Uint8ClampedArray, width: number, x: number, y: number) =>
  Array.from(data.slice((y * width + x) * 4, (y * width + x) * 4 + 4));

describe('seededRandom', () => {
  it('repeats for a seed, differs between seeds and stays in [0, 1)', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    const c = seededRandom(43);
    const first = Array.from({ length: 1000 }, () => a());
    expect(Array.from({ length: 1000 }, () => b())).toEqual(first);
    expect(Array.from({ length: 1000 }, () => c())).not.toEqual(first);
    expect(first.every((value) => value >= 0 && value < 1)).toBe(true);
  });

  it('is close to uniform', () => {
    const random = seededRandom(7);
    const buckets = new Array<number>(10).fill(0);
    for (let i = 0; i < 100_000; i += 1) {
      const index = Math.floor(random() * 10);
      buckets[index] = (buckets[index] ?? 0) + 1;
    }
    for (const count of buckets) expect(Math.abs(count - 10_000)).toBeLessThan(500);
  });
});

describe('renderNoise', () => {
  it('at full strength over a background, grey noise is the noise itself', () => {
    const data = renderNoise(64, 64, { ...base, opacity: 100 });
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) {
      expect(data[i]).toBe(data[i + 1]);
      expect(data[i]).toBe(data[i + 2]);
      expect(data[i + 3]).toBe(255);
      sum += data[i] ?? 0;
    }
    // The mean of uniform bytes 0 to 255 is 127.5.
    expect(Math.abs(sum / (64 * 64) - 127.5)).toBeLessThan(6);
  });

  it('mixes the noise into the background at the chosen strength', () => {
    const full = renderNoise(8, 8, { ...base, opacity: 100, background: '#000000' });
    const half = renderNoise(8, 8, { ...base, opacity: 50, background: '#ffffff' });
    for (let i = 0; i < full.length; i += 4) {
      // 255 + (v - 255) × 0.5, rounded by the clamped array.
      expect(Math.abs((half[i] ?? 0) - (255 + ((full[i] ?? 0) - 255) / 2))).toBeLessThanOrEqual(
        0.5,
      );
    }
  });

  it('keeps the noise in its own alpha when the background is transparent', () => {
    const data = renderNoise(4, 4, { ...base, transparent: true, opacity: 40 });
    for (let i = 3; i < data.length; i += 4) expect(data[i]).toBe(102);
  });

  it('paints colored noise with independent channels', () => {
    const data = renderNoise(32, 32, { ...base, mode: 'color', opacity: 100 });
    let differing = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] !== data[i + 1]) differing += 1;
    expect(differing).toBeGreaterThan(900);
  });

  it('paints single-color specks whose alpha carries the noise', () => {
    const data = renderNoise(16, 16, {
      ...base,
      mode: 'tint',
      tint: '#ff0000',
      transparent: true,
      opacity: 100,
    });
    for (let i = 0; i < data.length; i += 4) {
      expect([data[i], data[i + 1], data[i + 2]]).toEqual([255, 0, 0]);
    }
    const alphas = new Set(Array.from({ length: 256 }, (_, k) => data[k * 4 + 3]));
    expect(alphas.size).toBeGreaterThan(100);
  });

  it('fills each grain block with one value, including clipped blocks at the edges', () => {
    const width = 10;
    const data = renderNoise(width, 7, { ...base, grain: 3, opacity: 100 });
    expect(pixel(data, width, 1, 1)).toEqual(pixel(data, width, 0, 0));
    expect(pixel(data, width, 2, 2)).toEqual(pixel(data, width, 0, 0));
    // Column 9 is alone in the fourth block across, row 6 alone in the third block down.
    expect(pixel(data, width, 9, 6)).not.toEqual(pixel(data, width, 8, 6));
    expect(pixel(data, width, 9, 6)).not.toEqual(pixel(data, width, 9, 5));
    const left = pixel(data, width, 2, 0);
    const right = pixel(data, width, 3, 0);
    const next = pixel(data, width, 5, 0);
    expect(right).toEqual(next);
    expect(left).not.toEqual(right);
  });

  it('gives the same texture for the same seed and another for a new seed', () => {
    const a = renderNoise(16, 16, base);
    expect(renderNoise(16, 16, base)).toEqual(a);
    expect(renderNoise(16, 16, { ...base, seed: 2 })).not.toEqual(a);
  });

  it('renders the largest size quickly and refuses anything larger', () => {
    const started = performance.now();
    expect(renderNoise(2048, 2048, base)).toHaveLength(2048 * 2048 * 4);
    expect(performance.now() - started).toBeLessThan(2000);
    for (const [w, h] of [
      [2049, 10],
      [0, 10],
      [10, 1.5],
    ] as const)
      expect(() => renderNoise(w, h, base)).toThrow(
        'Width and height must be whole numbers from 1 to 2048 pixels.',
      );
  });

  it('works for a one-pixel texture', () => {
    expect(renderNoise(1, 1, base)).toHaveLength(4);
  });

  it('copes with hostile option values and a grain larger than the image', () => {
    const hostile: Options = {
      ...base,
      grain: Number.NaN,
      opacity: Number.NaN,
      seed: -5.5,
      background: 'not a color',
    };
    const data = renderNoise(3, 2, hostile);
    expect(data).toHaveLength(24);
    expect(Array.from(data).every((value) => Number.isInteger(value))).toBe(true);
    const big = renderNoise(5, 3, { ...base, grain: 8, mode: 'color' });
    expect(
      new Set(Array.from({ length: 15 }, (_, i) => pixel(big, 5, i % 5, Math.floor(i / 5)).join())),
    ).toHaveProperty('size', 1);
    expect(() => renderNoise(Number.NaN, 4, base)).toThrow('whole numbers');
  });
});

describe('dimensions and description', () => {
  it('rounds and clamps sizes', () => {
    expect(dimensions({ ...base, width: 100.4, height: 9999 })).toEqual({
      width: 100,
      height: 2048,
    });
    expect(dimensions({ ...base, width: Number.NaN, height: -3 })).toEqual({
      width: 512,
      height: 1,
    });
  });

  it('describes the texture', () => {
    expect(describeNoise(base)).toBe('Noise texture, 512 by 512 pixels, at 30% strength');
  });
});
