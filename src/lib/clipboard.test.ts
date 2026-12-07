import { afterEach, describe, expect, it, vi } from 'vitest';
import { canCopyImage, copyImage, copyImageFrom } from './clipboard';

/*
 * Copying an image, against stand-ins for how each browser's clipboard
 * behaves. The one that shapes the code is Safari: it refuses any copy that
 * does not start in the same turn as the tap, so the clipboard has to be
 * called before the image exists.
 */

type Item = { data: Record<string, Blob | Promise<Blob>> };

function stubClipboard(write: (items: Item[]) => Promise<void>) {
  class FakeClipboardItem {
    constructor(public data: Record<string, Blob | Promise<Blob>>) {}
  }
  vi.stubGlobal('ClipboardItem', FakeClipboardItem);
  vi.stubGlobal('navigator', { clipboard: { write } });
}

/** A canvas and decoder that turn any image into bytes marked as a PNG. */
function stubDrawing(size = { width: 4, height: 3 }) {
  const closed: string[] = [];
  const canvases: { width: number; height: number }[] = [];
  vi.stubGlobal('createImageBitmap', async (blob: Blob) => ({
    width: size.width,
    height: size.height,
    close: () => void closed.push(blob.type),
  }));
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      constructor(
        public width: number,
        public height: number,
      ) {
        canvases.push(this);
      }
      getContext() {
        return { drawImage: () => undefined };
      }
      async convertToBlob({ type }: { type: string }) {
        return new Blob([`${this.width}x${this.height}`], { type });
      }
    },
  );
  return { closed, canvases };
}

const png = new Blob(['png-bytes'], { type: 'image/png' });
const jpeg = new Blob(['jpeg-bytes'], { type: 'image/jpeg' });

afterEach(() => vi.unstubAllGlobals());

describe('copyImage', () => {
  it('calls the clipboard in the same turn as the tap, before the image is ready', async () => {
    const events: string[] = [];
    let item: Item | undefined;
    stubClipboard(async (items) => {
      events.push('write');
      item = items[0];
      await item?.data['image/png'];
    });
    const copying = copyImage(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      events.push('image ready');
      return png;
    });
    // Nothing has been awaited yet: Safari would still count this as the tap.
    expect(events).toEqual(['write']);
    expect(item?.data['image/png']).toBeInstanceOf(Promise);
    await expect(copying).resolves.toBe(true);
    expect(events).toEqual(['write', 'image ready']);
    expect(await item?.data['image/png']).toBe(png);
  });

  it('puts a PNG on the clipboard whatever format it was given', async () => {
    const { closed, canvases } = stubDrawing();
    let copied: Blob | undefined;
    stubClipboard(async (items) => {
      copied = await items[0]?.data['image/png'];
    });
    await expect(copyImage(jpeg)).resolves.toBe(true);
    expect(copied?.type).toBe('image/png');
    expect(await copied?.text()).toBe('4x3');
    // Both the decoded bitmap and the temporary canvas are released, not left for GC.
    expect(closed).toEqual(['image/jpeg']);
    expect(canvases.every((canvas) => canvas.width === 0 && canvas.height === 0)).toBe(true);
  });

  it('fails cleanly and closes the bitmap when the image exceeds maxCanvasPixels', async () => {
    const { closed, canvases } = stubDrawing({ width: 5000, height: 5000 });
    stubClipboard(async (items) => {
      await items[0]?.data['image/png'];
    });
    await expect(copyImage(jpeg)).resolves.toBe(false);
    expect(closed).toEqual(['image/jpeg']);
    // No 5000 × 5000 render canvas was allocated (any probe canvas was already released to 0 × 0).
    expect(canvases.every((canvas) => canvas.width === 0 && canvas.height === 0)).toBe(true);
  });

  it('retries with the image itself where a promise of it is not accepted', async () => {
    const seen: (Blob | Promise<Blob> | undefined)[] = [];
    stubClipboard(async (items) => {
      const value = items[0]?.data['image/png'];
      seen.push(value);
      if (value instanceof Promise) throw new TypeError('stand-in: Blob expected');
    });
    await expect(copyImage(png)).resolves.toBe(true);
    expect(seen).toHaveLength(2);
    expect(seen[1]).toBe(png);
  });

  it('resolves false when the browser refuses the copy', async () => {
    stubClipboard(async () => {
      throw new DOMException('stand-in', 'NotAllowedError');
    });
    await expect(copyImage(png)).resolves.toBe(false);
  });

  it('resolves false, without an unhandled rejection, when the image cannot be made', async () => {
    stubClipboard(async (items) => {
      await items[0]?.data['image/png'];
    });
    await expect(
      copyImage(async () => {
        throw new Error('stand-in: the canvas was lost');
      }),
    ).resolves.toBe(false);
    await expect(
      copyImage(() => {
        throw new Error('stand-in: thrown before any promise');
      }),
    ).resolves.toBe(false);
    // A picture the browser cannot decode.
    vi.stubGlobal('createImageBitmap', async () => {
      throw new DOMException('stand-in', 'InvalidStateError');
    });
    await expect(copyImage(jpeg)).resolves.toBe(false);
  });

  it('is not offered, and resolves false, where images cannot be copied', async () => {
    vi.stubGlobal('navigator', { clipboard: { write: async () => undefined } });
    vi.stubGlobal('ClipboardItem', undefined);
    expect(canCopyImage()).toBe(false);
    await expect(copyImage(png)).resolves.toBe(false);

    vi.stubGlobal('ClipboardItem', class {});
    vi.stubGlobal('navigator', {});
    expect(canCopyImage()).toBe(false);
    await expect(copyImage(png)).resolves.toBe(false);

    stubClipboard(async () => undefined);
    expect(canCopyImage()).toBe(true);
  });
});

