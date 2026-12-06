import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  archiveName,
  checkOptions,
  encoderQuality,
  outputFormat,
  outputName,
  runPool,
  targetSize,
  zipOutputs,
  type PipelineOptions,
} from './logic';

const base: PipelineOptions = {
  resize: 'fit',
  width: 1920,
  height: 1920,
  longest: 2048,
  percent: 50,
  upscale: false,
  format: 'jpeg',
  quality: 82,
};
const photo = { width: 4000, height: 3000 };

describe('targetSize', () => {
  it('fits within a box, keeping the aspect ratio', () => {
    expect(targetSize(photo, base)).toEqual({ width: 1920, height: 1440 });
    expect(targetSize({ width: 3000, height: 4000 }, base)).toEqual({ width: 1440, height: 1920 });
  });

  it('treats a zero side as unlimited', () => {
    expect(targetSize(photo, { ...base, width: 0, height: 600 })).toEqual({
      width: 800,
      height: 600,
    });
  });

  it('does not enlarge unless asked', () => {
    expect(targetSize({ width: 800, height: 600 }, base)).toEqual({ width: 800, height: 600 });
    expect(targetSize({ width: 800, height: 600 }, { ...base, upscale: true })).toEqual({
      width: 1920,
      height: 1440,
    });
  });

  it('caps the longest side', () => {
    const options = { ...base, resize: 'longest' as const, longest: 1000 };
    expect(targetSize(photo, options)).toEqual({ width: 1000, height: 750 });
    expect(targetSize({ width: 600, height: 1200 }, options)).toEqual({ width: 500, height: 1000 });
  });

  it('scales by a percentage, rounding and never below one pixel', () => {
    const options = { ...base, resize: 'percent' as const, percent: 33 };
    expect(targetSize({ width: 101, height: 3 }, options)).toEqual({ width: 33, height: 1 });
    expect(targetSize({ width: 1, height: 1 }, { ...options, percent: 1 })).toEqual({
      width: 1,
      height: 1,
    });
  });

  it('keeps the size when asked', () => {
    expect(targetSize(photo, { ...base, resize: 'none' })).toEqual(photo);
  });

  it('refuses what browsers cannot draw', () => {
    expect(() =>
      targetSize({ width: 10000, height: 10000 }, { ...base, resize: 'percent', percent: 200 }),
    ).toThrow('The result would be 20000 × 20000 pixels, which is larger than browsers can draw.');
    expect(() => targetSize({ width: 16384, height: 16384 }, { ...base, resize: 'none' })).toThrow(
      'larger than browsers can draw',
    );
  });

  it('explains every invalid option and an empty image', () => {
    expect(() => checkOptions({ ...base, width: 0, height: 0 })).toThrow(
      'Enter a maximum width, a maximum height or both.',
    );
    expect(() => checkOptions({ ...base, resize: 'longest', longest: 0 })).toThrow(
      'Enter the length of the longest side, in pixels.',
    );
    expect(() => checkOptions({ ...base, resize: 'percent', percent: 0 })).toThrow(
      'Enter a percentage greater than zero.',
    );
    expect(() => targetSize({ width: 0, height: 10 }, base)).toThrow('That image has no pixels.');
  });
});

