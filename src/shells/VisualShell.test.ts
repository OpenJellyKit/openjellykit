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

describe('VisualShell canvas lifecycle and abort plumbing', () => {
  function stub2dContext() {
    const context = {
      setTransform: vi.fn(),
      clearRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context);
    return context;
  }

  async function flushFrame() {
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
      for (let turn = 0; turn < 4; turn += 1) await new Promise((resolve) => setTimeout(resolve));
    });
  }

  it('releases the canvas on unmount and when returning to waitingForSource', async () => {
    stub2dContext();
    const bitmap = fakeBitmap(320, 240);
    const decode = vi.fn(async () => bitmap);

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

    pickFile('photo.png');
    await settle();
    await flushFrame();
    const firstCanvas = container.querySelector('canvas')!;
    expect(firstCanvas).not.toBeNull();
    expect(firstCanvas.width).toBe(320);
    expect(firstCanvas.height).toBe(240);

    // Removing the image transitions waitingForSource back to true and releases the canvas.
    const removeButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove image"]',
    );
    expect(removeButton).not.toBeNull();
    act(() => removeButton!.click());
    await settle();
    expect(firstCanvas.width).toBe(0);
    expect(firstCanvas.height).toBe(0);

    // Load again and unmount: canvas is released on unmount too.
    pickFile('photo2.png');
    await settle();
    await flushFrame();
    const secondCanvas = container.querySelector('canvas')!;
    expect(secondCanvas.width).toBe(320);
    expect(secondCanvas.height).toBe(240);

    act(() => root.unmount());
    root = createRoot(container);
    expect(secondCanvas.width).toBe(0);
    expect(secondCanvas.height).toBe(0);
  });

  it('caps oversized DOM canvas to 1x1 before draw validates and releases it on failure', async () => {
    stub2dContext();
    const seenSizes: Array<{ width: number; height: number; domW: number; domH: number }> = [];
    const { ToolError } = await import('@/lib/errors');

    act(() =>
      root.render(
        createElement(VisualShell, {
          fields: {},
          persist: 'none',
          canvas: {
            size: () => ({ width: 20_000, height: 10_000 }),
            draw: (_ctx, _values, env) => {
              const el = container.querySelector('canvas')!;
              seenSizes.push({
                width: env.width,
                height: env.height,
                domW: el.width,
                domH: el.height,
              });
              throw new ToolError('Too big to draw');
            },
          },
        }),
      ),
    );
    await flushFrame();

    expect(seenSizes).toEqual([{ width: 20_000, height: 10_000, domW: 1, domH: 1 }]);
    const canvas = container.querySelector('canvas')!;
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
    expect(container.textContent).toContain('Too big to draw');
  });

  it('plumbs AbortSignal into canvas.draw, aborts on supersede/unmount, and ignores AbortError', async () => {
    stub2dContext();
    const { abortError } = await import('@/lib/errors');
    const signals: Array<AbortSignal | undefined> = [];
    const rejectors: Array<(err: unknown) => void> = [];

    const renderWith = (sizePx: number) => {
      act(() =>
        root.render(
          createElement(VisualShell, {
            fields: {},
            persist: 'none',
            canvas: {
              size: () => ({ width: sizePx, height: sizePx }),
              draw: (_ctx, _values, { signal }) => {
                signals.push(signal);
                return new Promise<void>((_resolve, reject) => {
                  rejectors.push(reject);
                });
              },
            },
          }),
        ),
      );
    };

    renderWith(100);
    await flushFrame();
    expect(signals[0]).toBeInstanceOf(AbortSignal);
    expect(signals[0]?.aborted).toBe(false);

    // Triggering a newer paint aborts the first paint's signal; its late AbortError is ignored.
    renderWith(120);
    await flushFrame();
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);
    rejectors[0]?.(abortError());
    await settle();
    expect(container.querySelector('[role="alert"]')).toBeNull();

    // An AbortError (Error with name === 'AbortError') from the active paint is also ignored.
    rejectors[1]?.(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    await settle();
    expect(container.querySelector('[role="alert"]')).toBeNull();

    // Unmounting aborts the active paint's signal.
    act(() => root.unmount());
    root = createRoot(container);
    expect(signals[1]?.aborted).toBe(true);
  });
});
