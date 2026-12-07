import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToolError } from '@/lib/errors';
import { resetCanvasTrust, resetOrientedBitmapSupport, type CanvasLike } from '@/lib/files';
import { assertDecodedCovers, decodeWith, reducedSize, type DecodeEnv } from './decode';
import { encodeAs } from './encode';
import {
  applyMatrix,
  checkOutputSize,
  decodeImage,
  encodeCanvas,
  encoderQuality,
  fitScale,
  hasTransparency,
  normalizeAngle,
  oneAtATime,
  planRender,
  preferredEncodeType,
  prepareSvgBlob,
  rotatedSize,
  sniffImageType,
} from './index';

const b64 = (text: string) => Uint8Array.from(Buffer.from(text, 'base64'));
const bytes = (...parts: (number[] | string)[]) =>
  Uint8Array.from(
    parts.flatMap((part) =>
      typeof part === 'string' ? [...part].map((c) => c.charCodeAt(0)) : part,
    ),
  );
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

// Published 1 × 1 files (the classic transparent GIF and the WebP feature-test images).
const GIF_1X1 = b64('R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==');
const PNG_1X1 = b64(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
);
const WEBP_LOSSLESS = b64('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==');
const WEBP_LOSSY = b64('UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=');
const WEBP_ANIMATED = b64(
  'UklGRlIAAABXRUJQVlA4WAoAAAASAAAAAAAAAAAAQU5JTQYAAAD/////AABBTk1GJgAAAAAAAAAAAAAAAAAAAGQAAABWUDhMDQAAAC8AAAAQBxAREYiI/gcA',
);

function gifWithFrames(count: number): Uint8Array<ArrayBuffer> {
  const frame = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 0x01, 0];
  return bytes(
    'GIF89a',
    [3, 0, 2, 0, 0x80, 0, 0],
    [0, 0, 0, 255, 255, 255],
    ...Array(count).fill(frame),
    [0x3b],
  );
}

function pngChunk(type: string, data: number[]) {
  return [...be32(data.length), ...bytes(type), ...data, 0, 0, 0, 0];
}

