// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));
const HEADS: Record<string, number[]> = {
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  'image/jpeg': [0xff, 0xd8, 0xff, 0xe0],
  'image/webp': [...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBPVP8 ')],
};

/** The bytes a browser writes for `type`, or a PNG's where it cannot write that type. */
function bytesFor(type: string, writes: readonly string[]): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(48);
  bytes.set(HEADS[writes.includes(type) ? type : 'image/png'] ?? []);
  return bytes;
}

/**
 * Every canvas the page makes is this one. `dataUrls` is what toDataURL writes, `blobs` what
 * toBlob writes; PNG for anything else. `dataUrls: null` gives back no image at all.
 */
function fakeCanvases(
  blobs: readonly string[],
  {
    dataUrls = blobs,
    context = true,
  }: { dataUrls?: readonly string[] | null; context?: boolean } = {},
) {
  const calls = { canvases: 0, toDataURL: 0, toBlob: 0 };
  const create = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
    if (tag !== 'canvas') return create(tag);
    calls.canvases += 1;
    return {
      width: 0,
      height: 0,
      getContext: () => (context ? { fillRect() {} } : null),
      toDataURL: (type: string) => {
        calls.toDataURL += 1;
        if (!dataUrls) return 'data:,';
        return `data:image/x;base64,${btoa(String.fromCharCode(...bytesFor(type, dataUrls)))}`;
      },
      toBlob: (callback: (blob: Blob | null) => void, type: string) => {
        calls.toBlob += 1;
        callback(new Blob([bytesFor(type, blobs)]));
      },
    };
  }) as typeof document.createElement);
  return calls;
}

async function freshModule() {
  vi.resetModules();
  return import('./files-writable');
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the formats a canvas writes', () => {
  it('are guessed at once on a page, by their bytes, and then confirmed', async () => {
    const calls = fakeCanvases(['image/png', 'image/jpeg', 'image/webp']);
    const { knownWritableImageTypes, likelyWritableImageTypes, writableImageTypes } =
      await freshModule();
    expect(likelyWritableImageTypes()).toEqual(['image/jpeg', 'image/png', 'image/webp']);
    // A guess is not a finding: only the asynchronous probe's answer is known.
    expect(knownWritableImageTypes()).toBeNull();
    expect(await writableImageTypes()).toEqual(['image/jpeg', 'image/png', 'image/webp']);
    expect(calls.toBlob).toBe(4);
    expect(knownWritableImageTypes()).toEqual(['image/jpeg', 'image/png', 'image/webp']);
  });

  it('leave out a type the browser answers with a PNG', async () => {
    fakeCanvases(['image/png', 'image/jpeg']);
    const { likelyWritableImageTypes } = await freshModule();
    expect(likelyWritableImageTypes()).toEqual(['image/jpeg', 'image/png']);
  });

  it('follow the asynchronous probe where the two ways of writing disagree', async () => {
    // toDataURL writes WebP here, but the way the tools write (toBlob) does not.
    fakeCanvases(['image/png', 'image/jpeg'], {
      dataUrls: ['image/png', 'image/jpeg', 'image/webp'],
    });
    const { likelyWritableImageTypes, writableImageTypes } = await freshModule();
    expect(likelyWritableImageTypes()).toContain('image/webp');
    expect(await writableImageTypes()).toEqual(['image/jpeg', 'image/png']);
    expect(likelyWritableImageTypes()).toEqual(['image/jpeg', 'image/png']);
  });

  it('are not guessed when no image comes back, and are still found', async () => {
    fakeCanvases(['image/png', 'image/webp'], { dataUrls: null });
    const { likelyWritableImageTypes, writableImageTypes } = await freshModule();
    expect(likelyWritableImageTypes()).toBeNull();
    expect(await writableImageTypes()).toEqual(['image/png', 'image/webp']);
    expect(likelyWritableImageTypes()).toEqual(['image/png', 'image/webp']);
  });

  it('are not guessed where a canvas cannot draw, and the guess is tried once', async () => {
    const calls = fakeCanvases(['image/png'], { context: false });
    const { likelyWritableImageTypes } = await freshModule();
    expect(likelyWritableImageTypes()).toBeNull();
    expect(likelyWritableImageTypes()).toBeNull();
    expect(calls.canvases).toBe(1);
  });
});