class FakeItem {
  constructor(readonly items: Record<string, Blob | Promise<Blob>>) {}
}

function stubPromiseClipboard(write: (items: FakeItem[]) => Promise<void>) {
  vi.stubGlobal('ClipboardItem', FakeItem);
  vi.stubGlobal('navigator', { clipboard: { write: vi.fn(write) } });
  return (globalThis.navigator as unknown as { clipboard: { write: ReturnType<typeof vi.fn> } })
    .clipboard.write;
}

const madePng = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' });

describe('copyImageFrom', () => {
  it('starts the write before returning, with a promise of the image (Safari needs it in the click)', async () => {
    const write = stubPromiseClipboard(async () => undefined);
    let resolve: (blob: Blob) => void = () => undefined;
    const done = copyImageFrom(() => new Promise<Blob>((r) => (resolve = r)));
    // No await has happened yet: the write must already have been made.
    expect(write).toHaveBeenCalledTimes(1);
    const item = (write.mock.calls[0]?.[0] as FakeItem[])[0];
    expect(item?.items['image/png']).toBeInstanceOf(Promise);
    resolve(madePng);
    await expect(done).resolves.toBe(true);
  });

  it('writes the finished image where a browser takes only finished images', async () => {
    const write = stubPromiseClipboard(async ([item]) => {
      if (item?.items['image/png'] instanceof Promise) throw new TypeError('promise not supported');
    });
    await expect(copyImageFrom(async () => madePng)).resolves.toBe(true);
    expect(write).toHaveBeenCalledTimes(2);
    expect((write.mock.calls[1]?.[0] as FakeItem[])[0]?.items['image/png']).toBe(madePng);
  });

  it('reports failure, never throws, when the image cannot be made or written', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      stubPromiseClipboard(async (items) => {
        await items[0]?.items['image/png'];
      });
      await expect(
        copyImageFrom(() => Promise.reject(new Error('fingerprinting protection'))),
      ).resolves.toBe(false);
      await expect(
        copyImageFrom(() => {
          throw new Error('no canvas');
        }),
      ).resolves.toBe(false);
      stubPromiseClipboard(async () => {
        throw new DOMException('denied', 'NotAllowedError');
      });
      await expect(copyImageFrom(async () => madePng)).resolves.toBe(false);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });

  it('reports failure where the browser has no image clipboard', async () => {
    vi.stubGlobal('ClipboardItem', undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText: async () => undefined } });
    await expect(copyImageFrom(async () => madePng)).resolves.toBe(false);
  });
});