describe('sniffImageType', () => {
  it('recognises published sample files and reads their size', () => {
    expect(sniffImageType(GIF_1X1)).toEqual({
      format: 'gif',
      mime: 'image/gif',
      animated: false,
      width: 1,
      height: 1,
    });
    expect(sniffImageType(PNG_1X1)).toMatchObject({
      format: 'png',
      width: 1,
      height: 1,
      animated: false,
    });
    expect(sniffImageType(WEBP_LOSSLESS)).toMatchObject({ format: 'webp', width: 1, height: 1 });
    expect(sniffImageType(WEBP_LOSSY)).toMatchObject({ format: 'webp', width: 1, height: 1 });
    expect(sniffImageType(WEBP_ANIMATED)).toMatchObject({
      format: 'webp',
      animated: true,
      width: 1,
      height: 1,
    });
  });

  it('counts GIF frames', () => {
    expect(sniffImageType(gifWithFrames(1))).toMatchObject({
      animated: false,
      width: 3,
      height: 2,
    });
    expect(sniffImageType(gifWithFrames(2))?.animated).toBe(true);
    expect(sniffImageType(gifWithFrames(40))?.animated).toBe(true);
    // Truncated after the first frame: not provably animated, and no exception.
    expect(sniffImageType(gifWithFrames(2).slice(0, 30))?.animated).toBe(false);
  });

  it('finds APNG by its acTL chunk before IDAT', () => {
    const ihdr = pngChunk('IHDR', [...be32(640), ...be32(480), 8, 6, 0, 0, 0]);
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const still = bytes(
      sig,
      ihdr,
      pngChunk('IDAT', [1, 2]),
      pngChunk('acTL', [0, 0, 0, 2, 0, 0, 0, 0]),
    );
    const apng = bytes(
      sig,
      ihdr,
      pngChunk('acTL', [0, 0, 0, 2, 0, 0, 0, 0]),
      pngChunk('IDAT', [1]),
    );
    expect(sniffImageType(still)).toMatchObject({ animated: false, width: 640, height: 480 });
    expect(sniffImageType(apng)).toMatchObject({ animated: true, width: 640, height: 480 });
  });

  it('reads a JPEG size from its frame header past other segments', () => {
    const app0 = [0xff, 0xe0, 0, 16, ...bytes('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0];
    const sof2 = [0xff, 0xc2, 0, 11, 8, 0x0b, 0xb8, 0x0f, 0xa0, 1, 1, 0x11, 0];
    expect(sniffImageType(bytes([0xff, 0xd8], app0, sof2))).toMatchObject({
      format: 'jpeg',
      width: 4000,
      height: 3000,
    });
    expect(sniffImageType(bytes([0xff, 0xd8, 0xff, 0xe0, 0, 16]))).toEqual({
      format: 'jpeg',
      mime: 'image/jpeg',
      animated: false,
    });
  });

  it('tells AVIF, AVIF sequences and HEIC apart by brand', () => {
    const ftyp = (major: string, ...compat: string[]) =>
      bytes(be32(16 + compat.length * 4), 'ftyp', major, [0, 0, 0, 0], ...compat);
    expect(sniffImageType(ftyp('avif', 'mif1', 'miaf'))).toMatchObject({
      format: 'avif',
      animated: false,
    });
    expect(sniffImageType(ftyp('avis', 'avif', 'msf1'))).toMatchObject({
      format: 'avif',
      animated: true,
    });
    expect(sniffImageType(ftyp('mif1', 'avif'))?.format).toBe('avif');
    expect(sniffImageType(ftyp('heic', 'mif1', 'heic'))).toMatchObject({
      format: 'heic',
      mime: 'image/heic',
      animated: false,
    });
    for (const brand of ['heix', 'mif1', 'heim', 'heis']) {
      expect(sniffImageType(ftyp(brand, 'mif1')), brand).toMatchObject({
        format: 'heic',
        mime: 'image/heic',
        animated: false,
      });
    }
    for (const brand of ['hevc', 'hevx', 'msf1', 'hevm', 'hevs']) {
      expect(sniffImageType(ftyp(brand, 'heic')), brand).toMatchObject({
        format: 'heic',
        mime: 'image/heic',
        animated: true,
      });
    }
    expect(sniffImageType(ftyp('isom', 'mp41'))).toBeNull();
  });

  it('recognises TIFF, BMP, ICO, SVG and JPEG XL', () => {
    expect(sniffImageType(bytes('II*\0', [8, 0, 0, 0]))?.format).toBe('tiff');
    expect(sniffImageType(bytes('MM\0*', [0, 0, 0, 8]))?.format).toBe('tiff');
    const bmp = bytes(
      'BM',
      Array(12).fill(0),
      [40, 0, 0, 0],
      [0x20, 0x03, 0, 0],
      [0x38, 0xff, 0xff, 0xff],
    );
    expect(sniffImageType(bmp)).toMatchObject({ format: 'bmp', width: 800, height: 200 });
    expect(sniffImageType(bytes('BM', Array(24).fill(0)))).toBeNull();
    expect(sniffImageType(bytes([0, 0, 1, 0, 1, 0, 0, 0]))).toMatchObject({
      format: 'ico',
      width: 256,
    });
    expect(
      sniffImageType(bytes('\xef\xbb\xbf  <?xml version="1.0"?>\n<svg xmlns="x"/>'))?.format,
    ).toBe('svg');
    expect(sniffImageType(bytes('<html><body>no svg</body></html>'))).toBeNull();
    expect(sniffImageType(bytes([0xff, 0x0a, 0xfa, 0x7f]))?.format).toBe('jxl');
  });

  it('returns null for empty, short, text and lying input', () => {
    expect(sniffImageType(new Uint8Array())).toBeNull();
    expect(sniffImageType(bytes([0xff, 0xd8]))).toBeNull();
    expect(sniffImageType(bytes('héllo wörld 🌍'))).toBeNull();
    expect(sniffImageType(bytes('RIFF', [0, 0, 0, 0], 'WAVE'))).toBeNull();
  });

  it('survives a hostile GIF whose blocks claim lengths past the end', () => {
    const hostile = bytes('GIF89a', [1, 0, 1, 0, 0xff, 0, 0], Array(64).fill(0x21));
    expect(sniffImageType(hostile)).toMatchObject({ format: 'gif', animated: false });
    const big = new Uint8Array(4 * 1024 * 1024);
    big.set(gifWithFrames(1));
    expect(sniffImageType(big)?.format).toBe('gif');
  });
});

describe('geometry', () => {
  it('normalises angles into (-180, 180]', () => {
    expect(normalizeAngle(0)).toBe(0);
    expect(normalizeAngle(360)).toBe(0);
    expect(normalizeAngle(-90)).toBe(-90);
    expect(normalizeAngle(270)).toBe(-90);
    expect(normalizeAngle(-180)).toBe(180);
    expect(normalizeAngle(540)).toBe(180);
    expect(normalizeAngle(Number.NaN)).toBe(0);
  });

  it('swaps sides at a quarter turn and keeps them at a half turn', () => {
    expect(rotatedSize({ width: 400, height: 300 }, 90)).toEqual({ width: 300, height: 400 });
    expect(rotatedSize({ width: 400, height: 300 }, -270)).toEqual({ width: 300, height: 400 });
    expect(rotatedSize({ width: 400, height: 300 }, 180)).toEqual({ width: 400, height: 300 });
    expect(rotatedSize({ width: 400, height: 300 }, 90, 'inscribed')).toEqual({
      width: 300,
      height: 400,
    });
  });

  it('expands to the bounding box and crops to the inscribed rectangle', () => {
    const square = rotatedSize({ width: 100, height: 100 }, 45);
    expect(square.width).toBeCloseTo(100 * Math.SQRT2, 9);
    // A square turned 45° holds an upright square of side 100 / √2.
    const inner = rotatedSize({ width: 100, height: 100 }, 45, 'inscribed');
    expect(inner.width).toBeCloseTo(100 / Math.SQRT2, 9);
    expect(inner.height).toBeCloseTo(100 / Math.SQRT2, 9);
    // 4:3 at 10°: k = min(4/(4c+3s), 3/(4s+3c)).
    const c = Math.cos(Math.PI / 18);
    const sn = Math.sin(Math.PI / 18);
    const k = Math.min(4 / (4 * c + 3 * sn), 3 / (4 * sn + 3 * c));
    const tilted = rotatedSize({ width: 4000, height: 3000 }, 10, 'inscribed');
    expect(tilted.width).toBeCloseTo(4000 * k, 6);
    expect(tilted.width / tilted.height).toBeCloseTo(4 / 3, 9);
  });

  it('keeps every corner of the inscribed crop inside the rotated picture', () => {
    for (const angle of [1, 7.5, 30, 44, -12, 100, 170]) {
      const plan = planRender({ width: 600, height: 400 }, { rotate: angle, crop: 'inscribed' });
      // Map the output corners back to source space: they must fall inside the source.
      const [a, b, c, d, e, f] = plan.matrix;
      const det = a * d - b * c;
      for (const [x, y] of [
        [0, 0],
        [plan.width, 0],
        [0, plan.height],
        [plan.width, plan.height],
      ] as const) {
        const sx = (d * (x - e) - c * (y - f)) / det;
        const sy = (-b * (x - e) + a * (y - f)) / det;
        expect(sx).toBeGreaterThan(-1);
        expect(sx).toBeLessThan(601);
        expect(sy).toBeGreaterThan(-1);
        expect(sy).toBeLessThan(401);
      }
    }
  });

  it('turns clockwise: the top-left pixel goes to the top-right at 90°', () => {
    const plan = planRender({ width: 4, height: 2 }, { rotate: 90 });
    expect([plan.width, plan.height]).toEqual([2, 4]);
    expect(applyMatrix(plan.matrix, 0, 0)).toEqual([2, 0]);
    expect(applyMatrix(plan.matrix, 4, 2)).toEqual([0, 4]);
  });

  it('mirrors before rotating', () => {
    const h = planRender({ width: 4, height: 2 }, { flipH: true });
    expect(applyMatrix(h.matrix, 0, 0)).toEqual([4, 0]);
    const v = planRender({ width: 4, height: 2 }, { flipV: true });
    expect(applyMatrix(v.matrix, 0, 0)).toEqual([0, 2]);
    const both = planRender({ width: 4, height: 2 }, { flipH: true, flipV: true });
    expect(applyMatrix(both.matrix, 0, 0)).toEqual([4, 2]);
    // Mirror then a quarter turn: the top-right source corner ends top-right... of the turned box.
    const turned = planRender({ width: 4, height: 2 }, { flipH: true, rotate: 90 });
    expect(applyMatrix(turned.matrix, 4, 0)).toEqual([2, 0]);
  });

  it('resizes, keeping proportions when one side is given', () => {
    expect(planRender({ width: 4000, height: 3000 }, { width: 800 })).toMatchObject({
      width: 800,
      height: 600,
    });
    expect(planRender({ width: 4000, height: 3000 }, { height: 300 })).toMatchObject({
      width: 400,
      height: 300,
    });
    const tiny = planRender({ width: 10_000, height: 1 }, { width: 10 });
    expect([tiny.width, tiny.height]).toEqual([10, 1]);
  });

  it('fits by stretch, contain and cover', () => {
    const src = { width: 200, height: 100 };
    const stretch = planRender(src, { width: 100, height: 100 });
    expect(applyMatrix(stretch.matrix, 200, 100)).toEqual([100, 100]);
    const contain = planRender(src, { width: 100, height: 100, fit: 'contain' });
    expect(applyMatrix(contain.matrix, 0, 0)).toEqual([0, 25]);
    expect(applyMatrix(contain.matrix, 200, 100)).toEqual([100, 75]);
    const cover = planRender(src, { width: 100, height: 100, fit: 'cover' });
    expect(applyMatrix(cover.matrix, 0, 0)).toEqual([-50, 0]);
  });

  it('refuses empty sources, bad sizes and outputs past the limits', () => {
    expect(() => planRender({ width: 0, height: 10 })).toThrow('That image has no pixels.');
    expect(() => planRender({ width: 10, height: 10 }, { width: 0 })).toThrow(
      'Width and height must be whole numbers greater than zero.',
    );
    expect(() => planRender({ width: 10, height: 10 }, { height: Number.NaN })).toThrow(ToolError);
    expect(() => checkOutputSize({ width: 16_385, height: 1 }, 1e9)).toThrow(
      'A 16,385 × 1 pixel result is more than this browser can draw.',
    );
    expect(() => checkOutputSize({ width: 4097, height: 4096 }, 4096 * 4096)).toThrow(ToolError);
    expect(() => checkOutputSize({ width: 4096, height: 4096 }, 4096 * 4096)).not.toThrow();
  });
});

describe('decodeWith', () => {
  const fakeBitmap = (width: number, height: number) => {
    const state = { closed: false };
    return {
      width,
      height,
      close: () => (state.closed = true),
      state,
    } as unknown as ImageBitmap & {
      state: { closed: boolean };
    };
  };
  const env = (overrides: Partial<DecodeEnv> = {}): DecodeEnv => ({
    bitmap: async () => fakeBitmap(1, 1),
    viaElement: null,
    maxPixels: () => 16_777_216,
    ...overrides,
  });

  it('returns the bitmap with the sniffed format and animation', async () => {
    const out = await decodeWith(
      new Blob([gifWithFrames(2)]),
      {},
      env({ bitmap: async () => fakeBitmap(3, 2) }),
    );
    expect(out).toMatchObject({ width: 3, height: 2, format: 'gif', animated: true });
  });

  it('refuses a huge image from its header without decoding it', async () => {
    let decoded = false;
    const ihdr = pngChunk('IHDR', [...be32(5000), ...be32(5000), 8, 6, 0, 0, 0]);
    const png = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], ihdr);
    const run = decodeWith(
      new Blob([png]),
      {},
      env({ bitmap: async () => ((decoded = true), fakeBitmap(1, 1)) }),
    );
    await expect(run).rejects.toThrow(
      'This image is 5,000 × 5,000 pixels, more than this browser can hold in memory.',
    );
    expect(decoded).toBe(false);
  });

  describe('a picture decoded smaller than the file (Chrome on Android)', () => {
    // A JPEG whose frame header says 8160 × 6120, as a 50 megapixel phone photo does.
    const sof0 = [0xff, 0xc0, 0, 11, 8, ...[0x17, 0xe8], ...[0x1f, 0xe0], 1, 1, 0x11, 0];
    const photo = new Blob([bytes([0xff, 0xd8], sof0)]);

    it('refuses by default, naming both sizes, and closes the bitmap', async () => {
      const small = fakeBitmap(5100, 3825);
      await expect(
        decodeWith(photo, { maxPixels: 1e8 }, env({ bitmap: async () => small })),
      ).rejects.toThrow(
        'This device can open this 8,160 × 6,120 pixel picture only at 5,100 × 3,825, so it cannot be processed at full size here.',
      );
      expect(small.state.closed).toBe(true);
    });

    it('reports the real size when the caller will say so', async () => {
      const out = await decodeWith(
        photo,
        { maxPixels: 1e8, allowReduced: true },
        env({ bitmap: async () => fakeBitmap(5100, 3825) }),
      );
      expect(out).toMatchObject({ width: 5100, height: 3825 });
      expect(out.reducedFrom).toEqual({ width: 8160, height: 6120 });
    });

    it('turns the real size to match an EXIF-rotated decode', async () => {
      const out = await decodeWith(
        photo,
        { maxPixels: 1e8, allowReduced: true },
        env({ bitmap: async () => fakeBitmap(3825, 5100) }),
      );
      expect(out.reducedFrom).toEqual({ width: 6120, height: 8160 });
    });

    it('is quiet when every pixel was decoded, upright or turned', async () => {
      for (const bitmap of [fakeBitmap(8160, 6120), fakeBitmap(6120, 8160)]) {
        const out = await decodeWith(
          photo,
          { maxPixels: 1e8 },
          env({ bitmap: async () => bitmap }),
        );
        expect(out.reducedFrom).toBeNull();
      }
    });

    it('only trusts header sizes that a full decode matches', () => {
      expect(
        reducedSize(
          { format: 'jpeg', mime: 'image/jpeg', animated: false },
          { width: 1, height: 1 },
        ),
      ).toBeNull();
      expect(
        reducedSize(
          { format: 'ico', mime: 'image/x-icon', animated: false, width: 256, height: 256 },
          { width: 16, height: 16 },
        ),
      ).toBeNull();
      expect(
        reducedSize(
          { format: 'png', mime: 'image/png', animated: false, width: 400, height: 400 },
          { width: 200, height: 200 },
        ),
      ).toEqual({ width: 400, height: 400 });
      expect(reducedSize(null, { width: 1, height: 1 })).toBeNull();
    });
  });

  it('refuses a huge decoded image and closes it', async () => {
    const big = fakeBitmap(5000, 4000);
    await expect(
      decodeWith(new Blob([GIF_1X1]), { maxPixels: 1e6 }, env({ bitmap: async () => big })),
    ).rejects.toThrow(ToolError);
    expect(big.state.closed).toBe(true);
  });

  it('falls back to an element, giving it the real type', async () => {
    let typeSeen = '';
    const out = await decodeWith(
      new Blob([bytes('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="4"/>')]),
      {},
      env({
        bitmap: async () => {
          throw new Error('no');
        },
        viaElement: async (blob) => ((typeSeen = blob.type), fakeBitmap(8, 4)),
      }),
    );
    expect(out.format).toBe('svg');
    expect(typeSeen).toBe('image/svg+xml');
  });

  it('names the problem when nothing can decode the file', async () => {
    const fail = env({
      bitmap: async () => {
        throw new Error('decode');
      },
    });
    const heic = bytes(be32(24), 'ftyp', 'heic', [0, 0, 0, 0], 'mif1', 'heic');
    await expect(decodeWith(new Blob([heic]), {}, fail)).rejects.toThrow(
      'This browser cannot open HEIC images.',
    );
    await expect(decodeWith(new Blob([bytes('II*\0', [8, 0, 0, 0])]), {}, fail)).rejects.toThrow(
      'This browser cannot open TIFF images.',
    );
    await expect(decodeWith(new Blob([PNG_1X1.slice(0, 40)]), {}, fail)).rejects.toThrow(
      'This PNG file is damaged or incomplete, so it cannot be opened.',
    );
    await expect(decodeWith(new Blob([bytes('just some text')]), {}, fail)).rejects.toThrow(
      'This file is not an image this tool can read.',
    );
    await expect(decodeWith(new Blob([]), {}, fail)).rejects.toThrow(
      'This file is not an image this tool can read.',
    );
  });

  it('treats a zero-sized decode as a failure and closes it', async () => {
    const empty = fakeBitmap(0, 0);
    await expect(
      decodeWith(new Blob([PNG_1X1]), {}, env({ bitmap: async () => empty })),
    ).rejects.toThrow('This PNG file is damaged');
    expect(empty.state.closed).toBe(true);
  });

  it('falls back to viaHeif for HEIC when native bitmap decoding fails, skipping viaElement', async () => {
    const heic = bytes(be32(24), 'ftyp', 'heic', [0, 0, 0, 0], 'mif1', 'heic');
    let elementCalled = false;
    let seenMaxPixels: number | undefined;
    let seenSignal: AbortSignal | undefined;
    const controller = new AbortController();
    const out = await decodeWith(
      new Blob([heic]),
      { maxPixels: 2_000_000, signal: controller.signal },
      env({
        bitmap: async () => {
          throw new Error('unsupported');
        },
        viaElement: async () => {
          elementCalled = true;
          return fakeBitmap(1, 1);
        },
        viaHeif: async (_blob, options) => {
          seenMaxPixels = options.maxPixels;
          seenSignal = options.signal;
          return fakeBitmap(48, 32);
        },
      }),
    );
    expect(elementCalled).toBe(false);
    expect(seenMaxPixels).toBe(2_000_000);
    expect(seenSignal).toBe(controller.signal);
    expect(out).toMatchObject({ width: 48, height: 32, format: 'heic', animated: false });
  });

  it('propagates ToolError and AbortError from viaHeif without masking them', async () => {
    const heic = bytes(be32(24), 'ftyp', 'heic', [0, 0, 0, 0], 'mif1', 'heic');
    const offline = new ToolError('Connect to load HEIC decoder', { retry: true });
    await expect(
      decodeWith(
        new Blob([heic]),
        {},
        env({
          bitmap: async () => {
            throw new Error('no');
          },
          viaHeif: async () => {
            throw offline;
          },
        }),
      ),
    ).rejects.toBe(offline);

    await expect(
      decodeWith(
        new Blob([heic]),
        {},
        env({
          bitmap: async () => {
            throw new Error('no');
          },
          viaHeif: async () => {
            throw new DOMException('aborted', 'AbortError');
          },
        }),
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('does not call viaHeif when native decoding succeeds or when the file is not HEIC', async () => {
    const heic = bytes(be32(24), 'ftyp', 'heic', [0, 0, 0, 0], 'mif1', 'heic');
    let heifCalled = false;
    const native = await decodeWith(
      new Blob([heic]),
      {},
      env({
        bitmap: async () => fakeBitmap(32, 32),
        viaHeif: async () => {
          heifCalled = true;
          return fakeBitmap(1, 1);
        },
      }),
    );
    expect(native).toMatchObject({ width: 32, height: 32, format: 'heic' });
    expect(heifCalled).toBe(false);

    await expect(
      decodeWith(
        new Blob([PNG_1X1.slice(0, 40)]),
        {},
        env({
          bitmap: async () => {
            throw new Error('bad png');
          },
          viaHeif: async () => {
            heifCalled = true;
            return fakeBitmap(1, 1);
          },
        }),
      ),
    ).rejects.toThrow('This PNG file is damaged');
    expect(heifCalled).toBe(false);
  });

  it('stops when aborted, closing what it decoded', async () => {
    const controller = new AbortController();
    const bitmap = fakeBitmap(1, 1);
    const run = decodeWith(
      new Blob([PNG_1X1]),
      { signal: controller.signal },
      env({ bitmap: async () => (controller.abort(), bitmap) }),
    );
    await expect(run).rejects.toThrow();
    expect(bitmap.state.closed).toBe(true);
  });
});

describe('encodeCanvas', () => {
  const canvasReturning = (
    data: Uint8Array<ArrayBuffer>,
    type: string,
    seen: { quality?: number } = {},
  ) =>
    ({
      width: 1,
      height: 1,
      convertToBlob: async (options: { type: string; quality?: number }) => {
        seen.quality = options.quality;
        return new Blob([data], { type });
      },
    }) as unknown as CanvasLike;

  it('maps quality to the encoder scale, ignoring it for PNG', () => {
    expect(encoderQuality('image/png', 50)).toBeUndefined();
    expect(encoderQuality('image/jpeg', 85)).toBe(0.85);
    expect(encoderQuality('image/webp', 0)).toBe(0.01);
    expect(encoderQuality('image/avif', 250)).toBe(1);
    expect(encoderQuality('image/jpeg', Number.NaN)).toBe(0.9);
    expect(encoderQuality('image/jpeg')).toBe(0.9);
  });

  it('accepts output whose bytes are the requested format', async () => {
    const seen: { quality?: number } = {};
    const blob = await encodeCanvas(canvasReturning(WEBP_LOSSY, 'image/webp', seen), {
      type: 'image/webp',
      quality: 70,
    });
    expect(blob.type).toBe('image/webp');
    expect(seen.quality).toBe(0.7);
  });

  it('labels untyped output from its bytes', async () => {
    const blob = await encodeCanvas(canvasReturning(PNG_1X1, ''), { type: 'image/png' });
    expect(blob.type).toBe('image/png');
  });

  it('refuses the PNG a browser hands back instead of WebP or AVIF', async () => {
    await expect(
      encodeCanvas(canvasReturning(PNG_1X1, 'image/png'), { type: 'image/webp' }),
    ).rejects.toThrow('This browser cannot save WebP images.');
    // Even when the blob claims the right type, the bytes decide.
    await expect(
      encodeCanvas(canvasReturning(PNG_1X1, 'image/avif'), { type: 'image/avif' }),
    ).rejects.toThrow('This browser cannot save AVIF images.');
  });

  it('reports an empty result', async () => {
    await expect(
      encodeCanvas(canvasReturning(new Uint8Array(), 'image/png'), { type: 'image/png' }),
    ).rejects.toThrow('The image could not be saved.');
  });

  it('saves nothing while fingerprinting protection replaces canvas pixels with noise', async () => {
    // A browser canvas that reads back noise, as Firefox's resistFingerprinting does.
    class NoisyCanvas {
      constructor(
        public width: number,
        public height: number,
      ) {}
      getContext() {
        return {
          createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
          putImageData: () => undefined,
          getImageData: (_x: number, _y: number, w: number, h: number) => ({
            data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (i * 89 + 7) % 256),
          }),
        };
      }
    }
    resetCanvasTrust();
    vi.stubGlobal('OffscreenCanvas', NoisyCanvas);
    try {
      await expect(
        encodeCanvas(canvasReturning(PNG_1X1, 'image/png'), { type: 'image/png' }),
      ).rejects.toThrow(
        "This browser's fingerprinting protection is changing the picture's pixels",
      );
      // The format probe does not need true pixels, so it still learns what the browser writes.
      await expect(
        encodeAs(canvasReturning(PNG_1X1, 'image/png'), { type: 'image/png' }),
      ).resolves.toBeInstanceOf(Blob);
    } finally {
      vi.unstubAllGlobals();
      resetCanvasTrust();
    }
  });
});

describe('hostile and boundary input', () => {
  it('handles empty, tiny and runaway headers without throwing', () => {
    expect(sniffImageType(new Uint8Array())).toBeNull();
    expect(sniffImageType(bytes([0xff, 0xd8, 0xff]))).toBeNull();
    expect(sniffImageType(bytes([0xff, 0xd8, 0xff, 0xe0]))).toMatchObject({ format: 'jpeg' });
    const runaway = bytes(
      [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
      [0xff, 0xff, 0xff, 0xff],
      'zzzz',
    );
    expect(sniffImageType(runaway)).toMatchObject({ format: 'png', animated: false });
    expect(sniffImageType(bytes('RIFF', [0, 0, 0, 0], 'WEBP'))).toMatchObject({ format: 'webp' });
  });

  it('reads the largest sizes the headers can state', () => {
    const vp8x = bytes(
      'RIFF',
      [0, 0, 0, 0],
      'WEBPVP8X',
      [10, 0, 0, 0, 0, 0, 0, 0],
      [0xff, 0xff, 0xff, 0xff, 0xff, 0xff],
    );
    expect(sniffImageType(vp8x)).toMatchObject({ width: 16_777_216, height: 16_777_216 });
    const sof = bytes([0xff, 0xd8, 0xff, 0xff, 0xc0, 0, 17, 8, 0xff, 0xff, 0xff, 0xfe, 3]);
    expect(sniffImageType(sof)).toMatchObject({ width: 65_534, height: 65_535 });
    const topDown = bytes(
      'BM',
      Array(12).fill(0),
      [40, 0, 0, 0],
      [3, 0, 0, 0],
      [0xfe, 0xff, 0xff, 0xff],
    );
    expect(sniffImageType(topDown)).toMatchObject({ format: 'bmp', width: 3, height: 2 });
  });

  it('prefers AVIF when a file also lists HEIF brands', () => {
    const head = bytes([0, 0, 0, 0x1c], 'ftypmif1', [0, 0, 0, 0], 'mif1avifmiaf');
    expect(sniffImageType(head)).toMatchObject({ format: 'avif', animated: false });
  });

  it('recognises an SVG after a BOM, an XML prolog and a Unicode comment', () => {
    const svg = new TextEncoder().encode('﻿<?xml version="1.0"?><!-- ü 😀 --><svg/>');
    expect(sniffImageType(svg)).toMatchObject({ format: 'svg' });
  });

  it('plans exact quarter turns and the inscribed square at 45°', () => {
    expect(planRender({ width: 3, height: 2 }, { rotate: -270 })).toMatchObject({
      width: 2,
      height: 3,
    });
    expect(rotatedSize({ width: 100, height: 100 }, 45, 'inscribed').width).toBeCloseTo(
      100 / Math.SQRT2,
      9,
    );
    expect(normalizeAngle(-180)).toBe(180);
    expect(normalizeAngle(540)).toBe(180);
    expect(normalizeAngle(Number.NaN)).toBe(0);
    expect(() => planRender({ width: 0, height: 5 })).toThrow(ToolError);
    expect(() => planRender({ width: 5, height: 5 }, { width: Number.NaN })).toThrow(ToolError);
    expect(() => checkOutputSize({ width: 16_385, height: 1 }, 1e9)).toThrow(ToolError);
  });

  it('runs queued work one call at a time, in order, past a failure', async () => {
    let running = 0;
    let peak = 0;
    const order: number[] = [];
    const slow = oneAtATime(async (n: number) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 1));
      running--;
      if (n === 2) throw new Error('two');
      order.push(n);
      return n * 10;
    });
    const results = await Promise.allSettled([1, 2, 3, 4].map((n) => slow(n)));
    expect(peak).toBe(1);
    expect(order).toEqual([1, 3, 4]);
    expect(results.map((r) => r.status)).toEqual([
      'fulfilled',
      'rejected',
      'fulfilled',
      'fulfilled',
    ]);
  });

  it('puts mirrored corners where a mirror would', () => {
    const plan = planRender({ width: 4, height: 2 }, { flipH: true });
    expect(applyMatrix(plan.matrix, 0, 0)).toEqual([4, 0]);
    const both = planRender({ width: 4, height: 2 }, { flipH: true, flipV: true });
    expect(applyMatrix(both.matrix, 0, 0)).toEqual([4, 2]);
  });
});

describe('a result from a picture opened at a reduced size', () => {
  const opened = { width: 5100, height: 3825, reducedFrom: { width: 8160, height: 6120 } };

  it('passes any result within what was decoded', () => {
    expect(() => assertDecodedCovers(opened, { width: 5100, height: 3825 })).not.toThrow();
    expect(() => assertDecodedCovers(opened, { width: 1920, height: 1440 })).not.toThrow();
  });

  it('refuses a larger result, naming the real size and the largest that works here', () => {
    let error: unknown;
    try {
      assertDecodedCovers(opened, { width: 8160, height: 6120 });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ToolError);
    expect((error as ToolError).message).toBe(
      'This device can open this 8,160 × 6,120 pixel picture only at 5,100 × 3,825, so it cannot be processed at full size here.',
    );
    expect((error as ToolError).detail).toBe(
      'To continue on this device, choose a result of at most 5,100 × 3,825 pixels. For the full size, use a computer.',
    );
    expect(() => assertDecodedCovers(opened, { width: 5101, height: 100 })).toThrow(ToolError);
  });

  it('leaves alone a picture decoded in full, whatever is asked of it', () => {
    const full = { width: 100, height: 100, reducedFrom: null };
    expect(() => assertDecodedCovers(full, { width: 4000, height: 4000 })).not.toThrow();
  });
});

describe('preferredEncodeType', () => {
  const all = ['image/jpeg', 'image/png', 'image/webp'] as const;
  const safari = ['image/jpeg', 'image/png', 'image/avif'] as const;

  it('chooses WebP wherever this browser really writes it', () => {
    expect(preferredEncodeType(all)).toBe('image/webp');
    expect(preferredEncodeType(all, true)).toBe('image/webp');
  });

  it('chooses JPEG for an opaque picture and PNG for transparency where WebP cannot be written', () => {
    expect(preferredEncodeType(safari)).toBe('image/jpeg');
    expect(preferredEncodeType(safari, true)).toBe('image/png');
  });
});

describe('hasTransparency', () => {
  /** A canvas whose pixels are opaque except for one alpha value at `at` (a pixel index). */
  const canvasWith = (width: number, height: number, at: number | null, reads: number[] = []) =>
    ({
      width,
      height,
      getContext: () => ({
        getImageData: (_x: number, y: number, w: number, h: number) => {
          reads.push(h);
          const data = new Uint8ClampedArray(w * h * 4).fill(255);
          const start = y * w;
          if (at !== null && at >= start && at < start + w * h) data[(at - start) * 4 + 3] = 254;
          return { data };
        },
      }),
    }) as unknown as CanvasLike;

  it('finds a single pixel that is not fully opaque, anywhere', () => {
    expect(hasTransparency(canvasWith(3, 2, null))).toBe(false);
    expect(hasTransparency(canvasWith(3, 2, 0))).toBe(true);
    expect(hasTransparency(canvasWith(3, 2, 5))).toBe(true);
  });

  it('reads a large canvas in strips, never all at once', () => {
    const reads: number[] = [];
    expect(hasTransparency(canvasWith(4096, 1000, 4096 * 999 + 1, reads))).toBe(true);
    expect(reads.length).toBeGreaterThan(1);
    expect(Math.max(...reads) * 4096).toBeLessThanOrEqual(1_048_576);
  });
});

describe('fitScale', () => {
  const IPHONE = 4096 * 4096;
  const DESKTOP = 100_000_000;
  /** The size a caller draws at a scale: each side rounded, never under one pixel. */
  const drawn = (width: number, height: number, scale: number) => ({
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  });

  it('returns exactly 1 for a size already within both limits', () => {
    expect(fitScale({ width: 1000, height: 800 }, IPHONE)).toBe(1);
    expect(fitScale({ width: 4096, height: 4096 }, IPHONE)).toBe(1);
    expect(fitScale({ width: 16_384, height: 1 }, DESKTOP)).toBe(1);
    expect(fitScale({ width: 1, height: 1 }, 1, 1)).toBe(1);
  });

  it('scales to the pixel budget when the area binds', () => {
    expect(fitScale({ width: 2000, height: 1000 }, 500_000)).toBe(0.5);
    expect(drawn(2000, 1000, 0.5)).toEqual({ width: 1000, height: 500 });
  });

  it('scales to the longest side when a side binds', () => {
    expect(fitScale({ width: 32_768, height: 100 }, DESKTOP)).toBe(0.5);
    expect(fitScale({ width: 100, height: 40_000 }, DESKTOP)).toBeCloseTo(0.4096, 12);
    expect(fitScale({ width: 300, height: 200 }, DESKTOP, 150)).toBe(0.5);
  });

  it('takes the stricter limit when both are passed', () => {
    // Area wants 0.1024, side 0.4096.
    expect(fitScale({ width: 40_000, height: 40_000 }, IPHONE)).toBeCloseTo(0.1024, 12);
    expect(drawn(40_000, 40_000, fitScale({ width: 40_000, height: 40_000 }, IPHONE))).toEqual({
      width: 4096,
      height: 4096,
    });
    // Area wants 1 (400,000 px), side 0.4096.
    expect(fitScale({ width: 40_000, height: 10 }, DESKTOP)).toBeCloseTo(0.4096, 12);
  });

  it('keeps a one-pixel side at one pixel', () => {
    const scale = fitScale({ width: 1, height: 50_000 }, DESKTOP);
    expect(scale).toBeCloseTo(16_384 / 50_000, 12);
    expect(drawn(1, 50_000, scale)).toEqual({ width: 1, height: 16_384 });
  });

  it('counts a side that would round to zero as the one pixel it is drawn at', () => {
    // The ideal 0.01 gives 10,000 × 0.01, drawn as 10,000 × 1: a hundred times the budget.
    const strip = fitScale({ width: 1_000_000, height: 1 }, 100);
    expect(drawn(1_000_000, 1, strip)).toEqual({ width: 100, height: 1 });
    const thin = fitScale({ width: 3, height: 1_000_000 }, 100);
    expect(drawn(3, 1_000_000, thin)).toEqual({ width: 1, height: 100 });
  });

  it('stays within the budget after rounding: a 48 MP phone photo on an iPhone', () => {
    // The exact scale gives 4,729.66 × 3,547.24, which rounds to 4,730 × 3,547 = 16,777,310 px,
    // 94 past the 4096 × 4096 a canvas there can hold.
    const scale = fitScale({ width: 8064, height: 6048 }, IPHONE);
    const size = drawn(8064, 6048, scale);
    expect(size).toEqual({ width: 4729, height: 3547 });
    expect(size.width * size.height).toBeLessThanOrEqual(IPHONE);
  });

  it('never lets the drawn size pass either limit, and gives nothing away', () => {
    let seed = 7;
    const next = () => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed / 2_147_483_647;
    };
    for (let index = 0; index < 2000; index += 1) {
      const width = 1 + Math.floor(next() ** 3 * 60_000);
      const height = 1 + Math.floor(next() ** 3 * 60_000);
      const maxPixels = [IPHONE, DESKTOP, 1 + Math.floor(next() * 5_000_000)][index % 3]!;
      const maxSide = index % 5 === 0 ? 1 + Math.floor(next() * 20_000) : 16_384;
      const scale = fitScale({ width, height }, maxPixels, maxSide);
      const size = drawn(width, height, scale);
      expect(scale).toBeGreaterThan(0);
      expect(scale).toBeLessThanOrEqual(1);
      expect(size.width).toBeLessThanOrEqual(maxSide);
      expect(size.height).toBeLessThanOrEqual(maxSide);
      expect(size.width * size.height).toBeLessThanOrEqual(maxPixels);
      // Where rounding forced a step down from the exact scale, nothing more is given away: one
      // more pixel on the long side would no longer fit.
      const long = Math.max(width, height);
      const exact = Math.min(1, Math.sqrt(maxPixels / width / height), maxSide / long);
      if (scale < exact) {
        const larger = drawn(width, height, (Math.round(long * scale) + 1) / long);
        expect(
          larger.width > maxSide ||
            larger.height > maxSide ||
            larger.width * larger.height > maxPixels,
        ).toBe(true);
      }
    }
  });

  it('refuses a size with no pixels as planRender does', () => {
    for (const size of [
      { width: 0, height: 10 },
      { width: 10, height: -1 },
      { width: Number.NaN, height: 10 },
    ]) {
      expect(() => fitScale(size, IPHONE)).toThrow(ToolError);
      expect(() => fitScale(size, IPHONE)).toThrow('That image has no pixels.');
    }
  });

  it('throws a RangeError for an infinite size or a limit under one pixel', () => {
    expect(() => fitScale({ width: Infinity, height: 10 }, IPHONE)).toThrow(RangeError);
    for (const limit of [0, 0.5, -4, Number.NaN]) {
      expect(() => fitScale({ width: 10, height: 10 }, limit)).toThrow(RangeError);
      expect(() => fitScale({ width: 10, height: 10 }, IPHONE, limit)).toThrow(RangeError);
    }
  });

  it('treats an infinite limit as no limit', () => {
    expect(fitScale({ width: 50_000, height: 50_000 }, Infinity, Infinity)).toBe(1);
    expect(fitScale({ width: 50_000, height: 10 }, Infinity)).toBeCloseTo(16_384 / 50_000, 12);
  });
});

