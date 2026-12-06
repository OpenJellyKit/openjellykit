// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VisualShell } from './VisualShell';

let root: Root;
let container: HTMLElement;

async function settle() {
  await act(async () => {
    for (let turn = 0; turn < 12; turn += 1) await new Promise((resolve) => setTimeout(resolve));
  });
}

function fakeBitmap(width: number, height: number) {
  return { width, height, close: vi.fn() } as unknown as ImageBitmap & {
    close: ReturnType<typeof vi.fn>;
  };
}

function pickFile(name: string) {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error('no file input');
  const file = new File(['1234'], name, { type: 'image/png' });
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  act(() => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe('VisualShell source decode lifecycle', () => {
  it('closes a superseded bitmap when a newer file finishes first', async () => {
    const resolvers: Array<(bitmap: ImageBitmap) => void> = [];
    const signals: Array<AbortSignal | undefined> = [];
    const decode = vi.fn(
      (_file: File, options?: { signal?: AbortSignal }) =>
        new Promise<ImageBitmap>((resolve) => {
          signals.push(options?.signal);
          resolvers.push(resolve);
        }),
    );

    act(() =>
      root.render(
        createElement(VisualShell, {
          fields: {},
          persist: 'none',
          source: { decode, title: 'Drop image' },
          canvas: {
            size: (_values, source) =>
              source ? { width: source.width, height: source.height } : { width: 1, height: 1 },
            draw: () => undefined,
          },
        }),
      ),
    );
    await settle();

    pickFile('first.heic');
    pickFile('second.png');
    await settle();

    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);

    const firstBitmap = fakeBitmap(400, 300);
    const secondBitmap = fakeBitmap(80, 60);
    resolvers[1]?.(secondBitmap);
    await settle();
    expect(container.textContent).toContain('second.png');

    // Slow first decode resolves late: must be closed immediately and must not replace second.png.
    resolvers[0]?.(firstBitmap);
    await settle();
    expect(firstBitmap.close).toHaveBeenCalledTimes(1);
    expect(secondBitmap.close).not.toHaveBeenCalled();
    expect(container.textContent).toContain('second.png');
  });

  it('aborts and closes a late-resolving bitmap when unmounted mid-decode', async () => {
    let resolveDecode: (bitmap: ImageBitmap) => void = () => undefined;
    let seenSignal: AbortSignal | undefined;
    const decode = vi.fn(
      (_file: File, options?: { signal?: AbortSignal }) =>
        new Promise<ImageBitmap>((resolve) => {
          seenSignal = options?.signal;
          resolveDecode = resolve;
        }),
    );

    act(() =>
      root.render(
        createElement(VisualShell, {
          fields: {},
          persist: 'none',
          source: { decode, title: 'Drop image' },
          canvas: {
            size: (_values, source) =>
              source ? { width: source.width, height: source.height } : { width: 1, height: 1 },
            draw: () => undefined,
          },
        }),
      ),
    );
    await settle();

    pickFile('slow.heic');
    await settle();
    expect(seenSignal?.aborted).toBe(false);

    act(() => root.unmount());
    root = createRoot(container);
    expect(seenSignal?.aborted).toBe(true);

    const lateBitmap = fakeBitmap(100, 100);
    resolveDecode(lateBitmap);
    await settle();
    expect(lateBitmap.close).toHaveBeenCalledTimes(1);
  });
});
