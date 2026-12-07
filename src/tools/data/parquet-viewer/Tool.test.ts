// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { abortError, ToolError } from '@/lib/errors';
import type { ParquetSummary } from './logic';
import { s } from './strings';

/*
 * The worker client as `@/lib/worker` documents it: aborting one call stops the worker, and every
 * other call still in flight on that client is rejected as interrupted. Opening a file answers after
 * a moment, as a worker's reply does; a page of rows never does, as with a large row group still
 * being decoded.
 */
const signals: AbortSignal[] = [];

vi.mock('@/lib/worker', () => ({
  workerCallback: <T>(callback: T) => callback,
  createWorkerClient: () => {
    const inFlight = new Set<(error: Error) => void>();
    const summary: ParquetSummary = {
      rows: 1_000,
      columns: [{ name: 'id', type: 'INT64' }],
      readableColumns: 1,
      unreadable: null,
      readout: { summary: { tone: 'ok', text: 'opened' }, sections: [] },
    };
    const api = {
      open: () => new Promise<ParquetSummary>((resolve) => setTimeout(() => resolve(summary), 100)),
      page: () => new Promise<never>(() => {}),
      exportCsv: () => new Promise<never>(() => {}),
    };
    return {
      run<R>(call: (remote: typeof api) => Promise<R>, signal?: AbortSignal): Promise<R> {
        if (signal) signals.push(signal);
        return new Promise<R>((resolve, reject) => {
          const fail = (error: Error) => {
            inFlight.delete(fail);
            reject(error);
          };
          inFlight.add(fail);
          signal?.addEventListener('abort', () => {
            fail(abortError());
            for (const other of [...inFlight]) other(new ToolError('interrupted'));
          });
          call(api).then((value) => {
            inFlight.delete(fail);
            resolve(value);
          }, fail);
        });
      },
      terminate() {},
    };
  },
}));

let root: Root;
let container: HTMLElement;

beforeEach(() => {
  signals.length = 0;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

/** Polls inside act until predicate is true or timeout elapses. */
async function waitUntil(predicate: () => boolean, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await act(() => new Promise((resolve) => setTimeout(resolve, 25)));
  }
}

/** Clicks the sample button; the page renders before the worker has answered. */
async function loadSample(readingRows: () => Element | null) {
  const button = [...container.querySelectorAll('button')].find(
    (element) => element.textContent === s.loadSample,
  );
  if (!button) throw new Error('no sample button');
  await act(async () => {
    button.click();
    await Promise.resolve();
  });
  await waitUntil(() => readingRows() !== null);
}

it('opens a second file while a page of the first is still being read', async () => {
  const { default: ParquetViewer } = await import('./Tool');
  act(() => root.render(createElement(ParquetViewer)));
  const readingRows = () => container.querySelector(`[aria-label="${s.loadingRows}"]`);
  await loadSample(readingRows);
  expect(readingRows()).not.toBeNull();
  await loadSample(readingRows);
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(readingRows()).not.toBeNull();
});

it('aborts active export and page worker jobs on unmount', async () => {
  const { default: ParquetViewer } = await import('./Tool');
  act(() => root.render(createElement(ParquetViewer)));
  const readingRows = () => container.querySelector(`[aria-label="${s.loadingRows}"]`);
  await loadSample(readingRows);
  const exportButton = [...container.querySelectorAll('button')].find(
    (element) => element.textContent === s.exportCsv,
  );
  if (!exportButton) throw new Error('no export button');
  await act(async () => {
    exportButton.click();
    await Promise.resolve();
  });
  // Signals recorded: open, page, exportCsv.
  expect(signals.length).toBeGreaterThanOrEqual(3);
  const pageSignal = signals.at(-2)!;
  const exportSignal = signals.at(-1)!;
  expect(pageSignal.aborted).toBe(false);
  expect(exportSignal.aborted).toBe(false);

  act(() => root.unmount());
  expect(pageSignal.aborted).toBe(true);
  expect(exportSignal.aborted).toBe(true);
});