describe('decodeImage browser orientation fallback', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    resetOrientedBitmapSupport();
  });

  it('falls back to 1-arg createImageBitmap on Safari 15.0-17.1 TypeError and reuses it', async () => {
    const bitmap = { width: 1, height: 1, close: vi.fn() } as unknown as ImageBitmap;
    const createBitmap = vi.fn(async (_blob: Blob, options?: ImageBitmapOptions) => {
      if (options?.imageOrientation === 'from-image') {
        throw new TypeError('from-image not supported');
      }
      return bitmap;
    });
    vi.stubGlobal('createImageBitmap', createBitmap);

    const png = new Blob([PNG_1X1], { type: 'image/png' });
    const first = await decodeImage(png, { maxPixels: 100 });
    expect(first.bitmap).toBe(bitmap);
    expect(createBitmap).toHaveBeenCalledTimes(2);
    expect(createBitmap).toHaveBeenNthCalledWith(1, png, { imageOrientation: 'from-image' });
    expect(createBitmap).toHaveBeenNthCalledWith(2, png);

    const second = await decodeImage(png, { maxPixels: 100 });
    expect(second.bitmap).toBe(bitmap);
    expect(createBitmap).toHaveBeenCalledTimes(3);
    expect(createBitmap).toHaveBeenNthCalledWith(3, png);
  });
});

