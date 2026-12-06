import { describe, expect, it } from 'vitest';
import type { EncodeType } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import {
  capLongestSide,
  keepFormatType,
  nearestFormatType,
  outputName,
  resolveOutputType,
  searchQualityForBytes,
} from './index';

const ALL: EncodeType[] = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
const SAFARI: EncodeType[] = ['image/jpeg', 'image/png'];

describe('keepFormatType', () => {
  it('keeps the formats the canvas writes', () => {
    expect(keepFormatType('jpeg', ALL)).toBe('image/jpeg');
    expect(keepFormatType('png', ALL)).toBe('image/png');
    expect(keepFormatType('webp', ALL)).toBe('image/webp');
    expect(keepFormatType('avif', ALL)).toBe('image/avif');
  });

  it('falls back to PNG where WebP or AVIF cannot be written', () => {
    expect(keepFormatType('webp', SAFARI)).toBe('image/png');
    expect(keepFormatType('avif', SAFARI)).toBe('image/png');
  });

  it('keeps JPEG and PNG even with an empty list (every browser writes them)', () => {
    expect(keepFormatType('jpeg', [])).toBe('image/jpeg');
    expect(keepFormatType('png', [])).toBe('image/png');
  });

  it('turns formats the canvas cannot write into PNG', () => {
    for (const format of ['gif', 'bmp', 'heic', 'tiff', 'ico', 'svg', 'jxl'] as const) {
      expect(keepFormatType(format, ALL)).toBe('image/png');
    }
    expect(keepFormatType(null, ALL)).toBe('image/png');
  });
});

describe('nearestFormatType', () => {
  it('keeps every format the browser writes', () => {
    expect(nearestFormatType('jpeg', ALL)).toBe('image/jpeg');
    expect(nearestFormatType('png', ALL)).toBe('image/png');
    expect(nearestFormatType('webp', ALL)).toBe('image/webp');
    expect(nearestFormatType('avif', ALL)).toBe('image/avif');
    expect(nearestFormatType('jpeg', [])).toBe('image/jpeg');
  });

  it('turns photo formats no browser writes into JPEG, not a much larger PNG', () => {
    for (const format of ['heic', 'tiff', 'jxl'] as const) {
      expect(nearestFormatType(format, ALL)).toBe('image/jpeg');
      expect(nearestFormatType(format, SAFARI)).toBe('image/jpeg');
    }
  });

  it('keeps the transparency WebP and AVIF can carry', () => {
    const chrome: EncodeType[] = ['image/jpeg', 'image/png', 'image/webp'];
    expect(nearestFormatType('avif', chrome)).toBe('image/webp');
    expect(nearestFormatType('avif', SAFARI)).toBe('image/png');
    expect(nearestFormatType('webp', SAFARI)).toBe('image/png');
  });

  it('keeps every pixel of the rest as PNG', () => {
    for (const format of ['gif', 'bmp', 'ico', 'svg'] as const) {
      expect(nearestFormatType(format, ALL)).toBe('image/png');
    }
    expect(nearestFormatType(null, ALL)).toBe('image/png');
  });
});

describe('resolveOutputType', () => {
  it('keeps the source for "same"', () => {
    expect(resolveOutputType('same', 'webp', ALL)).toBe('image/webp');
    expect(resolveOutputType('same', 'gif', ALL)).toBe('image/png');
  });

  it('maps a named format whatever the source', () => {
    expect(resolveOutputType('jpeg', 'png', ALL)).toBe('image/jpeg');
    expect(resolveOutputType('webp', 'jpeg', ALL)).toBe('image/webp');
    expect(resolveOutputType('avif', null, ALL)).toBe('image/avif');
  });

  it('refuses a format this browser cannot write, naming it', () => {
    expect(() => resolveOutputType('webp', 'jpeg', SAFARI)).toThrow(
      'This browser cannot save WebP images.',
    );
    expect(() => resolveOutputType('avif', 'jpeg', SAFARI)).toThrow(ToolError);
  });
});

describe('outputName', () => {
  it('replaces the extension with the output type', () => {
    expect(outputName('Beach.HEIC', 'image/png')).toBe('Beach.png');
    expect(outputName('scan.final.png', 'image/jpeg')).toBe('scan.final.jpg');
    expect(outputName('noext', 'image/webp')).toBe('noext.webp');
  });

  it('adds a suffix before the extension', () => {
    expect(outputName('photo.jpg', 'image/jpeg', '-min')).toBe('photo-min.jpg');
    expect(outputName('photo', 'image/webp', '-min')).toBe('photo-min.webp');
    expect(outputName('', 'image/png', '-rotated')).toBe('image-rotated.png');
  });

  it('keeps Unicode names and names a blank one', () => {
    expect(outputName('夏の海 🌊.jpeg', 'image/avif')).toBe('夏の海 🌊.avif');
    expect(outputName('   ', 'image/png')).toBe('image.png');
    expect(outputName('', 'image/jpeg')).toBe('image.jpg');
  });
});

