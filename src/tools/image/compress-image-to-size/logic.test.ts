import { describe, expect, it } from 'vitest';
import type { Size } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import {
  BYTES_PER_KB,
  describeSource,
  fitToBytes,
  MIN_SIDE,
  outputType,
  scaleSize,
  shrinkFactor,
  sizedName,
  targetBytes,
  type SizedEncoder,
} from './logic';

/**
 * A stand-in for a lossy encoder: a fixed header plus bytes per pixel that grow with quality.
 * Size rises with both quality and pixel count, as it does for JPEG and WebP.
 */
function modelEncoder(header = 600, perPixelAt1 = 0.05, perPixelAt100 = 1.5) {
  const calls: { size: Size; quality: number }[] = [];
  const bytesFor = (size: Size, quality: number) =>
    Math.round(
      header +
        size.width *
          size.height *
          (perPixelAt1 + ((quality - 1) / 99) * (perPixelAt100 - perPixelAt1)),
    );
  const encode: SizedEncoder = async (size, quality) => {
    calls.push({ size, quality });
    return new Blob([new Uint8Array(bytesFor(size, quality))]);
  };
  return { encode, calls, bytesFor };
}

const photo: Size = { width: 4000, height: 3000 };

describe('targetBytes', () => {
  it('counts a KB as 1,000 bytes', () => {
    expect(BYTES_PER_KB).toBe(1000);
    expect(targetBytes(50)).toBe(50_000);
    expect(targetBytes(1)).toBe(1000);
    expect(targetBytes(2.5)).toBe(2500);
  });

  it('refuses a target under 1 KB or not a number', () => {
    for (const bad of [0, 0.5, -10, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => targetBytes(bad)).toThrow('Enter a target size of at least 1 KB.');
    }
  });
});

