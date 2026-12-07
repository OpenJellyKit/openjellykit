import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToolError } from './errors';
import {
  assertCanvasTrustworthy,
  baseName,
  type CanvasLike,
  canvasToBlob,
  createOrientedBitmap,
  dataUrlToBlob,
  decodeImage,
  extensionOf,
  fileNameOf,
  halvingSteps,
  LARGE_CANVAS_PIXELS,
  matchesAccept,
  maxCanvasPixels,
  mimeFromName,
  PROBE_SIDE,
  probePattern,
  readbackAltered,
  releaseCanvas,
  renderScaled,
  replaceExtension,
  resetCanvasPixels,
  resetCanvasTrust,
  resetOrientedBitmapSupport,
  SMALL_CANVAS_PIXELS,
  startsAs,
  uniqueNames,
  withSuffix,
} from './files';

describe('names', () => {
  it('splits a name into base and extension', () => {
    expect(extensionOf('photo.final.JPG')).toBe('jpg');
    expect(baseName('photo.final.JPG')).toBe('photo.final');
    expect(extensionOf('README')).toBe('');
    expect(baseName('README')).toBe('README');
    expect(extensionOf('.gitignore')).toBe('');
    expect(extensionOf('trailing.')).toBe('');
  });

  it('replaces extensions and adds suffixes', () => {
    expect(replaceExtension('scan.PNG', 'webp')).toBe('scan.webp');
    expect(replaceExtension('scan', '.pdf')).toBe('scan.pdf');
    expect(withSuffix('scan.png', '-small')).toBe('scan-small.png');
    expect(withSuffix('scan', '-small')).toBe('scan-small');
  });

  it('numbers duplicates case-insensitively', () => {
    expect(uniqueNames(['a.png', 'b.png', 'A.png', 'a.png'])).toEqual([
      'a.png',
      'b.png',
      'A (2).png',
      'a (3).png',
    ]);
    expect(uniqueNames([])).toEqual([]);
  });

  it('never generates a name that is already in the batch', () => {
    expect(uniqueNames(['a.png', 'a.png', 'a (2).png'])).toEqual([
      'a.png',
      'a (2).png',
      'a (2) (2).png',
    ]);
    expect(uniqueNames(['a (2).png', 'a.png', 'a.png'])).toEqual([
      'a (2).png',
      'a.png',
      'a (3).png',
    ]);
    const names = uniqueNames(['x', 'x', 'x (2)', 'X (2)', 'x', 'x (3)']);
    expect(new Set(names.map((name) => name.toLowerCase())).size).toBe(names.length);
  });

  it('finds the file name in a path', () => {
    expect(fileNameOf('photos/2026/a.png')).toBe('a.png');
    expect(fileNameOf('C:\\Users\\me\\a.png')).toBe('a.png');
    expect(fileNameOf('a.png')).toBe('a.png');
    expect(fileNameOf('folder/')).toBe('folder');
  });

  it('guesses MIME types from extensions', () => {
    expect(mimeFromName('a.JPG')).toBe('image/jpeg');
    expect(mimeFromName('doc.pdf')).toBe('application/pdf');
    expect(mimeFromName('mystery.xyz')).toBe('application/octet-stream');
  });
});

describe('matchesAccept', () => {
  const png = { name: 'a.png', type: 'image/png' };
  const untyped = { name: 'scan.PDF', type: '' };

  it('accepts everything for an empty list', () => {
    expect(matchesAccept(untyped, [])).toBe(true);
  });

  it('matches exact types, wildcards and extensions', () => {
    expect(matchesAccept(png, ['image/png'])).toBe(true);
    expect(matchesAccept(png, ['image/*'])).toBe(true);
    expect(matchesAccept(png, ['.png'])).toBe(true);
    expect(matchesAccept(png, ['image/jpeg', '.jpg'])).toBe(false);
    expect(matchesAccept(png, ['video/*'])).toBe(false);
  });

  it('falls back to the extension when the browser reports no type', () => {
    expect(matchesAccept(untyped, ['application/pdf', '.pdf'])).toBe(true);
    expect(matchesAccept(untyped, ['application/pdf'])).toBe(false);
  });
});

