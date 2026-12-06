import { describe, expect, it } from 'vitest';
import { CHANGED_RGB, diffPixels, pixelDelta } from './index';

function solid(width: number, height: number, rgba: [number, number, number, number]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set(rgba, i);
  return data;
}

function setPixel(
  data: Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
  rgba: [number, number, number, number],
) {
  data.set(rgba, (y * width + x) * 4);
}

describe('pixelDelta', () => {
  it('is the largest channel difference for opaque pixels', () => {
    expect(pixelDelta([10, 20, 30, 255], 0, [10, 25, 0, 255], 0)).toBe(30);
    expect(pixelDelta([0, 0, 0, 255], 0, [255, 255, 255, 255], 0)).toBe(255);
    expect(pixelDelta([7, 7, 7, 255], 0, [7, 7, 7, 255], 0)).toBe(0);
  });

  it('treats differently coloured transparent pixels as the same', () => {
    expect(pixelDelta([255, 0, 0, 0], 0, [0, 0, 255, 0], 0)).toBe(0);
  });

  it('counts a change in transparency', () => {
    expect(pixelDelta([255, 255, 255, 255], 0, [255, 255, 255, 0], 0)).toBe(255);
    // Half-transparent black over white is mid grey: 127.5 from white, plus the alpha change.
    expect(pixelDelta([0, 0, 0, 128], 0, [255, 255, 255, 255], 0)).toBe(128);
  });

  it('reads at any offset', () => {
    expect(pixelDelta([0, 0, 0, 0, 9, 9, 9, 255], 4, [9, 9, 9, 255], 0)).toBe(0);
  });
});

describe('diffPixels', () => {
  it('finds nothing between identical pictures', () => {
    const a = solid(4, 3, [12, 34, 56, 255]);
    const result = diffPixels(a, a.slice(), 4, 3);
    expect(result).toMatchObject({
      total: 12,
      changed: 0,
      maxDelta: 0,
      meanDelta: 0,
      bounds: null,
    });
    expect(Array.from(result.map.subarray(0, 4))).not.toEqual([...CHANGED_RGB, 255]);
  });

  it('counts changed pixels, bounds them and marks them on the map', () => {
    const a = solid(5, 4, [200, 200, 200, 255]);
    const b = a.slice();
    setPixel(b, 5, 1, 1, [200, 180, 200, 255]);
    setPixel(b, 5, 3, 2, [0, 0, 0, 255]);
    const result = diffPixels(a, b, 5, 4);
    expect(result).toMatchObject({
      changed: 2,
      maxDelta: 200,
      bounds: { x: 1, y: 1, width: 3, height: 2 },
    });
    expect(result.meanDelta).toBeCloseTo(220 / 20, 10);
    const at = (x: number, y: number) =>
      Array.from(result.map.subarray((y * 5 + x) * 4, (y * 5 + x) * 4 + 4));
    expect(at(1, 1)).toEqual([...CHANGED_RGB, 255]);
    expect(at(3, 2)).toEqual([...CHANGED_RGB, 255]);
    const ghost = at(0, 0);
    expect(ghost[0]).toBeGreaterThan(230);
    expect(ghost[3]).toBe(255);
  });

  it('ignores differences up to the tolerance', () => {
    const a = solid(2, 1, [100, 100, 100, 255]);
    const b = a.slice();
    setPixel(b, 2, 0, 0, [110, 100, 100, 255]);
    setPixel(b, 2, 1, 0, [111, 100, 100, 255]);
    expect(diffPixels(a, b, 2, 1, { tolerance: 10 })).toMatchObject({
      changed: 1,
      maxDelta: 11,
      bounds: { x: 1, y: 0, width: 1, height: 1 },
    });
    expect(diffPixels(a, b, 2, 1, { tolerance: 255 }).changed).toBe(0);
  });

  it('handles a single pixel and every pixel changed', () => {
    const result = diffPixels(solid(1, 1, [0, 0, 0, 255]), solid(1, 1, [255, 255, 255, 255]), 1, 1);
    expect(result).toMatchObject({
      changed: 1,
      total: 1,
      bounds: { x: 0, y: 0, width: 1, height: 1 },
    });
  });

  it('reports progress from 0 to 1 on a large picture', () => {
    const width = 2000;
    const height = 1000;
    const a = solid(width, height, [1, 2, 3, 255]);
    const b = a.slice();
    setPixel(b, width, width - 1, height - 1, [9, 2, 3, 255]);
    const seen: number[] = [];
    const result = diffPixels(a, b, width, height, { onProgress: (f) => seen.push(f) });
    expect(result.changed).toBe(1);
    expect(result.bounds).toEqual({ x: width - 1, y: height - 1, width: 1, height: 1 });
    expect(seen[0]).toBe(0);
    expect(seen.at(-1)).toBe(1);
    expect(seen.length).toBeGreaterThan(10);
  });

  it('refuses mismatched data and bad options', () => {
    const a = solid(2, 2, [0, 0, 0, 255]);
    expect(() => diffPixels(a, solid(2, 1, [0, 0, 0, 255]), 2, 2)).toThrow(
      'The pixel data does not match the size given for it.',
    );
    expect(() => diffPixels(a, a, 0, 2)).toThrow('Both pictures must have the same width');
    expect(() => diffPixels(a, a, 2, 2, { tolerance: 256 })).toThrow(
      'Tolerance must be a whole number from 0 to 255.',
    );
    expect(() => diffPixels(a, a, 2, 2, { tolerance: 1.5 })).toThrow('Tolerance');
  });
});