describe('formats and names', () => {
  it('maps every format choice', () => {
    expect(outputFormat('image/png', 'jpeg')).toEqual({ mime: 'image/jpeg', extension: 'jpg' });
    expect(outputFormat('image/jpeg', 'png').extension).toBe('png');
    expect(outputFormat('image/jpeg', 'webp').mime).toBe('image/webp');
    expect(outputFormat('image/webp', 'same').mime).toBe('image/webp');
    expect(outputFormat('IMAGE/JPEG', 'same').mime).toBe('image/jpeg');
    expect(outputFormat('image/heic', 'same').mime).toBe('image/jpeg');
    expect(outputFormat('image/gif', 'same').mime).toBe('image/png');
    expect(outputFormat('', 'same').mime).toBe('image/png');
  });

  it('keeps a WebP as a format Safari writes: JPEG, or PNG with transparency', () => {
    const safari = ['image/jpeg', 'image/png'];
    expect(outputFormat('image/webp', 'same', safari, () => false)).toEqual({
      mime: 'image/jpeg',
      extension: 'jpg',
    });
    expect(outputFormat('image/webp', 'same', safari, () => true).mime).toBe('image/png');
    const never = () => {
      throw new Error('not needed');
    };
    expect(outputFormat('image/jpeg', 'same', safari, never).mime).toBe('image/jpeg');
    expect(outputFormat('image/heic', 'same', safari, never).mime).toBe('image/jpeg');
  });

  it('gives quality only to lossy formats, clamped', () => {
    expect(encoderQuality('image/png', 80)).toBeUndefined();
    expect(encoderQuality('image/jpeg', 82)).toBe(0.82);
    expect(encoderQuality('image/webp', 0)).toBe(0.01);
    expect(encoderQuality('image/jpeg', 250)).toBe(1);
  });

  it('names outputs after their inputs', () => {
    expect(outputName('Holiday.HEIC', 'jpg')).toBe('Holiday.jpg');
    expect(outputName('été 🌞.png', 'webp')).toBe('été 🌞.webp');
    expect(outputName('.png', 'jpg')).toBe('.png.jpg');
    expect(outputName('folder/sub/pic.gif', 'png')).toBe('pic.png');
    expect(outputName('', 'png')).toBe('image.png');
  });

  it('makes a safe archive name', () => {
    expect(archiveName('  my photos ')).toBe('my photos.zip');
    expect(archiveName('a/b:c.zip')).toBe('a-b-c.zip');
    expect(archiveName('...')).toBe('processed-images.zip');
    expect(archiveName('')).toBe('processed-images.zip');
  });
});

describe('zipOutputs', () => {
  it('stores every result, numbering clashes and keeping unusual names', async () => {
    const zip = await zipOutputs([
      { name: 'a.jpg', data: Uint8Array.of(1, 2, 3) },
      { name: 'a.jpg', data: Uint8Array.of(4) },
      { name: '__proto__', data: Uint8Array.of(5) },
      { name: '日本.png', data: new Uint8Array(0) },
    ]);
    const files = unzipSync(zip);
    expect(Object.keys(files).sort()).toEqual([
      '__proto__ (renamed)',
      'a (2).jpg',
      'a.jpg',
      '日本.png',
    ]);
    expect([...(files['a.jpg'] ?? [])]).toEqual([1, 2, 3]);
    expect([...(files['a (2).jpg'] ?? [])]).toEqual([4]);
  });

  it('refuses an empty batch and honours abort', async () => {
    await expect(zipOutputs([])).rejects.toThrow('Add at least one image.');
    const controller = new AbortController();
    controller.abort();
    await expect(
      zipOutputs([{ name: 'a', data: Uint8Array.of(1) }], controller.signal),
    ).rejects.toThrow();
  });
});

describe('runPool', () => {
  it('returns results in input order with limited concurrency', async () => {
    let running = 0;
    let peak = 0;
    const results = await runPool(10, 3, async (index) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, (10 - index) % 4));
      running--;
      return index * 2;
    });
    expect(results).toEqual([0, 2, 4, 6, 8, 10, 12, 14, 16, 18]);
    expect(peak).toBe(3);
  });

  it('stops starting work after a failure and rethrows it', async () => {
    const started: number[] = [];
    await expect(
      runPool(20, 2, async (index) => {
        started.push(index);
        if (index === 1) throw new Error('bad image');
        return index;
      }),
    ).rejects.toThrow('bad image');
    expect(started.length).toBeLessThan(5);
  });

  it('handles zero items and more lanes than items', async () => {
    expect(await runPool(0, 4, async () => 1)).toEqual([]);
    expect(await runPool(2, 8, async (i) => i)).toEqual([0, 1]);
  });
});

describe('review probes', () => {
  it('keeps extreme aspect ratios at least one pixel wide', () => {
    expect(targetSize({ width: 16000, height: 1 }, base)).toEqual({ width: 1920, height: 1 });
    expect(targetSize({ width: 1, height: 16000 }, { ...base, resize: 'longest' })).toEqual({
      width: 1,
      height: 2048,
    });
  });

  it('makes archive names from hostile input', () => {
    expect(archiveName('../../etc/passwd')).not.toMatch(/[/\\]/);
    expect(archiveName('...')).toBe('processed-images.zip');
    expect(archiveName('写真 2026')).toBe('写真 2026.zip');
    expect(archiveName('a'.repeat(500)).length).toBeLessThanOrEqual(124);
  });

  it('names outputs from Unicode and path-like inputs', () => {
    expect(outputName('写真.HEIC', 'jpg')).toBe('写真.jpg');
    expect(outputName('dir/sub\\x.png', 'webp')).toBe('x.webp');
    expect(outputName('', 'png')).toBe('image.png');
  });
});
