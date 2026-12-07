import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchAsBlobUrl } from './urls';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('fetchAsBlobUrl', () => {
  it('streams chunks with progress and returns a blob URL', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2]));
        controller.enqueue(new Uint8Array([3, 4]));
        controller.close();
      },
    });
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(new Response(body, { status: 200, headers: { 'content-length': '4' } })),
    );
    const created: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      created.push(blob as Blob);
      return 'blob:test-wasm';
    });

    const progress: number[] = [];
    const url = await fetchAsBlobUrl('/vendor/test.wasm', 'application/wasm', (f) =>
      progress.push(f),
    );
    expect(url).toBe('blob:test-wasm');
    expect(progress).toEqual([0.5, 1, 1]);
    expect(created).toHaveLength(1);
    expect(created[0]!.size).toBe(4);
    expect(created[0]!.type).toBe('application/wasm');
  });

  it('cancels the response stream reader when aborted mid-download', async () => {
    const controller = new AbortController();
    let cancelled = false;
    let reads = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(streamController) {
        reads += 1;
        if (reads === 1) {
          streamController.enqueue(new Uint8Array([1, 2]));
          controller.abort(new DOMException('Cancelled', 'AbortError'));
          return;
        }
        streamController.enqueue(new Uint8Array([3, 4]));
      },
      cancel() {
        cancelled = true;
      },
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 200 })));

    await expect(
      fetchAsBlobUrl('/vendor/test.wasm', 'application/wasm', undefined, controller.signal),
    ).rejects.toThrow(/Cancelled|Aborted/);
    expect(cancelled).toBe(true);
  });

  it('cancels the reader when stream reading throws', async () => {
    const cancel = vi.fn().mockResolvedValue(undefined);
    const read = vi.fn().mockRejectedValue(new Error('network drop'));
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers(),
        body: { getReader: () => ({ read, cancel }) },
      }),
    );

    await expect(fetchAsBlobUrl('/vendor/test.wasm', 'application/wasm')).rejects.toThrow(
      'network drop',
    );
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