describe('dataUrlToBlob', () => {
  it('decodes base64 and plain data URLs', async () => {
    const base64 = dataUrlToBlob('data:text/plain;base64,SGVsbG8=');
    expect(base64.type).toBe('text/plain');
    expect(await base64.text()).toBe('Hello');
    const plain = dataUrlToBlob('data:text/plain,Hello%20there');
    expect(await plain.text()).toBe('Hello there');
  });

  it('rejects anything else', () => {
    expect(() => dataUrlToBlob('https://example.com/a.png')).toThrow(ToolError);
  });

  it('accepts parameters before the payload', async () => {
    const plain = dataUrlToBlob('data:text/plain;charset=utf-8,Hello');
    expect(plain.type).toBe('text/plain');
    expect(await plain.text()).toBe('Hello');
    const base64 = dataUrlToBlob('data:text/plain;charset=utf-8;base64,SGVsbG8=');
    expect(base64.type).toBe('text/plain');
    expect(await base64.text()).toBe('Hello');
    expect(await dataUrlToBlob('data:,Hi').text()).toBe('Hi');
  });

  it('keeps the bytes a percent-encoded payload names, in any charset', async () => {
    // "café" in ISO-8859-1: é is the single byte E9, which is not UTF-8 on its own.
    const latin1 = dataUrlToBlob('data:text/plain;charset=iso-8859-1,caf%E9');
    expect([...new Uint8Array(await latin1.arrayBuffer())]).toEqual([0x63, 0x61, 0x66, 0xe9]);
    expect(await dataUrlToBlob('data:,caf%C3%A9 and café').text()).toBe('café and café');
  });

  it('decodes a payload of several megabytes', async () => {
    const size = 3 * 1024 * 1024;
    const blob = dataUrlToBlob(`data:application/octet-stream;base64,${'AAAA'.repeat(size / 3)}`);
    expect(blob.size).toBe(size);
  });

  it('reports a damaged payload as a ToolError', () => {
    expect(() => dataUrlToBlob('data:image/png;base64,@@@')).toThrow('That data URL is damaged.');
    expect(() => dataUrlToBlob('data:text/plain,100%')).toThrow(ToolError);
  });
});

describe('halvingSteps', () => {
  it('halves until within 2x of the target, then leaves the last draw to the caller', () => {
    expect(halvingSteps({ width: 2400, height: 1800 }, { width: 400, height: 300 })).toEqual([
      { width: 1200, height: 900 },
      { width: 600, height: 450 },
    ]);
    // A 4032 px photo to 1080 px: one halving, then a 1.87x draw.
    expect(halvingSteps({ width: 4032, height: 3024 }, { width: 1080, height: 810 })).toEqual([
      { width: 2016, height: 1512 },
    ]);
  });

  it('never shrinks any draw by more than 2x on either side', () => {
    const cases: [number, number, number, number][] = [
      [8160, 6120, 300, 225],
      [10_000, 7, 3, 7],
      [7, 10_000, 7, 1],
      [4096, 4096, 1, 1],
      [999, 333, 10, 10],
    ];
    for (const [w, h, tw, th] of cases) {
      const steps = halvingSteps({ width: w, height: h }, { width: tw, height: th });
      let from = { width: w, height: h };
      for (const step of [...steps, { width: tw, height: th }]) {
        expect(from.width / step.width).toBeLessThanOrEqual(2);
        expect(from.height / step.height).toBeLessThanOrEqual(2);
        from = step;
      }
    }
  });

  it('makes no copy larger than iOS Safari can draw on (4096 × 4096 pixels)', () => {
    // iOS Safari leaves a canvas past that area blank, which would save an empty picture. A
    // larger source is drawn straight to the first halving that fits, then halved as usual.
    for (const [w, h] of [
      [16_384, 16_384],
      [10_000, 10_000],
      [12_000, 6_000],
    ] as const) {
      const steps = halvingSteps({ width: w, height: h }, { width: 100, height: 100 });
      expect(steps.length).toBeGreaterThan(0);
      for (const step of steps) expect(step.width * step.height).toBeLessThanOrEqual(4096 * 4096);
      for (let index = 1; index < steps.length; index += 1) {
        expect(
          (steps[index - 1] as { width: number }).width / (steps[index] as { width: number }).width,
        ).toBeLessThanOrEqual(2);
      }
    }
    expect(halvingSteps({ width: 16_384, height: 16_384 }, { width: 100, height: 100 })[0]).toEqual(
      {
        width: 4096,
        height: 4096,
      },
    );
  });

  it('takes no steps for a small reduction, no change, enlarging or an empty source', () => {
    expect(halvingSteps({ width: 800, height: 600 }, { width: 400, height: 300 })).toEqual([]);
    expect(halvingSteps({ width: 800, height: 600 }, { width: 800, height: 600 })).toEqual([]);
    expect(halvingSteps({ width: 100, height: 100 }, { width: 900, height: 900 })).toEqual([]);
    expect(halvingSteps({ width: 0, height: 100 }, { width: 1, height: 1 })).toEqual([]);
    expect(halvingSteps({ width: Number.NaN, height: 5 }, { width: 1, height: 1 })).toEqual([]);
  });

  it('treats a mirrored (negative) or zero target as its size, at least one pixel', () => {
    expect(halvingSteps({ width: 64, height: 64 }, { width: -8, height: 0 })).toEqual([
      { width: 32, height: 32 },
      { width: 16, height: 16 },
      { width: 16, height: 8 },
      { width: 16, height: 4 },
      { width: 16, height: 2 },
    ]);
  });
});