describe('prepareSvgBlob', () => {
  it('adds pixel width, height, xmlns and image/svg+xml MIME type to a viewBox-only SVG', async () => {
    const raw = new Blob(['<svg viewBox="0 0 24 32"><rect width="24" height="32"/></svg>']);
    const prepared = await prepareSvgBlob(raw);
    expect(prepared.type).toBe('image/svg+xml');
    const text = await prepared.text();
    expect(text).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(text).toContain('width="24"');
    expect(text).toContain('height="32"');
  });

  it('replaces percentage dimensions using the viewBox so Firefox can rasterise it', async () => {
    const raw = new Blob([
      '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 64 48"><circle cx="32" cy="24" r="20"/></svg>',
    ]);
    const prepared = await prepareSvgBlob(raw);
    expect(prepared.type).toBe('image/svg+xml');
    const text = await prepared.text();
    expect(text).toContain('width="64"');
    expect(text).toContain('height="48"');
  });

  it('applies an explicit target size and adds a viewBox when the source had only width/height', async () => {
    const raw = new Blob(['<svg width="20" height="10"><rect width="20" height="10"/></svg>'], {
      type: 'image/svg+xml',
    });
    const prepared = await prepareSvgBlob(raw, { width: 512, height: 256 });
    expect(prepared.type).toBe('image/svg+xml');
    const text = await prepared.text();
    expect(text).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(text).toContain('viewBox="0 0 20 10"');
    expect(text).toContain('width="512"');
    expect(text).toContain('height="256"');
  });
});
