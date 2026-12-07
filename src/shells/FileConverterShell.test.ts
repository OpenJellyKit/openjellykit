// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToolError } from '@/lib/errors';
import { preloadResultBar } from '@/ui';
import { FileConverterShell, type FileConverterShellProps } from './FileConverterShell';

/*
 * Where keyboard focus goes when a run ends without a result to show: the
 * control that started it is gone (it became Cancel in the result bar), so
 * focus must land somewhere useful rather than on the page itself.
 */

let root: Root;
let container: HTMLElement;

async function settle() {
  await act(async () => {
    for (let turn = 0; turn < 20; turn += 1) await new Promise((resolve) => setTimeout(resolve));
  });
}

const buttons = () => [...container.querySelectorAll<HTMLButtonElement>('button')];
const button = (name: string) =>
  buttons().find((element) => (element.getAttribute('aria-label') ?? element.textContent) === name);

async function render(props: FileConverterShellProps) {
  act(() => root.render(createElement(FileConverterShell, props)));
  await settle();
}

async function addFiles(...names: string[]) {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error('no file input');
  const files = names.map((name) => new File(['1234'], name, { type: 'image/png' }));
  Object.defineProperty(input, 'files', { configurable: true, value: files });
  act(() => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await settle();
}

/** Starts the run from the keyboard's spot: the run button has focus. */
async function startFromKeyboard(name: string) {
  const run = button(name);
  if (!run) throw new Error(`no ${name} button`);
  run.focus();
  act(() => run.click());
  await settle();
}

beforeEach(async () => {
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
  preloadResultBar();
  await settle();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

/** A job that only ends when it is cancelled. */
function untilCancelled(_file: unknown, _options: unknown, context: { signal: AbortSignal }) {
  return new Promise<never>((_resolve, reject) => {
    context.signal.addEventListener('abort', () =>
      reject(new DOMException('Cancelled', 'AbortError')),
    );
  });
}

describe('focus after a run with nothing to show', () => {
  it('returns to the run button when every file is cancelled', async () => {
    await render({ convert: untilCancelled, actionLabel: 'Resize images' });
    await addFiles('a.png');
    await startFromKeyboard('Resize images');
    const cancel = button('Cancel');
    expect(document.activeElement).toBe(cancel);

    act(() => cancel?.click());
    await settle();
    expect(document.activeElement).toBe(button('Resize images'));
  });

  it('returns to the run button when every file fails', async () => {
    let fail: (error: unknown) => void = () => undefined;
    await render({
      convert: () => new Promise((_resolve, reject) => (fail = reject)),
      actionLabel: 'Resize images',
    });
    await addFiles('a.png');
    await startFromKeyboard('Resize images');
    expect(document.activeElement).toBe(button('Cancel'));

    act(() => fail(new ToolError('That is not a picture.')));
    await settle();
    expect(document.activeElement).toBe(button('Resize images'));
  });

  it('goes to Try again when a combined run fails', async () => {
    let fail: (error: unknown) => void = () => undefined;
    await render({
      mode: 'combine',
      combine: () => new Promise((_resolve, reject) => (fail = reject)),
      actionLabel: 'Merge PDFs',
    });
    await addFiles('a.png', 'b.png');
    await startFromKeyboard('Merge PDFs');
    expect(document.activeElement).toBe(button('Cancel'));

    act(() => fail(new ToolError('That file is not a PDF.')));
    await settle();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('not a PDF');
    expect(document.activeElement).toBe(button('Try again'));
  });

  it('leaves focus alone when the person had moved on', async () => {
    let fail: (error: unknown) => void = () => undefined;
    await render({
      convert: () => new Promise((_resolve, reject) => (fail = reject)),
      actionLabel: 'Resize images',
    });
    await addFiles('a.png');
    await startFromKeyboard('Resize images');
    const elsewhere = document.createElement('button');
    document.body.append(elsewhere);
    elsewhere.focus();
    act(() => fail(new ToolError('That is not a picture.')));
    await settle();
    expect(document.activeElement).toBe(elsewhere);
    elsewhere.remove();
  });
});

describe('lifecycle cleanup on unmount', () => {
  it('aborts an active conversion when unmounted', async () => {
    let seenSignal: AbortSignal | null = null;
    await render({
      convert: (_file, _options, context) => {
        seenSignal = context.signal;
        return new Promise<never>(() => undefined);
      },
      actionLabel: 'Resize images',
    });
    await addFiles('a.png');
    await startFromKeyboard('Resize images');
    expect(seenSignal).not.toBeNull();
    expect((seenSignal as unknown as AbortSignal).aborted).toBe(false);

    act(() => root.unmount());
    expect((seenSignal as unknown as AbortSignal).aborted).toBe(true);
    // Re-create root so afterEach unmount is a clean no-op.
    root = createRoot(container);
  });

  it('aborts an active combined run when unmounted', async () => {
    let seenSignal: AbortSignal | null = null;
    await render({
      mode: 'combine',
      combine: (_files, _options, context) => {
        seenSignal = context.signal;
        return new Promise<never>(() => undefined);
      },
      actionLabel: 'Merge PDFs',
    });
    await addFiles('a.png', 'b.png');
    await startFromKeyboard('Merge PDFs');
    expect(seenSignal).not.toBeNull();
    expect((seenSignal as unknown as AbortSignal).aborted).toBe(false);

    act(() => root.unmount());
    expect((seenSignal as unknown as AbortSignal).aborted).toBe(true);
    root = createRoot(container);
  });
});

describe('bounded describe queue and cancellation', () => {
  type Deferred = {
    file: string;
    signal: AbortSignal;
    resolve: (value: string | undefined) => void;
    reject: (reason?: unknown) => void;
  };

  function deferredDescriber() {
    const calls: Deferred[] = [];
    const describe = vi.fn(
      (file: File, options: { signal: AbortSignal }) =>
        new Promise<string | undefined>((resolve, reject) => {
          calls.push({ file: file.name, signal: options.signal, resolve, reject });
        }),
    );
    return { calls, describe };
  }

  it('bounds concurrency to 2 on desktop and drains queued items as slots free up', async () => {
    const { calls, describe } = deferredDescriber();
    await render({ convert: untilCancelled, describe, actionLabel: 'Convert' });

    await addFiles('a.png', 'b.png', 'c.png', 'd.png');
    expect(calls.map((c) => c.file)).toEqual(['a.png', 'b.png']);

    calls[0]?.resolve('10 × 10');
    await settle();
    expect(calls.map((c) => c.file)).toEqual(['a.png', 'b.png', 'c.png']);
    expect(container.textContent).toContain('10 × 10');

    calls[1]?.resolve('20 × 20');
    await settle();
    expect(calls.map((c) => c.file)).toEqual(['a.png', 'b.png', 'c.png', 'd.png']);

    calls[2]?.resolve('30 × 30');
    calls[3]?.resolve('40 × 40');
    await settle();
    expect(container.textContent).toContain('40 × 40');
  });

  it('bounds concurrency to 1 on coarse/mobile pointers', async () => {
    window.matchMedia = ((query: string) => ({
      matches: query === '(pointer: coarse)',
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;

    const { calls, describe } = deferredDescriber();
    await render({ convert: untilCancelled, describe, actionLabel: 'Convert' });

    await addFiles('a.png', 'b.png', 'c.png');
    expect(calls.map((c) => c.file)).toEqual(['a.png']);

    calls[0]?.resolve('first');
    await settle();
    expect(calls.map((c) => c.file)).toEqual(['a.png', 'b.png']);
    expect(container.textContent).toContain('first');
  });

  it('cancels active and queued describes on remove, ignores late resolutions, and advances queue', async () => {
    const { calls, describe } = deferredDescriber();
    await render({ convert: untilCancelled, describe, actionLabel: 'Convert' });

    await addFiles('a.png', 'b.png', 'c.png', 'd.png');
    expect(calls.map((c) => c.file)).toEqual(['a.png', 'b.png']);

    // Remove queued item c.png before it ever starts.
    act(() => button('Remove c.png')?.click());
    await settle();

    // Remove active item a.png: its signal aborts and d.png starts immediately without waiting.
    act(() => button('Remove a.png')?.click());
    await settle();
    expect(calls[0]?.signal.aborted).toBe(true);
    expect(calls.map((c) => c.file)).toEqual(['a.png', 'b.png', 'd.png']);

    // Late resolution from the aborted/removed item is ignored.
    calls[0]?.resolve('stale-a');
    calls[1]?.resolve('info-b');
    calls[2]?.resolve('info-d');
    await settle();
    expect(container.textContent).not.toContain('stale-a');
    expect(container.textContent).toContain('info-b');
    expect(container.textContent).toContain('info-d');
  });

  it('aborts active describes and drops pending queue on clear and on run', async () => {
    const first = deferredDescriber();
    await render({ convert: untilCancelled, describe: first.describe, actionLabel: 'Convert' });

    await addFiles('a.png', 'b.png', 'c.png');
    expect(first.calls).toHaveLength(2);

    act(() => button('Clear')?.click());
    await settle();
    expect(first.calls[0]?.signal.aborted).toBe(true);
    expect(first.calls[1]?.signal.aborted).toBe(true);
    // Resolve aborted tasks: queued c.png must never start.
    first.calls[0]?.resolve('late-a');
    first.calls[1]?.resolve('late-b');
    await settle();
    expect(first.calls).toHaveLength(2);

    // Re-add files and start run(): pending queue is cleared and active describes abort.
    await addFiles('x.png', 'y.png', 'z.png');
    expect(first.calls.map((c) => c.file)).toEqual(['a.png', 'b.png', 'x.png', 'y.png']);
    await startFromKeyboard('Convert');
    expect(first.calls[2]?.signal.aborted).toBe(true);
    expect(first.calls[3]?.signal.aborted).toBe(true);
    first.calls[2]?.resolve('late-x');
    first.calls[3]?.resolve('late-y');
    await settle();
    expect(first.calls).toHaveLength(4);
    expect(container.textContent).not.toContain('late-x');
    expect(container.textContent).not.toContain('late-y');
  });

  it('aborts active describes on unmount and remains StrictMode-safe', async () => {
    const { StrictMode } = await import('react');
    const { calls, describe } = deferredDescriber();
    act(() =>
      root.render(
        createElement(
          StrictMode,
          null,
          createElement(FileConverterShell, {
            convert: untilCancelled,
            describe,
            actionLabel: 'Convert',
          }),
        ),
      ),
    );
    await settle();

    await addFiles('a.png', 'b.png', 'c.png');
    expect(calls.map((c) => c.file)).toEqual(['a.png', 'b.png']);

    calls[0]?.resolve('strict-ok');
    await settle();
    expect(container.textContent).toContain('strict-ok');
    expect(calls.map((c) => c.file)).toEqual(['a.png', 'b.png', 'c.png']);

    act(() => root.unmount());
    expect(calls[1]?.signal.aborted).toBe(true);
    expect(calls[2]?.signal.aborted).toBe(true);
    calls[1]?.resolve('after-unmount');
    calls[2]?.resolve('after-unmount-2');
    await settle();
    root = createRoot(container);
  });
});