describe('canvas readback check', () => {
  /** A canvas whose read-back pixels are whatever `alter` makes of what was drawn. */
  const fakeCanvas =
    (alter: (data: Uint8ClampedArray) => Uint8ClampedArray, calls = { made: 0 }) =>
    (width: number, height: number): CanvasLike => {
      calls.made += 1;
      let stored = new Uint8ClampedArray(width * height * 4);
      const context = {
        createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: (image: { data: Uint8ClampedArray }) => {
          stored = Uint8ClampedArray.from(image.data);
        },
        getImageData: () => ({ data: alter(Uint8ClampedArray.from(stored)) }),
      };
      return { width, height, getContext: () => context } as unknown as CanvasLike;
    };
  /** What Firefox's resistFingerprinting returns: every value replaced. */
  const noise = (data: Uint8ClampedArray) => data.map((_, index) => (index * 97 + 13) % 256);

  beforeEach(() => resetCanvasTrust());

  it('draws a varied, opaque pattern', () => {
    const pattern = probePattern();
    expect(pattern.length).toBe(PROBE_SIDE * PROBE_SIDE * 4);
    expect(new Set(pattern.filter((_, index) => index % 4 === 0)).size).toBe(PROBE_SIDE);
    expect(pattern.filter((_, index) => index % 4 === 3).every((alpha) => alpha === 255)).toBe(
      true,
    );
  });

  it('tells noise from a faithful read-back', () => {
    const pattern = probePattern();
    expect(readbackAltered(pattern, pattern)).toBe(false);
    expect(readbackAltered(pattern, noise(pattern))).toBe(true);
    expect(readbackAltered(pattern, new Uint8ClampedArray(pattern.length))).toBe(true);
    expect(readbackAltered(pattern, pattern.slice(4))).toBe(true);
  });

  it('allows the small nudges some browsers add to a few pixels', () => {
    const pattern = probePattern();
    const nudged = Uint8ClampedArray.from(pattern);
    for (let index = 0; index < nudged.length; index += 37) {
      nudged[index] = (nudged[index] ?? 0) ^ 1;
    }
    expect(readbackAltered(pattern, nudged)).toBe(false);
  });

  it('refuses with a plain message when the pixels come back changed', () => {
    let error: unknown;
    try {
      assertCanvasTrustworthy(fakeCanvas(noise));
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ToolError);
    expect((error as ToolError).message).toBe(
      "This browser's fingerprinting protection is changing the picture's pixels, so nothing was saved.",
    );
    expect((error as ToolError).detail).toContain('Extract Canvas Data');
  });

  it('remembers a pass, but tries again after a failure so allowing access works', () => {
    const calls = { made: 0 };
    expect(() => assertCanvasTrustworthy(fakeCanvas(noise, calls))).toThrow(ToolError);
    expect(() => assertCanvasTrustworthy(fakeCanvas(noise, calls))).toThrow(ToolError);
    assertCanvasTrustworthy(fakeCanvas((data) => data, calls));
    assertCanvasTrustworthy(fakeCanvas(noise, calls));
    expect(calls.made).toBe(3);
  });

  it('stays out of the way where no canvas can be made', () => {
    expect(() =>
      assertCanvasTrustworthy(() => {
        throw new Error('no canvas');
      }),
    ).not.toThrow();
  });
});

