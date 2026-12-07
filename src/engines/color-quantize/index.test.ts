import { describe, expect, it } from 'vitest';
import { kMeans, medianCut, quantizePixels, samplePixels, toHex, MAX_COLORS } from './index';

/** RGBA bytes from runs of [r, g, b, a, pixelCount]. */
function image(...runs: [number, number, number, number, number][]): Uint8ClampedArray {
  const total = runs.reduce((sum, run) => sum + run[4], 0);
  const data = new Uint8ClampedArray(total * 4);
  let at = 0;
  for (const [r, g, b, a, n] of runs) {
    for (let i = 0; i < n; i += 1) {
      data.set([r, g, b, a], at);
      at += 4;
    }
  }
  return data;
}

describe('toHex', () => {
  it('writes lower-case six-digit hex, rounding and clamping', () => {
    expect(toHex(0, 0, 0)).toBe('#000000');
    expect(toHex(255, 128, 15)).toBe('#ff800f');
    expect(toHex(300, -4, 12.6)).toBe('#ff000d');
  });
});

describe('samplePixels', () => {
  it('skips pixels under the alpha threshold', () => {
    const data = image([10, 20, 30, 255, 2], [1, 2, 3, 0, 3], [9, 9, 9, 128, 1]);
    expect([...samplePixels(data)]).toEqual([10, 20, 30, 10, 20, 30, 9, 9, 9]);
    expect(samplePixels(data, { alphaThreshold: 0 }).length).toBe(18);
  });

  it('spreads a capped sample evenly', () => {
    const data = image([0, 0, 0, 255, 50], [255, 255, 255, 255, 50]);
    const sample = samplePixels(data, { maxSamples: 10 });
    expect(sample.length).toBe(30);
    const whites = [...sample].filter((v) => v === 255).length / 3;
    expect(whites).toBe(5);
  });

  it('handles empty input', () => {
    expect(samplePixels(new Uint8ClampedArray(0)).length).toBe(0);
  });
});

describe('medianCut', () => {
  it('separates two flat colors exactly, with their shares', () => {
    const samples = samplePixels(image([255, 0, 0, 255, 30], [0, 0, 255, 255, 10]));
    expect(medianCut(samples, 2)).toEqual([
      { r: 255, g: 0, b: 0, hex: '#ff0000', count: 30, share: 0.75 },
      { r: 0, g: 0, b: 255, hex: '#0000ff', count: 10, share: 0.25 },
    ]);
  });

  it('returns fewer colors than asked when the picture has fewer', () => {
    const samples = samplePixels(image([12, 34, 56, 255, 9]));
    const result = medianCut(samples, 8);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ hex: '#0c2238', share: 1 });
  });

  it('averages a group into its perceptual OKLab mean color', () => {
    const samples = samplePixels(image([0, 0, 0, 255, 1], [100, 100, 100, 255, 1]));
    // In OKLab, L(0) = 0 and L(100) ≈ 0.5032; midpoint L ≈ 0.2516 converts to sRGB (34, 34, 34).
    expect(medianCut(samples, 1)).toEqual([
      { r: 34, g: 34, b: 34, hex: '#222222', count: 2, share: 1 },
    ]);
  });

  it('rejects a count out of range', () => {
    const samples = new Uint8Array([1, 2, 3]);
    expect(() => medianCut(samples, 0)).toThrow('Choose between 1 and 32 colors.');
    expect(() => medianCut(samples, MAX_COLORS + 1)).toThrow('Choose between 1 and 32 colors.');
    expect(() => medianCut(samples, 2.5)).toThrow('Choose between 1 and 32 colors.');
  });

  it('splits when the median is the top value', () => {
    // 3 of 4 pixels share the maximum red value.
    const samples = samplePixels(image([200, 0, 0, 255, 3], [10, 0, 0, 255, 1]));
    const hexes = medianCut(samples, 2).map((c) => c.hex);
    expect(hexes).toEqual(['#c80000', '#0a0000']);
  });
});

