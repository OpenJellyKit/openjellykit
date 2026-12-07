import { describe, expect, it } from 'vitest';
import type { Pixels } from '@/engines/pixel-effects';
import { defaultValues } from '@/lib/fields';
import { bilateralFilter, blend, denoise, medianFilter } from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);

/** A deterministic pseudo-random picture. */
function noise(width: number, height: number, seed = 1): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  let x = seed;
  for (let i = 0; i < data.length; i++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    data[i] = (i & 3) === 3 ? 255 - (x % 7) : x % 256;
  }
  return { width, height, data };
}

function flat(width: number, height: number, rgba: number[]): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set(rgba, i);
  return { width, height, data };
}

/** The textbook median: sort each window. A second, independent implementation. */
function naiveMedian(p: Pixels, r: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(p.data.length);
  const clamp = (v: number, n: number) => Math.min(n - 1, Math.max(0, v));
  for (let y = 0; y < p.height; y++)
    for (let x = 0; x < p.width; x++) {
      const i = (y * p.width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const values: number[] = [];
        for (let dy = -r; dy <= r; dy++)
          for (let dx = -r; dx <= r; dx++)
            values.push(
              p.data[(clamp(y + dy, p.height) * p.width + clamp(x + dx, p.width)) * 4 + c] ?? 0,
            );
        values.sort((a, b) => a - b);
        out[i + c] = values[(values.length - 1) / 2] ?? 0;
      }
      out[i + 3] = p.data[i + 3] ?? 0;
    }
  return out;
}

describe('medianFilter', () => {
  it('matches a sorted-window median exactly at every radius', () => {
    const p = noise(23, 17, 7);
    for (let r = 1; r <= 5; r++) expect(medianFilter(p, r).data).toEqual(naiveMedian(p, r));
  });

  it('removes salt-and-pepper specks completely', () => {
    const p = flat(20, 20, [100, 120, 140, 255]);
    for (const at of [0, 45, 210, 399])
      p.data.set(at % 2 ? [255, 255, 255, 255] : [0, 0, 0, 255], at * 4);
    const out = medianFilter(p, 1);
    expect(out.data).toEqual(flat(20, 20, [100, 120, 140, 255]).data);
  });

  it('keeps alpha, tiny pictures and clamps the radius', () => {
    const p = noise(1, 1);
    expect(medianFilter(p, 3).data).toEqual(p.data);
    const q = noise(5, 2, 3);
    expect(medianFilter(q, 99).data).toEqual(naiveMedian(q, 5));
    expect(medianFilter(q, 0).data).toEqual(naiveMedian(q, 1));
    expect(medianFilter(q, Number.NaN).data).toEqual(naiveMedian(q, 1));
    expect(
      medianFilter({ width: 0, height: 0, data: new Uint8ClampedArray(0) }, 2).data,
    ).toHaveLength(0);
  });

  it('filters a megapixel at the largest radius promptly, with progress', () => {
    const seen: number[] = [];
    const out = medianFilter(noise(1000, 1000), 5, (f) => seen.push(f));
    expect(out.data).toHaveLength(4_000_000);
    expect(seen.length).toBeGreaterThan(10);
  });
});

/** The bilateral formula written out directly, for a single pixel. */
function naiveBilateral(p: Pixels, r: number, sr: number, x: number, y: number): number[] {
  const ss = Math.max(0.5, r / 2);
  const i = (y * p.width + x) * 4;
  let sum = 0;
  const acc = [0, 0, 0];
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      const nx = Math.min(p.width - 1, Math.max(0, x + dx));
      const ny = Math.min(p.height - 1, Math.max(0, y + dy));
      const j = (ny * p.width + nx) * 4;
      let d = 0;
      for (let c = 0; c < 3; c++) d += ((p.data[j + c] ?? 0) - (p.data[i + c] ?? 0)) ** 2;
      const w = Math.exp(-(dx * dx + dy * dy) / (2 * ss * ss)) * Math.exp(-(d / 3) / (2 * sr * sr));
      sum += w;
      for (let c = 0; c < 3; c++) acc[c] = (acc[c] ?? 0) + (p.data[j + c] ?? 0) * w;
    }
  return acc.map((v) => Math.round(v / sum));
}