describe('startsAs', () => {
  const bytes = (...parts: (number[] | string)[]) =>
    Uint8Array.from(
      parts.flatMap((part) =>
        typeof part === 'string' ? [...part].map((c) => c.charCodeAt(0)) : part,
      ),
    );
  const png = bytes([0x89], 'PNG\r\n\x1a\n', [0, 0, 0, 13]);
  const jpeg = bytes([0xff, 0xd8, 0xff, 0xe0]);
  const webp = bytes('RIFF', [0x1a, 0, 0, 0], 'WEBPVP8 ');
  const avif = bytes([0, 0, 0, 0x1c], 'ftypavif', [0, 0, 0, 0], 'avifmif1');

  it('knows each format a canvas can write by its first bytes', () => {
    expect(startsAs('image/png', png)).toBe(true);
    expect(startsAs('image/jpeg', jpeg)).toBe(true);
    expect(startsAs('image/webp', webp)).toBe(true);
    expect(startsAs('image/avif', avif)).toBe(true);
  });

  it('sees through a PNG handed back for WebP or AVIF, as Safari and Chromium do', () => {
    expect(startsAs('image/webp', png)).toBe(false);
    expect(startsAs('image/avif', png)).toBe(false);
    expect(startsAs('image/jpeg', png)).toBe(false);
    expect(startsAs('image/png', jpeg)).toBe(false);
    expect(startsAs('image/webp', new Uint8Array())).toBe(false);
  });
});

describe('releaseCanvas and maxCanvasPixels', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    resetCanvasPixels();
  });

  it('zeros canvas dimensions safely and ignores null, undefined and read-only stubs', () => {
    const canvas = { width: 800, height: 600 } as unknown as CanvasLike;
    releaseCanvas(canvas);
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
    expect(() => releaseCanvas(null)).not.toThrow();
    expect(() => releaseCanvas(undefined)).not.toThrow();
    const readOnly = Object.freeze({ width: 10, height: 10 }) as unknown as CanvasLike;
    expect(() => releaseCanvas(readOnly)).not.toThrow();
  });

  it('caches the 100 MP desktop cap when a 4097 × 4097 canvas holds a drawn pixel, releasing the probe', () => {
    const created: { width: number; height: number }[] = [];
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        constructor(
          public width: number,
          public height: number,
        ) {
          created.push(this);
        }
        getContext() {
          let drawn = false;
          return {
            fillStyle: '',
            fillRect: () => {
              drawn = true;
            },
            getImageData: () => ({
              data: new Uint8ClampedArray([0, 0, 0, drawn ? 255 : 0]),
            }),
          };
        }
      },
    );
    resetCanvasPixels();
    expect(maxCanvasPixels()).toBe(LARGE_CANVAS_PIXELS);
    expect(maxCanvasPixels()).toBe(LARGE_CANVAS_PIXELS);
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ width: 0, height: 0 });
  });

  it('caps at 16.7 MP when the 4097 × 4097 probe reads back blank (iOS Safari) and enforces it in renderScaled', () => {
    const created: { width: number; height: number }[] = [];
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        constructor(
          public width: number,
          public height: number,
        ) {
          created.push(this);
        }
        getContext() {
          return {
            fillStyle: '',
            fillRect: () => undefined,
            getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, 0]) }),
            getTransform: () => ({ a: 1, b: 0, c: 0, d: 1 }),
            drawImage: () => undefined,
          };
        }
      },
    );
    resetCanvasPixels();
    expect(maxCanvasPixels()).toBe(SMALL_CANVAS_PIXELS);
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ width: 0, height: 0 });

    const fakeSource = { width: 5000, height: 4000 } as unknown as CanvasImageSource;
    expect(() => renderScaled(fakeSource, 5000, 4000)).toThrow(ToolError);
    // No 5000 × 4000 canvas was allocated past the probe.
    expect(created).toHaveLength(1);
    // A canvas within the 4096 × 4096 budget still renders cleanly.
    const ok = renderScaled(fakeSource, 4096, 4096);
    expect([ok.width, ok.height]).toEqual([4096, 4096]);
  });
});

