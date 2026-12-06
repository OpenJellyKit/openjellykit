import { describe, expect, it } from 'vitest';
import { croppedName, cropRect, describeSource, ratioOf } from './logic';

const base = { ratioWidth: 1.91, ratioHeight: 1 };

describe('ratioOf', () => {
  it('reads the named ratios', () => {
    expect(ratioOf({ ...base, ratio: '1:1' })).toBe(1);
    expect(ratioOf({ ...base, ratio: '16:9' })).toBeCloseTo(16 / 9, 12);
    expect(ratioOf({ ...base, ratio: '9:16' })).toBeCloseTo(0.5625, 12);
    expect(ratioOf({ ...base, ratio: '4:5' })).toBe(0.8);
  });

  it('reads a custom ratio with decimals', () => {
    expect(ratioOf({ ...base, ratio: 'custom' })).toBe(1.91);
    expect(ratioOf({ ratio: 'custom', ratioWidth: 21, ratioHeight: 9 })).toBeCloseTo(21 / 9, 12);
  });

  it('refuses a custom side of zero, a negative or not a number', () => {
    for (const [w, h] of [
      [0, 1],
      [1, 0],
      [-4, 3],
      [Number.NaN, 1],
      [1, Number.POSITIVE_INFINITY],
    ] as const) {
      expect(() => ratioOf({ ratio: 'custom', ratioWidth: w, ratioHeight: h })).toThrow(
        'Enter a ratio with both sides greater than 0.',
      );
    }
  });
});

describe('cropRect', () => {
  it('centre-crops a 4000 × 3000 photo to a square (known answer)', () => {
    expect(cropRect({ width: 4000, height: 3000 }, 1)).toEqual({
      x: 500,
      y: 0,
      width: 3000,
      height: 3000,
    });
  });

  it('crops 1920 × 1080 to 4:5 and 9:16 around the centre', () => {
    expect(cropRect({ width: 1920, height: 1080 }, 0.8)).toEqual({
      x: 528,
      y: 0,
      width: 864,
      height: 1080,
    });
    expect(cropRect({ width: 1920, height: 1080 }, 9 / 16)).toEqual({
      x: 656,
      y: 0,
      width: 608,
      height: 1080,
    });
  });

  it('crops a portrait to 16:9 by trimming top and bottom', () => {
    expect(cropRect({ width: 3000, height: 4000 }, 16 / 9)).toEqual({
      x: 0,
      y: 1156,
      width: 3000,
      height: 1688,
    });
  });

  it('leaves a picture already at the ratio whole', () => {
    expect(cropRect({ width: 4000, height: 3000 }, 4 / 3)).toEqual({
      x: 0,
      y: 0,
      width: 4000,
      height: 3000,
    });
    expect(cropRect({ width: 1, height: 1 }, 1)).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  it('moves the window towards the focus point and stops at the edges', () => {
    const size = { width: 4000, height: 3000 };
    expect(cropRect(size, 1, 0, 50).x).toBe(0);
    expect(cropRect(size, 1, 100, 50).x).toBe(1000);
    // A focus at 30 % across (x = 1200) centres the 3000 px window there, as far as it can.
    expect(cropRect(size, 1, 30, 50).x).toBe(0);
    expect(cropRect(size, 1, 60, 50).x).toBe(900);
    const tall = { width: 1000, height: 3000 };
    expect(cropRect(tall, 1, 50, 0).y).toBe(0);
    expect(cropRect(tall, 1, 50, 100).y).toBe(2000);
    expect(cropRect(tall, 1, 50, 25).y).toBe(250);
  });

  it('treats an out-of-range or missing focus as clamped or centred', () => {
    const size = { width: 4000, height: 3000 };
    expect(cropRect(size, 1, -20, 50).x).toBe(0);
    expect(cropRect(size, 1, 250, 50).x).toBe(1000);
    expect(cropRect(size, 1, Number.NaN, 50).x).toBe(500);
  });

  it('always stays inside the picture, for many sizes, ratios and focus points', () => {
    for (const width of [1, 2, 3, 7, 640, 4033, 16_384]) {
      for (const height of [1, 5, 480, 3025]) {
        for (const ratio of [0.2, 9 / 16, 1, 4 / 3, 1.91, 5]) {
          for (const focus of [0, 33, 50, 100]) {
            let rect;
            try {
              rect = cropRect({ width, height }, ratio, focus, 100 - focus);
            } catch {
              continue;
            }
            expect(rect.x).toBeGreaterThanOrEqual(0);
            expect(rect.y).toBeGreaterThanOrEqual(0);
            expect(rect.x + rect.width).toBeLessThanOrEqual(width);
            expect(rect.y + rect.height).toBeLessThanOrEqual(height);
            expect(rect.width === width || rect.height === height).toBe(true);
            expect(Math.abs(rect.width / rect.height - ratio)).toBeLessThanOrEqual(
              ratio / Math.min(rect.width, rect.height) + 1e-9,
            );
          }
        }
      }
    }
  });

  it('refuses a ratio so extreme that a side would be under a pixel', () => {
    expect(() => cropRect({ width: 2, height: 2 }, 10)).toThrow(
      'A 2 × 2 px picture is too small to crop to that ratio.',
    );
    expect(() => cropRect({ width: 100, height: 1 }, 0.001)).toThrow(/too small/);
  });

  it('refuses a ratio that is not positive', () => {
    expect(() => cropRect({ width: 10, height: 10 }, 0)).toThrow(
      'Enter a ratio with both sides greater than 0.',
    );
  });
});

describe('croppedName', () => {
  it('adds -cropped and the output extension', () => {
    expect(croppedName('beach.jpg', 'image/jpeg')).toBe('beach-cropped.jpg');
    expect(croppedName('Ζώο 🐈.gif', 'image/png')).toBe('Ζώο 🐈-cropped.png');
    expect(croppedName('', 'image/webp')).toBe('image-cropped.webp');
  });
});

describe('describeSource', () => {
  it('names the size and flags animation', () => {
    expect(describeSource({ width: 1080, height: 1350 }, false)).toBe('1080 × 1350 px');
    expect(describeSource({ width: 10, height: 10 }, true)).toContain('only the first frame');
  });
});

describe('cropRect, hostile and huge sizes', () => {
  it('crops a 100000 × 1 strip to a single centred pixel for 1:1', () => {
    expect(cropRect({ width: 100_000, height: 1 }, 1)).toEqual({
      x: 50_000,
      y: 0,
      width: 1,
      height: 1,
    });
  });

  it('crops a 1 × 1 picture to 16:9 as the single pixel it has', () => {
    expect(cropRect({ width: 1, height: 1 }, 16 / 9)).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  it('keeps the bottom of a tall picture with the focus at 100 % down', () => {
    expect(cropRect({ width: 1000, height: 3000 }, 1, 50, 100)).toEqual({
      x: 0,
      y: 2000,
      width: 1000,
      height: 1000,
    });
  });

  it('crops a 20000 × 15000 picture to 16:9 within its bounds', () => {
    expect(cropRect({ width: 20_000, height: 15_000 }, 16 / 9)).toEqual({
      x: 0,
      y: 1875,
      width: 20_000,
      height: 11_250,
    });
  });
});
