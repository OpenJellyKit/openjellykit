import { describe, expect, it } from 'vitest';
import {
  encoderQuality,
  findImageOps,
  fingerprint,
  fitsCanvas,
  flattenOnWhite,
  IMAGE_KIND,
  imageFileName,
  isDecodedImage,
  isTiny,
  reportFileName,
  reportText,
  toRgba,
} from './logic';

const OPS = { paintImageXObject: 85, paintImageXObjectRepeat: 88, paintInlineImageXObject: 86 };

describe('findImageOps', () => {
  it('lists painted images in order, once each, and skips masks and other operators', () => {
    const inline = { width: 2, height: 2, kind: 2, data: new Uint8Array(12) };
    const refs = findImageOps(
      [1, 85, 83, 85, 88, 86, 87, 85],
      [
        [],
        ['img_p0_1', 10, 10],
        ['mask'],
        ['img_p0_1', 10, 10],
        ['g_d0_img_1'],
        [inline],
        [{}],
        ['img_p0_2'],
      ],
      OPS,
    );
    expect(refs).toEqual([
      { kind: 'object', id: 'img_p0_1' },
      { kind: 'object', id: 'g_d0_img_1' },
      { kind: 'inline', image: inline },
      { kind: 'object', id: 'img_p0_2' },
    ]);
  });

  it('ignores malformed arguments', () => {
    expect(
      findImageOps([85, 85, 86, 86], [null, [42], [null], [{ width: 0, height: 4 }]], OPS),
    ).toEqual([]);
    expect(findImageOps([], [], OPS)).toEqual([]);
  });
});

describe('isDecodedImage', () => {
  it('accepts positive integer sizes only', () => {
    expect(isDecodedImage({ width: 1, height: 1 })).toBe(true);
    expect(isDecodedImage({ width: 1.5, height: 1 })).toBe(false);
    expect(isDecodedImage({ width: -1, height: 1 })).toBe(false);
    expect(isDecodedImage({ width: '1', height: 1 })).toBe(false);
    expect(isDecodedImage(null)).toBe(false);
    expect(isDecodedImage('img')).toBe(false);
  });
});