describe('bilateralFilter', () => {
  it('matches the formula pixel by pixel', () => {
    const p = noise(9, 7, 11);
    for (const [r, sr] of [
      [1, 10],
      [2, 40],
      [4, 100],
    ] as const) {
      const out = bilateralFilter(p, r, sr);
      for (const [x, y] of [
        [0, 0],
        [4, 3],
        [8, 6],
      ] as const) {
        const i = (y * 9 + x) * 4;
        expect(Array.from(out.data.subarray(i, i + 3))).toEqual(naiveBilateral(p, r, sr, x, y));
      }
    }
  });

  it('leaves a flat picture alone and keeps a strong edge sharp', () => {
    const f = flat(6, 6, [30, 60, 90, 200]);
    expect(bilateralFilter(f, 3, 50).data).toEqual(f.data);
    const edge = flat(10, 4, [0, 0, 0, 255]);
    for (let y = 0; y < 4; y++)
      for (let x = 5; x < 10; x++) edge.data.set([200, 200, 200, 255], (y * 10 + x) * 4);
    const out = bilateralFilter(edge, 3, 10);
    expect(out.data[4 * 4]).toBe(0);
    expect(out.data[5 * 4]).toBe(200);
  });

  it('smooths mild noise', () => {
    const p = noise(30, 30);
    const variance = (q: Pixels) => {
      let sum = 0;
      let sq = 0;
      const n = q.data.length / 4;
      for (let i = 0; i < q.data.length; i += 4) {
        sum += q.data[i] ?? 0;
        sq += (q.data[i] ?? 0) ** 2;
      }
      return sq / n - (sum / n) ** 2;
    };
    expect(variance(bilateralFilter(p, 3, 100))).toBeLessThan(variance(p) / 3);
  });

  it('handles tiny images smaller than 2r + 1, empty images, and preserves alpha', () => {
    expect(
      bilateralFilter({ width: 0, height: 0, data: new Uint8ClampedArray(0) }, 3, 25).data,
    ).toHaveLength(0);
    const single = noise(1, 1, 2);
    expect(bilateralFilter(single, 5, 25).data).toEqual(single.data);
    const tiny = noise(4, 3, 19);
    const out = bilateralFilter(tiny, 5, 30);
    for (let y = 0; y < tiny.height; y++) {
      for (let x = 0; x < tiny.width; x++) {
        const i = (y * tiny.width + x) * 4;
        expect(Array.from(out.data.subarray(i, i + 3))).toEqual(naiveBilateral(tiny, 5, 30, x, y));
        expect(out.data[i + 3]).toBe(tiny.data[i + 3]);
      }
    }
  });

  it('matches the formula across both interior and border pixels and keeps interior edges sharp', () => {
    const p = noise(15, 13, 23);
    const out = bilateralFilter(p, 2, 25);
    for (let y = 0; y < p.height; y++) {
      for (let x = 0; x < p.width; x++) {
        const i = (y * p.width + x) * 4;
        expect(Array.from(out.data.subarray(i, i + 3))).toEqual(naiveBilateral(p, 2, 25, x, y));
        expect(out.data[i + 3]).toBe(p.data[i + 3]);
      }
    }

    const solid = flat(16, 16, [42, 128, 210, 180]);
    expect(bilateralFilter(solid, 4, 25).data).toEqual(solid.data);

    const edge = flat(20, 15, [10, 20, 30, 255]);
    for (let y = 0; y < 15; y++)
      for (let x = 10; x < 20; x++) edge.data.set([230, 220, 210, 255], (y * 20 + x) * 4);
    const filtered = bilateralFilter(edge, 3, 10);
    // Interior pixels immediately on either side of the sharp step stay sharp.
    expect(Array.from(filtered.data.subarray((7 * 20 + 9) * 4, (7 * 20 + 9) * 4 + 3))).toEqual([
      10, 20, 30,
    ]);
    expect(Array.from(filtered.data.subarray((7 * 20 + 10) * 4, (7 * 20 + 10) * 4 + 3))).toEqual([
      230, 220, 210,
    ]);
  });

  it('filters a large image with progress callbacks promptly', () => {
    const seen: number[] = [];
    const out = bilateralFilter(noise(400, 300, 29), 3, 25, (f) => seen.push(f));
    expect(out.data).toHaveLength(400 * 300 * 4);
    expect(seen.length).toBeGreaterThan(10);
  });
});

describe('blend and denoise', () => {
  it('mixes by the strength, keeping the filtered alpha', () => {
    const a = flat(1, 1, [0, 100, 200, 10]);
    const b = flat(1, 1, [100, 100, 0, 20]);
    expect(Array.from(blend(a, b, 50).data)).toEqual([50, 100, 100, 20]);
    expect(blend(a, b, 100)).toBe(b);
    expect(Array.from(blend(a, b, 0).data)).toEqual([0, 100, 200, 20]);
  });

  it('runs the chosen method with its own strength', () => {
    const p = noise(12, 12, 5);
    expect(denoise(p, base).data).toEqual(naiveMedian(p, 1));
    const half = denoise(p, { ...base, blend: 50 });
    expect(half.data).toEqual(blend(p, { ...p, data: naiveMedian(p, 1) }, 50).data);
    expect(denoise(p, { ...base, method: 'bilateral', radius: 2, smoothing: 40 }).data).toEqual(
      bilateralFilter(p, 2, 40).data,
    );
  });
});
