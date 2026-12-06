// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERROR_REPORTS_STATE } from '@/site/error-reports-setting';
import { pageNavigation } from '@/site/load-failure';
import { offlineStore } from '@/site/offline-client';
import RouteError from './error';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
let container: HTMLElement;

function chunkError(message = 'Failed to load chunk /_next/static/chunks/route.js') {
  const error = new Error(message);
  error.name = 'ChunkLoadError';
  return error;
}

async function flush() {
  await act(async () => {
    for (let turn = 0; turn < 4; turn += 1) await Promise.resolve();
  });
}

beforeEach(() => {
  window.sessionStorage.clear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  window.sessionStorage.clear();
  delete (window as unknown as Record<string, unknown>)[ERROR_REPORTS_STATE];
  vi.restoreAllMocks();
});

describe('RouteError (src/app/error.tsx)', () => {
  it('auto-reloads once on an online ChunkLoadError, renders placeholder, and does not report', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    const reload = vi.spyOn(pageNavigation, 'reload').mockImplementation(() => undefined);
    const report = vi.fn();
    (window as unknown as Record<string, unknown>)[ERROR_REPORTS_STATE] = { report };

    act(() => root.render(createElement(RouteError, { error: chunkError(), reset: vi.fn() })));
    await flush();

    expect(reload).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-route-reloading]')).not.toBeNull();
    expect(container.querySelector('[data-route-error]')).toBeNull();
    expect(report).not.toHaveBeenCalled();
  });

  it('shows reload UI and reports when a ChunkLoadError repeats within 60s while online and not stale', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    vi.spyOn(offlineStore, 'get').mockReturnValue({
      online: true,
      stale: false,
      statuses: {},
      revision: 0,
    });
    const reload = vi.spyOn(pageNavigation, 'reload').mockImplementation(() => undefined);
    const report = vi.fn();
    (window as unknown as Record<string, unknown>)[ERROR_REPORTS_STATE] = { report };

    act(() => root.render(createElement(RouteError, { error: chunkError(), reset: vi.fn() })));
    await flush();
    expect(reload).toHaveBeenCalledTimes(1);

    act(() => root.render(createElement('div')));
    act(() => root.render(createElement(RouteError, { error: chunkError(), reset: vi.fn() })));
    await flush();

    expect(reload).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-route-error]')).not.toBeNull();
    expect(report).toHaveBeenCalledTimes(1);

    const button = container.querySelector<HTMLButtonElement>('[data-route-error] button');
    expect(button?.textContent).toBe('Reload page');
    act(() => button!.click());
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('suppresses reporting and offers Try again when offline on ChunkLoadError', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    vi.spyOn(offlineStore, 'get').mockReturnValue({
      online: false,
      stale: false,
      statuses: {},
      revision: 0,
    });
    const reload = vi.spyOn(pageNavigation, 'reload').mockImplementation(() => undefined);
    const report = vi.fn();
    const reset = vi.fn();
    (window as unknown as Record<string, unknown>)[ERROR_REPORTS_STATE] = { report };

    act(() => root.render(createElement(RouteError, { error: chunkError(), reset })));
    await flush();

    expect(reload).not.toHaveBeenCalled();
    expect(report).not.toHaveBeenCalled();
    const button = container.querySelector<HTMLButtonElement>('[data-route-error] button');
    expect(button?.textContent).toBe('Try again');
    act(() => button!.click());
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it('reports non-load route errors and offers both Reload page and Try again', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    const reload = vi.spyOn(pageNavigation, 'reload').mockImplementation(() => undefined);
    const report = vi.fn();
    const reset = vi.fn();
    (window as unknown as Record<string, unknown>)[ERROR_REPORTS_STATE] = { report };

    const domError = new DOMException(
      "Failed to execute 'insertBefore' on 'Node': The node before which the new node is to be inserted is not a child of this node.",
      'NotFoundError',
    );
    act(() => root.render(createElement(RouteError, { error: domError, reset })));
    await flush();

    expect(reload).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith(domError);
    const buttons = [...container.querySelectorAll<HTMLButtonElement>('[data-route-error] button')];
    expect(buttons.map((button) => button.textContent)).toEqual(['Reload page', 'Try again']);
    act(() => buttons[0]!.click());
    expect(reload).toHaveBeenCalledTimes(1);
    act(() => buttons[1]!.click());
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