describe('createOrientedBitmap', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    resetOrientedBitmapSupport();
  });

  it('falls back to 1-arg createImageBitmap on TypeError and memoizes the fallback', async () => {
    const first = { width: 10, height: 20, close: vi.fn() } as unknown as ImageBitmap;
    const second = { width: 30, height: 40, close: vi.fn() } as unknown as ImageBitmap;
    const createBitmap = vi.fn(async (_blob: Blob, options?: ImageBitmapOptions) => {
      if (options?.imageOrientation === 'from-image') {
        throw new TypeError("Type error: 'from-image' is not a valid enum value");
      }
      return createBitmap.mock.calls.length <= 2 ? first : second;
    });
    vi.stubGlobal('createImageBitmap', createBitmap);

    const blobA = new Blob(['a'], { type: 'image/jpeg' });
    const blobB = new Blob(['b'], { type: 'image/jpeg' });

    await expect(createOrientedBitmap(blobA)).resolves.toBe(first);
    expect(createBitmap).toHaveBeenCalledTimes(2);
    expect(createBitmap).toHaveBeenNthCalledWith(1, blobA, { imageOrientation: 'from-image' });
    expect(createBitmap).toHaveBeenNthCalledWith(2, blobA);

    // Subsequent calls skip the 2-arg call entirely.
    await expect(createOrientedBitmap(blobB)).resolves.toBe(second);
    expect(createBitmap).toHaveBeenCalledTimes(3);
    expect(createBitmap).toHaveBeenNthCalledWith(3, blobB);
  });

  it('propagates non-TypeError errors immediately without retrying or memoizing fallback', async () => {
    const corrupt = new DOMException('The source image could not be decoded.', 'EncodingError');
    const createBitmap = vi.fn(async () => {
      throw corrupt;
    });
    vi.stubGlobal('createImageBitmap', createBitmap);

    const blob = new Blob(['bad'], { type: 'image/png' });
    await expect(createOrientedBitmap(blob)).rejects.toBe(corrupt);
    expect(createBitmap).toHaveBeenCalledTimes(1);
    expect(createBitmap).toHaveBeenCalledWith(blob, { imageOrientation: 'from-image' });

    // decodeImage wraps the error in a ToolError with the original cause.
    await expect(decodeImage(blob)).rejects.toThrow(ToolError);
    expect(createBitmap).toHaveBeenCalledTimes(2);
    expect(createBitmap).toHaveBeenNthCalledWith(2, blob, { imageOrientation: 'from-image' });
  });

  it('resets support detection automatically when globalThis.createImageBitmap changes', async () => {
    const bitmapA = { width: 4, height: 4, close: vi.fn() } as unknown as ImageBitmap;
    const bitmapB = { width: 8, height: 8, close: vi.fn() } as unknown as ImageBitmap;
    const safariMock = vi.fn(async (_blob: Blob, options?: ImageBitmapOptions) => {
      if (options) throw new TypeError('unsupported option');
      return bitmapA;
    });
    const modernMock = vi.fn(async () => bitmapB);

    const blob = new Blob(['img'], { type: 'image/png' });

    vi.stubGlobal('createImageBitmap', safariMock);
    await expect(createOrientedBitmap(blob)).resolves.toBe(bitmapA);
    expect(safariMock).toHaveBeenCalledTimes(2);

    // Replacing globalThis.createImageBitmap resets the cached capability check.
    vi.stubGlobal('createImageBitmap', modernMock);
    await expect(createOrientedBitmap(blob)).resolves.toBe(bitmapB);
    expect(modernMock).toHaveBeenCalledTimes(1);
    expect(modernMock).toHaveBeenCalledWith(blob, { imageOrientation: 'from-image' });
  });
});

describe('canvasToBlob', () => {
  it('rejects empty 0-byte blobs and null results with ToolError', async () => {
    const emptyOffscreen = {
      width: 10,
      height: 10,
      convertToBlob: async () => new Blob([], { type: 'image/png' }),
    } as unknown as CanvasLike;
    await expect(canvasToBlob(emptyOffscreen, 'image/png')).rejects.toThrow(ToolError);

    const emptyHtml = {
      width: 10,
      height: 10,
      toBlob: (cb: BlobCallback) => cb(new Blob([], { type: 'image/png' })),
    } as unknown as CanvasLike;
    await expect(canvasToBlob(emptyHtml, 'image/png')).rejects.toThrow(ToolError);

    const nullHtml = {
      width: 10,
      height: 10,
      toBlob: (cb: BlobCallback) => cb(null),
    } as unknown as CanvasLike;
    await expect(canvasToBlob(nullHtml, 'image/png')).rejects.toThrow(ToolError);

    const ok = {
      width: 10,
      height: 10,
      convertToBlob: async () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }),
    } as unknown as CanvasLike;
    await expect(canvasToBlob(ok, 'image/png')).resolves.toHaveProperty('size', 3);
  });
});
