import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserCodec, browserCodecAvailable } from '.';

/*
 * Node has no canvas, so the browser's pieces are stood in for: what is
 * checked is what the codec asks of them (no colour management, JPEG at the
 * quality given, every canvas and bitmap released) and what it returns.
 */

type Calls = { bitmaps: unknown[][]; canvases: FakeCanvas[]; closed: number };

class FakeCanvas {
  width: number;
  height: number;
  drawn: unknown[] = [];
  put: ImageData | null = null;
  blobType = 'image/jpeg';
  converted: { type?: string; quality?: number } | null = null;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }
  getContext() {
    return {
      drawImage: (bitmap: unknown) => this.drawn.push(bitmap),
      getImageData: (x: number, y: number, width: number, height: number) => ({
        width,
        height,
        data: new Uint8ClampedArray(width * height * 4).fill(7),
      }),
      putImageData: (pixels: ImageData) => {
        this.put = pixels;
      },
    };
  }
  async convertToBlob(options: { type?: string; quality?: number }) {
    this.converted = options;
    return new Blob([new Uint8Array([0xff, 0xd8, 1, 2, 0xff, 0xd9])], { type: this.blobType });
  }
}

class FakeImageData {
  constructor(
    public data: Uint8ClampedArray,
    public width: number,
    public height: number,
  ) {}
}

function stubBrowser(options: { rejectOptions?: boolean; blobType?: string } = {}): Calls {
  const calls: Calls = { bitmaps: [], canvases: [], closed: 0 };
  vi.stubGlobal(
    'OffscreenCanvas',
    class extends FakeCanvas {
      constructor(width: number, height: number) {
        super(width, height);
        if (options.blobType) this.blobType = options.blobType;
        calls.canvases.push(this);
      }
    },
  );
  vi.stubGlobal('ImageData', FakeImageData);
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async (...args: unknown[]) => {
      calls.bitmaps.push(args);
      if (options.rejectOptions && args.length > 1) throw new TypeError('unknown option');
      return { width: 3, height: 2, close: () => (calls.closed += 1) };
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('browserCodec', () => {
  it('is available only where a worker can decode and encode JPEG', () => {
    expect(browserCodecAvailable()).toBe(false);
    stubBrowser();
    expect(browserCodecAvailable()).toBe(true);
    vi.stubGlobal('OffscreenCanvas', class {});
    expect(browserCodecAvailable()).toBe(false);
  });

  it('decodes without colour management, to RGBA, and releases what it used', async () => {
    const calls = stubBrowser();
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const image = await browserCodec.decodeJpeg(jpeg);
    expect(image.width).toBe(3);
    expect(image.height).toBe(2);
    expect(image.data).toHaveLength(3 * 2 * 4);
    const [blob, options] = calls.bitmaps[0] ?? [];
    expect(blob).toBeInstanceOf(Blob);
    expect((blob as Blob).type).toBe('image/jpeg');
    expect(options).toEqual({ colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    expect(calls.closed).toBe(1);
    expect(calls.canvases.every((canvas) => canvas.width * canvas.height <= 1)).toBe(true);
  });

  it('falls back to the default decode where the options are not understood', async () => {
    const calls = stubBrowser({ rejectOptions: true });
    const image = await browserCodec.decodeJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));
    expect(image.width).toBe(3);
    expect(calls.bitmaps).toHaveLength(2);
    expect(calls.bitmaps[1]).toHaveLength(1);
  });

  it('encodes JPEG at the quality asked, and releases the canvas', async () => {
    const calls = stubBrowser();
    const data = new Uint8ClampedArray(4 * 2 * 4).fill(200);
    const jpeg = await browserCodec.encodeJpeg({ width: 4, height: 2, data }, 0.6);
    expect([...jpeg]).toEqual([0xff, 0xd8, 1, 2, 0xff, 0xd9]);
    const [canvas] = calls.canvases;
    expect(canvas?.converted).toEqual({ type: 'image/jpeg', quality: 0.6 });
    expect(canvas?.put?.width).toBe(4);
    expect(canvas?.put?.data).not.toBe(data);
    expect(canvas && canvas.width * canvas.height).toBeLessThanOrEqual(1);
  });

  it('throws, so the engine leaves the image alone, when the browser will not write JPEG', async () => {
    stubBrowser({ blobType: 'image/png' });
    const data = new Uint8ClampedArray(4).fill(1);
    await expect(browserCodec.encodeJpeg({ width: 1, height: 1, data }, 0.5)).rejects.toThrow();
  });
});
