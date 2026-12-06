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
