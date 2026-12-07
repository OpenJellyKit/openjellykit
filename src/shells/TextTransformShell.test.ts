// @vitest-environment jsdom
import { act, createElement, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TextTransformShell } from './TextTransformShell';

let root: Root;
let container: HTMLElement;

async function settle() {
  await act(async () => {
    for (let turn = 0; turn < 12; turn += 1) await new Promise((resolve) => setTimeout(resolve));
  });
}

function deferredFile(name: string) {
  let resolve!: (text: string) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<string>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  const file = new File(['placeholder'], name, { type: 'text/plain' });
  Object.defineProperty(file, 'text', { configurable: true, value: () => promise });
  return { file, resolve, reject };
}

function pickFile(file: File) {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error('no file input');
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  act(() => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

function inputArea(): HTMLTextAreaElement {
  const area = container.querySelector<HTMLTextAreaElement>('textarea:not([readonly])');
  if (!area) throw new Error('no input textarea');
  return area;
}

function setTextareaValue(area: HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
  if (!setter) throw new Error('no value setter');
  act(() => {
    setter.call(area, value);
    area.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function buttonByLabel(label: string): HTMLButtonElement | undefined {
  return [...container.querySelectorAll<HTMLButtonElement>('button')].find(
    (element) => (element.getAttribute('aria-label') ?? element.textContent) === label,
  );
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

describe('TextTransformShell async file.text() races', () => {
  it('ignores a slow file read when superseded by a newer file read (resolve and reject)', async () => {
    act(() =>
      root.render(
        createElement(TextTransformShell, {
          transform: (value) => value.toUpperCase(),
          delayMs: 0,
        }),
      ),
    );
    await settle();

    const first = deferredFile('slow.txt');
    const second = deferredFile('fast.txt');
    pickFile(first.file);
    pickFile(second.file);

    second.resolve('newer content');
    await settle();
    expect(inputArea().value).toBe('newer content');

    first.resolve('stale content');
    await settle();
    expect(inputArea().value).toBe('newer content');

    // A slow failing read superseded by another read must not show a stale refusal.
    const failing = deferredFile('broken.txt');
    const third = deferredFile('good.txt');
    pickFile(failing.file);
    pickFile(third.file);

    third.resolve('good content');
    await settle();
    expect(inputArea().value).toBe('good content');

    failing.reject(new Error('disk error'));
    await settle();
    expect(inputArea().value).toBe('good content');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('ignores a slow file read after user typing, sample load, or clear', async () => {
    act(() =>
      root.render(
        createElement(TextTransformShell, {
          transform: (value) => value,
          sample: 'sample text',
          delayMs: 0,
        }),
      ),
    );
    await settle();

    // User types while file read is in flight.
    const whileTyping = deferredFile('slow-typing.txt');
    pickFile(whileTyping.file);
    setTextareaValue(inputArea(), 'typed by user');
    await settle();
    whileTyping.resolve('stale from file');
    await settle();
    expect(inputArea().value).toBe('typed by user');

    // User clicks Sample while file read is in flight.
    const whileSample = deferredFile('slow-sample.txt');
    pickFile(whileSample.file);
    const sampleButton = buttonByLabel('Load sample input');
    expect(sampleButton).toBeDefined();
    act(() => sampleButton!.click());
    await settle();
    expect(inputArea().value).toBe('sample text');
    whileSample.resolve('stale over sample');
    await settle();
    expect(inputArea().value).toBe('sample text');

    // User clicks Clear while file read is in flight.
    const whileClear = deferredFile('slow-clear.txt');
    pickFile(whileClear.file);
    const clearButton = buttonByLabel('Clear input');
    expect(clearButton).toBeDefined();
    act(() => clearButton!.click());
    await settle();
    expect(inputArea().value).toBe('');
    whileClear.resolve('stale over clear');
    await settle();
    expect(inputArea().value).toBe('');
  });

  it('remains StrictMode-safe and ignores late file reads after unmount', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    act(() =>
      root.render(
        createElement(
          StrictMode,
          null,
          createElement(TextTransformShell, {
            transform: (value) => value,
            delayMs: 0,
          }),
        ),
      ),
    );
    await settle();

    // After StrictMode double-mount, a normal file read still works.
    const ok = deferredFile('ok.txt');
    pickFile(ok.file);
    ok.resolve('strict mode works');
    await settle();
    expect(inputArea().value).toBe('strict mode works');

    // Unmounting mid-read ignores both late resolve and late reject cleanly.
    const lateResolve = deferredFile('late-resolve.txt');
    const lateReject = deferredFile('late-reject.txt');
    pickFile(lateResolve.file);
    pickFile(lateReject.file);
    act(() => root.unmount());
    root = createRoot(container);

    lateResolve.resolve('after unmount');
    lateReject.reject(new Error('disk error after unmount'));
    await settle();
    expect(consoleError).not.toHaveBeenCalled();
  });
});