describe('fitToBytes', () => {
  it('keeps quality 100 at full size when that already fits, in one encode', async () => {
    const model = modelEncoder();
    const result = await fitToBytes(
      { width: 100, height: 100 },
      { maxBytes: 1_000_000, minQuality: 40, allowResize: true },
      model.encode,
    );
    expect(result).toMatchObject({ quality: 100, resized: false, attempts: 1 });
    expect(result.size).toEqual({ width: 100, height: 100 });
  });

  it('finds the highest quality that fits at full size, never above the target', async () => {
    const model = modelEncoder();
    const maxBytes = 50_000;
    const source = { width: 400, height: 300 };
    const result = await fitToBytes(
      source,
      { maxBytes, minQuality: 10, allowResize: true },
      model.encode,
    );
    expect(result.resized).toBe(false);
    expect(result.blob.size).toBeLessThanOrEqual(maxBytes);
    // Independently: the next quality up would not fit.
    expect(model.bytesFor(source, result.quality)).toBeLessThanOrEqual(maxBytes);
    expect(model.bytesFor(source, result.quality + 1)).toBeGreaterThan(maxBytes);
    expect(result.attempts).toBeLessThanOrEqual(9);
  });

  it('shrinks the picture when even the lowest quality is too big, keeping its proportions', async () => {
    const model = modelEncoder();
    const maxBytes = 50_000;
    const result = await fitToBytes(
      photo,
      { maxBytes, minQuality: 40, allowResize: true },
      model.encode,
    );
    expect(result.resized).toBe(true);
    expect(result.blob.size).toBeLessThanOrEqual(maxBytes);
    expect(result.quality).toBeGreaterThanOrEqual(40);
    expect(result.size.width).toBeLessThan(photo.width);
    expect(Math.abs(result.size.width / result.size.height - 4 / 3)).toBeLessThan(0.01);
    // Every try respected the floor.
    expect(model.calls.every((call) => call.quality >= 40)).toBe(true);
  });

  it('reaches a 20 KB target from a 12 MP photo within a few rounds', async () => {
    const model = modelEncoder();
    const result = await fitToBytes(
      photo,
      { maxBytes: 20_000, minQuality: 60, allowResize: true },
      model.encode,
    );
    expect(result.blob.size).toBeLessThanOrEqual(20_000);
    expect(result.attempts).toBeLessThan(40);
  });

  it('reports the smallest size reached when resizing is off', async () => {
    const model = modelEncoder();
    const run = fitToBytes(
      photo,
      { maxBytes: 50_000, minQuality: 40, allowResize: false },
      model.encode,
    );
    await expect(run).rejects.toBeInstanceOf(ToolError);
    await expect(
      fitToBytes(photo, { maxBytes: 50_000, minQuality: 40, allowResize: false }, model.encode),
    ).rejects.toThrow(
      /^At the lowest quality allowed this image is still .* over the .* target\.$/,
    );
  });

  it('states the target in the KB the person typed (1,000 bytes), not 1,024', async () => {
    // At quality 40 the model gives 600 + 12 MP * (0.05 + 39 / 99 * 1.45) = 7,455,145 bytes.
    const model = modelEncoder();
    await expect(
      fitToBytes(photo, { maxBytes: 50_000, minQuality: 40, allowResize: false }, model.encode),
    ).rejects.toThrow(
      'At the lowest quality allowed this image is still 7,455.1 KB, over the 50 KB target.',
    );
    await expect(
      fitToBytes(
        { width: 1, height: 1 },
        { maxBytes: 1000, minQuality: 1, allowResize: false },
        modelEncoder(1500).encode,
      ),
    ).rejects.toThrow('this image is still 1.5 KB, over the 1 KB target.');
  });

  it('gives up with a plain message when no size can fit (a header bigger than the target)', async () => {
    const model = modelEncoder(5000);
    await expect(
      fitToBytes(photo, { maxBytes: 4000, minQuality: 1, allowResize: true }, model.encode),
    ).rejects.toThrow(/cannot be brought under .*even at a few pixels across/);
    // It stopped before going under the smallest useful side.
    const last = model.calls.at(-1);
    expect(Math.max(last?.size.width ?? 0, last?.size.height ?? 0)).toBeGreaterThanOrEqual(
      MIN_SIDE,
    );
  });

  it('with a floor of 100 tries only quality 100', async () => {
    const model = modelEncoder();
    const result = await fitToBytes(
      photo,
      { maxBytes: 200_000, minQuality: 100, allowResize: true },
      model.encode,
    );
    expect(result.quality).toBe(100);
    expect(model.calls.every((call) => call.quality === 100)).toBe(true);
    expect(result.blob.size).toBeLessThanOrEqual(200_000);
  });

  it('clamps an out-of-range floor', async () => {
    const model = modelEncoder();
    const result = await fitToBytes(
      { width: 200, height: 200 },
      { maxBytes: 10_000, minQuality: -5, allowResize: false },
      model.encode,
    );
    expect(result.quality).toBeGreaterThanOrEqual(1);
    expect(model.calls.every((call) => call.quality >= 1 && call.quality <= 100)).toBe(true);
  });

  it('handles a one-pixel image and a very wide strip', async () => {
    const model = modelEncoder();
    const dot = await fitToBytes(
      { width: 1, height: 1 },
      { maxBytes: 1000, minQuality: 40, allowResize: true },
      model.encode,
    );
    expect(dot.quality).toBe(100);
    const strip = await fitToBytes(
      { width: 16_000, height: 20 },
      { maxBytes: 30_000, minQuality: 50, allowResize: true },
      model.encode,
    );
    expect(strip.blob.size).toBeLessThanOrEqual(30_000);
    expect(strip.size.height).toBeGreaterThanOrEqual(1);
  });

  it('refuses a bad byte target', async () => {
    const model = modelEncoder();
    await expect(
      fitToBytes(photo, { maxBytes: 0, minQuality: 40, allowResize: true }, model.encode),
    ).rejects.toThrow('Enter a target size of at least 1 KB.');
    expect(model.calls).toHaveLength(0);
  });

  it('stops when the signal is aborted', async () => {
    const controller = new AbortController();
    const model = modelEncoder();
    const encode: SizedEncoder = async (size, quality) => {
      controller.abort();
      return model.encode(size, quality);
    };
    await expect(
      fitToBytes(
        photo,
        { maxBytes: 1000, minQuality: 40, allowResize: true },
        encode,
        controller.signal,
      ),
    ).rejects.toThrow();
    expect(model.calls).toHaveLength(1);
  });

  it('still returns a fitting file when the encoder is not monotonic', async () => {
    // Quality 70 is oddly large; the answer must still fit.
    const encode: SizedEncoder = async (_size, quality) =>
      new Blob([new Uint8Array(quality === 70 ? 90_000 : quality * 500)]);
    const result = await fitToBytes(
      { width: 500, height: 500 },
      { maxBytes: 40_000, minQuality: 10, allowResize: false },
      encode,
    );
    expect(result.blob.size).toBeLessThanOrEqual(40_000);
  });
});

describe('shrinkFactor and scaleSize', () => {
  it('scales the side by the square root of the byte ratio, with a margin', () => {
    expect(shrinkFactor(400_000, 100_000)).toBeCloseTo(0.475, 5);
  });

  it('always shrinks by at least 5 % and never below 5 % of the side', () => {
    expect(shrinkFactor(100_001, 100_000)).toBeLessThanOrEqual(0.95);
    expect(shrinkFactor(100_000, 100_000)).toBe(0.95);
    expect(shrinkFactor(1e12, 1)).toBe(0.05);
  });

  it('never gives a zero side', () => {
    expect(scaleSize({ width: 3, height: 1 }, 0.05)).toEqual({ width: 1, height: 1 });
    expect(scaleSize({ width: 4000, height: 3000 }, 0.5)).toEqual({ width: 2000, height: 1500 });
  });
});

describe('names and types', () => {
  it('names the file after the target', () => {
    expect(sizedName('holiday.jpg', 'image/jpeg', 50)).toBe('holiday-50kb.jpg');
    expect(sizedName('Été à Paris.HEIC', 'image/webp', 100.7)).toBe('Été à Paris-100kb.webp');
    expect(sizedName('   ', 'image/jpeg', 20)).toBe('image-20kb.jpg');
  });

  it('maps the format choice to a type', () => {
    expect(outputType('jpeg')).toBe('image/jpeg');
    expect(outputType('webp')).toBe('image/webp');
  });

  it('describes a source', () => {
    expect(describeSource({ width: 640, height: 480 }, false)).toBe('640 × 480 px');
    expect(describeSource({ width: 64, height: 48 }, true)).toBe(
      'Animated, 64 × 48 px: only the first frame is kept',
    );
  });
});