describe('kMeans', () => {
  it('finds three well separated clusters and their sizes', () => {
    const data = image(
      [250, 10, 10, 255, 50],
      [245, 15, 5, 255, 50],
      [10, 200, 30, 255, 60],
      [20, 20, 220, 255, 40],
    );
    const colors = kMeans(samplePixels(data), 3);
    expect(colors.map((c) => [c.hex, c.count])).toEqual([
      ['#f70d07', 100],
      ['#0ac81e', 60],
      ['#1414dc', 40],
    ]);
    expect(colors.reduce((sum, c) => sum + c.share, 0)).toBeCloseTo(1, 10);
  });

  it('never does worse than its median-cut start on total error', () => {
    const data = new Uint8ClampedArray(4 * 3000);
    let seed = 7;
    for (let i = 0; i < data.length; i += 1) {
      seed = (seed * 1103515245 + 12345) >>> 0;
      data[i] = i % 4 === 3 ? 255 : seed >>> 24;
    }
    const samples = samplePixels(data);
    const error = (colors: { r: number; g: number; b: number }[]) => {
      let sum = 0;
      for (let i = 0; i < samples.length; i += 3) {
        let best = Infinity;
        for (const c of colors) {
          const d =
            (samples[i]! - c.r) ** 2 + (samples[i + 1]! - c.g) ** 2 + (samples[i + 2]! - c.b) ** 2;
          best = Math.min(best, d);
        }
        sum += best;
      }
      return sum;
    };
    expect(error(kMeans(samples, 6))).toBeLessThanOrEqual(error(medianCut(samples, 6)));
  });

  it('is deterministic', () => {
    const data = image([1, 2, 3, 255, 5], [200, 100, 50, 255, 7], [90, 90, 90, 255, 3]);
    expect(kMeans(samplePixels(data), 3)).toEqual(kMeans(samplePixels(data), 3));
  });

  it('gives nothing for no samples', () => {
    expect(kMeans(new Uint8Array(0), 4)).toEqual([]);
  });
});

describe('quantizePixels', () => {
  it('reports the sample and pixel counts and ignores transparency', () => {
    const data = image([0, 128, 255, 255, 6], [0, 0, 0, 0, 4]);
    const result = quantizePixels(data, { count: 4, method: 'median-cut' });
    expect(result.pixels).toBe(10);
    expect(result.sampled).toBe(6);
    expect(result.colors).toEqual([{ r: 0, g: 128, b: 255, hex: '#0080ff', count: 6, share: 1 }]);
  });

  it('refuses a fully transparent picture', () => {
    expect(() => quantizePixels(image([9, 9, 9, 0, 10]), { count: 3 })).toThrow(
      'Every pixel in this picture is transparent, so there are no colors to find.',
    );
  });

  it('handles a large picture of a million pixels quickly, within the sample cap', () => {
    const data = new Uint8ClampedArray(1000 * 1000 * 4);
    for (let i = 0; i < data.length; i += 4) {
      const pixel = i / 4;
      data[i] = pixel % 1000 < 500 ? 230 : 20;
      data[i + 1] = 60;
      data[i + 2] = pixel < 500_000 ? 40 : 200;
      data[i + 3] = 255;
    }
    const started = performance.now();
    const result = quantizePixels(data, { count: 4 });
    expect(performance.now() - started).toBeLessThan(3000);
    expect(result.sampled).toBeLessThanOrEqual(100_000);
    expect(result.colors.map((c) => c.hex).sort()).toEqual(
      ['#143c28', '#143cc8', '#e63c28', '#e63cc8'].sort(),
    );
    for (const color of result.colors) expect(color.share).toBeCloseTo(0.25, 2);
  });
});

describe('hostile and boundary input', () => {
  it('finds the full 32 colors in a dense gradient, with shares summing to one', () => {
    const data = new Uint8ClampedArray(256 * 256 * 4);
    for (let i = 0; i < 256 * 256; i += 1) data.set([i & 255, i >> 8, (i * 7) & 255, 255], i * 4);
    for (const method of ['kmeans', 'median-cut'] as const) {
      const { colors } = quantizePixels(data, { count: MAX_COLORS, method });
      expect(colors).toHaveLength(MAX_COLORS);
      expect(colors.reduce((sum, c) => sum + c.share, 0)).toBeCloseTo(1, 9);
      expect(new Set(colors.map((c) => c.hex)).size).toBe(MAX_COLORS);
    }
  });

  it('gives one color for a flat picture whatever count is asked', () => {
    expect(quantizePixels(image([10, 20, 30, 255, 500]), { count: 16 }).colors).toEqual([
      { r: 10, g: 20, b: 30, hex: '#0a141e', count: 500, share: 1 },
    ]);
  });

  it('averages everything into one color when one is asked', () => {
    const pair = new Uint8Array([0, 0, 0, 255, 255, 255]);
    // In OKLab, L = 0.5 (linear 0.125) converts to sRGB (99, 99, 99) = #636363.
    expect(medianCut(pair, 1)[0]?.hex).toBe('#636363');
    expect(kMeans(pair, 1)[0]?.hex).toBe('#636363');
  });

  it('keeps a lone pixel at alpha 128 and drops one at 127', () => {
    expect(quantizePixels(image([1, 2, 3, 128, 1]), { count: 2 }).sampled).toBe(1);
    expect(() => quantizePixels(image([1, 2, 3, 127, 1]), { count: 2 })).toThrow();
  });
});
