// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileFacts } from '@/lib/file-facts';
import type { SetItem } from './file-set';

const items: SetItem[] = [];
const reported = new Map<string, FileFacts | 'unreadable'>();

vi.mock('./file-set', () => ({
  fileSetStore: { get: () => ({ items }) },
  setFacts: (batch: ReadonlyMap<string, FileFacts | 'unreadable'>) => {
    for (const [id, facts] of batch) reported.set(id, facts);
  },
}));
vi.mock('@/lib/file-kinds', () => ({ kindById: () => undefined }));
vi.mock('@/lib/file-facts', () => ({
  readFacts: async (): Promise<FileFacts> =>
    ({ kind: 'text/plain', signals: [], summary: [] }) as unknown as FileFacts,
  withMediaProbe: (facts: FileFacts) => facts,
  withSignal: (facts: FileFacts) => facts,
}));

const COUNT = 24;

async function readAll(): Promise<void> {
  const { readPendingFacts } = await import('./file-facts-queue');
  for (let index = 0; index < COUNT; index += 1) {
    items.push({ id: `f${index}`, file: new File(['x'], `f${index}.txt`), facts: null });
  }
  readPendingFacts();
  await vi.waitFor(() => expect(reported.size).toBe(COUNT), { timeout: 4000, interval: 20 });
}

let visibility: DocumentVisibilityState = 'visible';

beforeEach(() => {
  vi.resetModules();
  items.length = 0;
  reported.clear();
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  // Every reading of the clock is 5 ms on, so each slice ends after a file or two.
  let clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => (clock += 5));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('reading many files', () => {
  it('waits for each real frame between slices, even when a frame is slow', async () => {
    const cancel = vi.fn();
    let pending: FrameRequestCallback | null = null;
    const frames = vi.fn((draw: FrameRequestCallback) => {
      pending = draw;
      return frames.mock.calls.length;
    });
    vi.stubGlobal('requestAnimationFrame', frames);
    vi.stubGlobal('cancelAnimationFrame', cancel);

    const { readPendingFacts } = await import('./file-facts-queue');
    for (let index = 0; index < COUNT; index += 1) {
      items.push({ id: `f${index}`, file: new File(['x'], `f${index}.txt`), facts: null });
    }
    readPendingFacts();

    // Even after 120 ms with no frame drawn, the queue waits for the real frame
    // instead of cancelling it and starving the compositor.
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(frames).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
    expect(reported.size).toBeLessThan(COUNT);

    // Once frames arrive, every slice advances until all files are reported.
    while (reported.size < COUNT && pending) {
      const draw = pending as FrameRequestCallback;
      pending = null;
      draw(0);
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
    expect(reported.size).toBe(COUNT);
    expect(frames.mock.calls.length).toBeGreaterThan(1);
    expect(cancel).not.toHaveBeenCalled();
  });

  it('keeps reading when the tab is hidden while it waits for a frame', async () => {
    const cancel = vi.fn();
    // A hidden tab draws no frames: the one asked for never comes, and
    // visibilitychange ends the wait immediately.
    const frames = vi.fn(() => {
      queueMicrotask(() => {
        visibility = 'hidden';
        document.dispatchEvent(new Event('visibilitychange'));
      });
      return 1;
    });
    vi.stubGlobal('requestAnimationFrame', frames);
    vi.stubGlobal('cancelAnimationFrame', cancel);
    await readAll();
    expect(frames).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledWith(1);
  });

  it('leaves no visibility listener behind, whether a frame or the tab being hidden ends the wait', async () => {
    const listening = new Set<EventListenerOrEventListenerObject>();
    const add = document.addEventListener.bind(document);
    const remove = document.removeEventListener.bind(document);
    vi.spyOn(document, 'addEventListener').mockImplementation((type, listener, options) => {
      if (type === 'visibilitychange' && listener) listening.add(listener);
      add(type, listener, options);
    });
    vi.spyOn(document, 'removeEventListener').mockImplementation((type, listener, options) => {
      if (type === 'visibilitychange' && listener) listening.delete(listener);
      remove(type, listener, options);
    });
    let calls = 0;
    // Frames come for a while, then the tab is hidden with one still asked for.
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((draw: FrameRequestCallback) => {
        calls += 1;
        if (calls < 4) setTimeout(() => draw(0), 1);
        else {
          queueMicrotask(() => {
            visibility = 'hidden';
            document.dispatchEvent(new Event('visibilitychange'));
          });
        }
        return calls;
      }),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    await readAll();
    expect(calls).toBe(4);
    expect(listening.size).toBe(0);
  });

  it('reads on in a hidden tab without asking for frames', async () => {
    visibility = 'hidden';
    const frames = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', frames);
    await readAll();
    expect(frames).not.toHaveBeenCalled();
  });
});