describe('capLongestSide', () => {
  it('scales the longest side down to the cap, keeping proportions', () => {
    expect(capLongestSide({ width: 4000, height: 3000 }, 1920)).toEqual({
      width: 1920,
      height: 1440,
    });
    expect(capLongestSide({ width: 3000, height: 4000 }, 1000)).toEqual({
      width: 750,
      height: 1000,
    });
  });

  it('never enlarges, and 0 means no cap', () => {
    expect(capLongestSide({ width: 800, height: 600 }, 1920)).toEqual({ width: 800, height: 600 });
    expect(capLongestSide({ width: 800, height: 600 }, 800)).toEqual({ width: 800, height: 600 });
    expect(capLongestSide({ width: 8000, height: 6000 }, 0)).toEqual({ width: 8000, height: 6000 });
  });

  it('keeps at least one pixel on a very thin picture', () => {
    expect(capLongestSide({ width: 10000, height: 3 }, 100)).toEqual({ width: 100, height: 1 });
  });
});

/** A fake encoder whose output grows with quality like a real lossy one. */
function encoderOf(sizeAt: (quality: number) => number) {
  const calls: number[] = [];
  const encode = async (quality: number) => {
    calls.push(quality);
    return new Blob([new Uint8Array(sizeAt(quality))]);
  };
  return { encode, calls };
}

describe('searchQualityForBytes', () => {
  it('finds the highest quality that fits (known answer)', async () => {
    // 1000 + 100·q bytes: q = 40 gives 5000, q = 41 gives 5100.
    const { encode, calls } = encoderOf((q) => 1000 + 100 * q);
    const result = await searchQualityForBytes(encode, 5000);
    expect(result.quality).toBe(40);
    expect(result.blob.size).toBe(5000);
    expect(result.attempts).toBe(calls.length);
    expect(calls.length).toBeLessThanOrEqual(9);
  });

  it('returns quality 100 at once when the best already fits', async () => {
    const { encode, calls } = encoderOf((q) => q);
    const result = await searchQualityForBytes(encode, 100);
    expect(result.quality).toBe(100);
    expect(calls).toEqual([100]);
  });

  it('settles on quality 1 when only the lowest fits (boundary)', async () => {
    const { encode } = encoderOf((q) => 500 + q);
    const result = await searchQualityForBytes(encode, 501);
    expect(result.quality).toBe(1);
    expect(result.blob.size).toBe(501);
  });

  it('finds 99 when only 100 is too large (boundary)', async () => {
    const { encode } = encoderOf((q) => (q === 100 ? 2000 : 1000));
    expect((await searchQualityForBytes(encode, 1000)).quality).toBe(99);
  });

  it('agrees with a linear scan for every target on a step-shaped encoder', async () => {
    const sizeAt = (q: number) => 300 + Math.floor(q / 7) * 211 + q;
    for (let target = sizeAt(1); target <= sizeAt(100); target += 97) {
      let expected = 1;
      for (let q = 1; q <= 100; q += 1) if (sizeAt(q) <= target) expected = q;
      const { encode } = encoderOf(sizeAt);
      const result = await searchQualityForBytes(encode, target);
      expect(result.quality).toBe(expected);
      expect(result.blob.size).toBeLessThanOrEqual(target);
    }
  });

  it('handles very large outputs', async () => {
    const { encode } = encoderOf((q) => q * 200_000);
    const result = await searchQualityForBytes(encode, 10 * 1024 * 1024);
    expect(result.quality).toBe(52);
  });

  it('says how small it got when the target cannot be reached', async () => {
    const { encode } = encoderOf((q) => 2048 + q);
    await expect(searchQualityForBytes(encode, 1024)).rejects.toThrow(
      /Even at the lowest quality this image is .*, over the 1 KB target\./,
    );
  });

  it('refuses a target that is not a positive number', async () => {
    const { encode } = encoderOf(() => 1);
    for (const target of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(searchQualityForBytes(encode, target)).rejects.toThrow(
        'Enter a target size of at least 1 KB.',
      );
    }
  });

  it('stops between encodes when the signal aborts', async () => {
    const controller = new AbortController();
    let count = 0;
    const encode = async (quality: number) => {
      count += 1;
      if (count === 3) controller.abort();
      return new Blob([new Uint8Array(1000 + quality * 10)]);
    };
    await expect(searchQualityForBytes(encode, 1300, controller.signal)).rejects.toThrow();
    expect(count).toBe(3);
  });
});