describe('toRgba', () => {
  it('expands RGB to opaque RGBA', () => {
    const rgba = toRgba({
      width: 2,
      height: 1,
      kind: IMAGE_KIND.rgb24,
      data: [255, 0, 0, 0, 128, 255],
    });
    expect([...rgba]).toEqual([255, 0, 0, 255, 0, 128, 255, 255]);
  });

  it('copies RGBA as it is', () => {
    const data = [1, 2, 3, 4, 5, 6, 7, 8];
    expect([...toRgba({ width: 2, height: 1, kind: IMAGE_KIND.rgba32, data })]).toEqual(data);
  });

  it('unpacks 1-bit rows padded to whole bytes, set bits white', () => {
    // 10 pixels wide: two bytes per row. Row 1: 1010000001, row 2: 0000000000.
    const data = [0b10100000, 0b01000000, 0, 0];
    const rgba = toRgba({ width: 10, height: 2, kind: IMAGE_KIND.gray1bpp, data });
    const gray = Array.from({ length: 20 }, (_, i) => rgba[i * 4]);
    expect(gray).toEqual([255, 0, 255, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(rgba.every((value, i) => i % 4 !== 3 || value === 255)).toBe(true);
  });

  it('refuses short or missing data and unknown kinds with one plain message', () => {
    const message = 'An image in this PDF could not be decoded.';
    expect(() => toRgba({ width: 2, height: 2, kind: IMAGE_KIND.rgb24, data: [1, 2, 3] })).toThrow(
      message,
    );
    expect(() =>
      toRgba({ width: 2, height: 2, kind: IMAGE_KIND.rgba32, data: new Uint8Array(15) }),
    ).toThrow(message);
    expect(() =>
      toRgba({ width: 9, height: 2, kind: IMAGE_KIND.gray1bpp, data: [0, 0, 0] }),
    ).toThrow(message);
    expect(() => toRgba({ width: 1, height: 1, kind: 9, data: [0, 0, 0, 0] })).toThrow(message);
    expect(() => toRgba({ width: 1, height: 1, kind: IMAGE_KIND.rgb24, data: null })).toThrow(
      message,
    );
  });

  it('handles a large image quickly', () => {
    const width = 2000;
    const height = 2000;
    const started = Date.now();
    const rgba = toRgba({
      width,
      height,
      kind: IMAGE_KIND.rgb24,
      data: new Uint8Array(width * height * 3),
    });
    expect(rgba.length).toBe(width * height * 4);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('flattenOnWhite', () => {
  it('composites transparency onto white and leaves opaque pixels alone', () => {
    const rgba = new Uint8ClampedArray([
      0, 0, 0, 0, 0, 0, 0, 255, 200, 100, 0, 128, 10, 20, 30, 255,
    ]);
    expect([...flattenOnWhite(rgba)]).toEqual([
      255, 255, 255, 255, 0, 0, 0, 255, 227, 177, 127, 255, 10, 20, 30, 255,
    ]);
  });
});

describe('fingerprint', () => {
  it('matches identical pixels and tells different ones and sizes apart', () => {
    const a = new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 255]);
    const b = new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 7, 255]);
    expect(fingerprint(2, 1, a)).toBe(fingerprint(2, 1, new Uint8ClampedArray(a)));
    expect(fingerprint(2, 1, a)).not.toBe(fingerprint(2, 1, b));
    expect(fingerprint(2, 1, a)).not.toBe(fingerprint(1, 2, a));
    expect(fingerprint(2, 1, a)).toMatch(/^2x1:[0-9a-f]{1,8}$/);
    // FNV-1a of eight zero bytes, worked out separately with BigInt arithmetic.
    expect(fingerprint(0, 0, [])).toBe('0x0:9be17165');
  });
});

describe('sizes', () => {
  it('treats images under 16 px on either side as tiny', () => {
    expect(isTiny(15, 100)).toBe(true);
    expect(isTiny(100, 15)).toBe(true);
    expect(isTiny(16, 16)).toBe(false);
  });

  it('knows what a canvas can hold', () => {
    expect(fitsCanvas(16_384, 6_000)).toBe(true);
    expect(fitsCanvas(16_385, 1)).toBe(false);
    expect(fitsCanvas(10_000, 10_000)).toBe(true);
    expect(fitsCanvas(10_001, 10_000)).toBe(false);
    expect(fitsCanvas(4096, 4096, 4096 * 4096)).toBe(true);
    expect(fitsCanvas(4097, 4096, 4096 * 4096)).toBe(false);
  });
});

describe('file names', () => {
  it('names images by page, order and size, padded to sort', () => {
    expect(imageFileName('report.pdf', 3, 120, 2, 640, 480, 'png')).toBe(
      'report-p003-02-640x480.png',
    );
    expect(imageFileName('Scan.PDF', 1, 1, 1, 10, 20, 'jpeg')).toBe('Scan-p01-01-10x20.jpg');
    expect(imageFileName('.pdf', 1, 1, 100, 1, 1, 'png')).toBe('document-p01-100-1x1.png');
    expect(imageFileName('Отчёт 2024.pdf', 7, 9, 1, 5, 5, 'png')).toBe('Отчёт 2024-p07-01-5x5.png');
  });

  it('writes the report of images not saved', () => {
    expect(reportFileName('a.pdf')).toBe('a-not-saved.txt');
    expect(
      reportText('a.pdf', ['Page 2: 20000 × 20000 px is larger than a browser can draw.']),
    ).toBe(
      'Images not saved from a.pdf\n\nPage 2: 20000 × 20000 px is larger than a browser can draw.\n',
    );
  });

  it('maps quality for JPG only, clamped', () => {
    expect(encoderQuality('png', 50)).toBeUndefined();
    expect(encoderQuality('jpeg', 92)).toBe(0.92);
    expect(encoderQuality('jpeg', 0)).toBe(0.01);
    expect(encoderQuality('jpeg', 250)).toBe(1);
  });
});
