import { unzipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { zipFiles } from './download';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('zipFiles', () => {
  it('keeps every file when generated names would collide', async () => {
    const names = ['a.png', 'a.png', 'a (2).png'];
    const files = ['one', 'two', 'three'].map((text, index) => ({
      name: names[index] ?? '',
      blob: new Blob([text]),
    }));
    const zipped = await zipFiles(files);
    const entries = unzipSync(new Uint8Array(await zipped.arrayBuffer()));
    const contents = Object.values(entries).map((bytes) => new TextDecoder().decode(bytes));
    expect(Object.keys(entries)).toHaveLength(3);
    expect(contents.sort()).toEqual(['one', 'three', 'two']);
  });

  it('streams compressed and uncompressed files sequentially without spawning Workers', async () => {
    const workerSpy = vi.fn(() => {
      throw new Error('zipFiles must not spawn blob: Web Workers');
    });
    vi.stubGlobal('Worker', workerSpy);

    const events: string[] = [];
    const streamingBlob = (label: string, parts: Uint8Array[]) =>
      ({
        stream: () =>
          new ReadableStream<Uint8Array>({
            start() {
              events.push(`open:${label}`);
            },
            pull(controller) {
              const next = parts.shift();
              if (next) {
                events.push(`chunk:${label}`);
                controller.enqueue(next);
              } else {
                events.push(`close:${label}`);
                controller.close();
              }
            },
          }),
      }) as unknown as Blob;

    const repeatedText = new TextEncoder().encode('hello world '.repeat(200));
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
    const zipped = await zipFiles([
      {
        name: 'notes.txt',
        blob: streamingBlob('notes', [repeatedText.slice(0, 1000), repeatedText.slice(1000)]),
      },
      {
        name: 'photo.png',
        blob: streamingBlob('photo', [pngBytes.slice(0, 4), pngBytes.slice(4)]),
      },
      {
        name: 'empty.txt',
        blob: new Blob([]),
      },
    ]);

    expect(workerSpy).not.toHaveBeenCalled();
    expect(zipped.type).toBe('application/zip');
    // File 1 finishes streaming before file 2 is opened.
    expect(events).toEqual([
      'open:notes',
      'chunk:notes',
      'chunk:notes',
      'close:notes',
      'open:photo',
      'chunk:photo',
      'chunk:photo',
      'close:photo',
    ]);

    const raw = new Uint8Array(await zipped.arrayBuffer());
    const entries = unzipSync(raw);
    expect(Object.keys(entries).sort()).toEqual(['empty.txt', 'notes.txt', 'photo.png']);
    expect(entries['notes.txt']).toEqual(repeatedText);
    expect(entries['photo.png']).toEqual(pngBytes);
    expect(entries['empty.txt']).toEqual(new Uint8Array(0));
    // Repeated text was deflated, so the whole archive is much smaller than the raw text.
    expect(raw.byteLength).toBeLessThan(repeatedText.byteLength);
  });

  it('falls back to arrayBuffer when Blob.stream is unavailable and handles an empty list', async () => {
    const noStreamBlob = {
      arrayBuffer: async () => new TextEncoder().encode('fallback').buffer,
    } as unknown as Blob;
    const zipped = await zipFiles([{ name: 'plain.txt', blob: noStreamBlob }]);
    const entries = unzipSync(new Uint8Array(await zipped.arrayBuffer()));
    expect(new TextDecoder().decode(entries['plain.txt'])).toBe('fallback');

    const empty = await zipFiles([]);
    expect(Object.keys(unzipSync(new Uint8Array(await empty.arrayBuffer())))).toEqual([]);
  });

  it('aborts cleanly before start and mid-stream, cancelling the active reader', async () => {
    const before = new AbortController();
    before.abort();
    await expect(
      zipFiles([{ name: 'a.txt', blob: new Blob(['x']) }], { signal: before.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });

    const during = new AbortController();
    let cancelled = false;
    let reads = 0;
    const midStreamBlob = {
      stream: () =>
        new ReadableStream<Uint8Array>({
          pull(controller) {
            reads += 1;
            if (reads === 1) {
              controller.enqueue(new Uint8Array([1, 2, 3]));
              during.abort();
            } else {
              controller.enqueue(new Uint8Array([4, 5, 6]));
            }
          },
          cancel() {
            cancelled = true;
          },
        }),
    } as unknown as Blob;
    const untouched = vi.fn(async () => new ArrayBuffer(0));
    const secondBlob = { arrayBuffer: untouched } as unknown as Blob;

    await expect(
      zipFiles(
        [
          { name: 'first.txt', blob: midStreamBlob },
          { name: 'second.txt', blob: secondBlob },
        ],
        { signal: during.signal },
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(reads).toBe(1);
    expect(cancelled).toBe(true);
    expect(untouched).not.toHaveBeenCalled();
  });
});
