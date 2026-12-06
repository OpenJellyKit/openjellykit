// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERROR_REPORTS_STATE } from './error-reports-setting';
import { pageNavigation } from './load-failure';
import { offlineStore } from './offline-client';
import { createToolHost } from './tool-host';

/*
 * When a tool's code is mounted. A tool not loaded yet waits for the route to
 * commit (its placeholder first), so a navigation never holds for its code; a
 * tool already loaded has nothing to wait for and is there in the first commit.
 */

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
let container: HTMLElement;

function toolModule(name: string) {
  return { default: () => createElement('p', { 'data-name': name }, name) };
}

function host() {
  const loads = { alpha: vi.fn(), beta: vi.fn() };
  const Host = createToolHost('test', {
    alpha: () => {
      loads.alpha();
      return Promise.resolve(toolModule('alpha'));
    },
    beta: () => {
      loads.beta();
      return Promise.resolve(toolModule('beta'));
    },
  });
  return { Host, loads };
}

function chunkError(message = 'Failed to load chunk /_next/static/chunks/stale.js') {
  const error = new Error(message);
  error.name = 'ChunkLoadError';
  return error;
}

const shown = () => container.querySelector('[data-name]')?.getAttribute('data-name') ?? null;
const placeholder = () => container.querySelector('[data-tool-loading]') !== null;
const ready = () => container.querySelector('[data-tool-ready]') !== null;

async function settle() {
  await act(async () => {
    for (let turn = 0; turn < 6; turn += 1) await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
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

describe('the tool host', () => {
  it('shows the placeholder first, then the tool once the route has committed', async () => {
    const { Host, loads } = host();
    act(() => root.render(createElement(Host, { slug: 'alpha' })));
    expect(placeholder()).toBe(true);
    expect(loads.alpha).not.toHaveBeenCalled();
    await settle();
    expect(shown()).toBe('alpha');
    expect(ready()).toBe(true);
    expect(placeholder()).toBe(false);
    expect(loads.alpha).toHaveBeenCalledTimes(1);
  });

  it('shows a tool whose code has arrived in the first commit, with no placeholder', async () => {
    const { Host, loads } = host();
    act(() => root.render(createElement(Host, { slug: 'alpha' })));
    await settle();
    act(() => root.render(createElement('div', null)));
    expect(shown()).toBe(null);

    // Coming back to it: a new mount, as a navigation back to the page makes.
    act(() => root.render(createElement(Host, { slug: 'alpha' })));
    expect(placeholder()).toBe(false);
    expect(shown()).toBe('alpha');
    expect(ready()).toBe(true);
    expect(loads.alpha).toHaveBeenCalledTimes(1);
  });

  it('never shows the tool it was moving away from', async () => {
    const { Host, loads } = host();
    act(() => root.render(createElement(Host, { slug: 'alpha' })));
    // Moved on before the first tool was mounted: its deferred mount is dropped.
    act(() => root.render(createElement(Host, { slug: 'beta' })));
    expect(placeholder()).toBe(true);
    await settle();
    expect(shown()).toBe('beta');
    expect(loads.alpha).not.toHaveBeenCalled();
    expect(loads.beta).toHaveBeenCalledTimes(1);
  });

  it('does nothing after it has left the page', async () => {
    const errors = vi.spyOn(console, 'error');
    const { Host, loads } = host();
    act(() => root.render(createElement(Host, { slug: 'alpha' })));
    act(() => root.render(createElement('div', null)));
    await settle();
    expect(loads.alpha).not.toHaveBeenCalled();
    expect(errors).not.toHaveBeenCalled();
  });

  it('says so for a slug it does not know', () => {
    const { Host } = host();
    act(() => root.render(createElement(Host, { slug: 'gamma' })));
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('recovers cleanly across retry and a subsequent unmount/remount after a loader failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let calls = 0;
    const Host = createToolHost('test', {
      flaky: () => {
        calls += 1;
        if (calls === 1) return Promise.reject(new Error('ChunkLoadError'));
        return Promise.resolve(toolModule('flaky'));
      },
    });

    act(() => root.render(createElement(Host, { slug: 'flaky' })));
    await settle();
    expect(container.querySelector('[data-tool-error]')).not.toBeNull();
    expect(shown()).toBe(null);

    const retry = container.querySelector<HTMLButtonElement>('[data-tool-error] button');
    expect(retry).not.toBeNull();
    act(() => {
      retry!.click();
    });
    await settle();
    expect(container.querySelector('[data-tool-error]')).toBeNull();
    expect(shown()).toBe('flaky');
    expect(ready()).toBe(true);
    expect(calls).toBe(2);

    // Navigating away and back starts a fresh ToolHost mount (attempt resets to 0).
    // The recovered module must render immediately instead of resurrecting attempt #0's failure.
    act(() => root.render(createElement('div', null)));
    act(() => root.render(createElement(Host, { slug: 'flaky' })));
    expect(container.querySelector('[data-tool-error]')).toBeNull();
    expect(placeholder()).toBe(false);
    expect(shown()).toBe('flaky');
    expect(ready()).toBe(true);
    expect(calls).toBe(2);
  });

  it('auto-reloads once on an online ChunkLoadError, renders ToolSkeleton, and sends zero reports', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    const reload = vi.spyOn(pageNavigation, 'reload').mockImplementation(() => undefined);
    const report = vi.fn();
    (window as unknown as Record<string, unknown>)[ERROR_REPORTS_STATE] = { report };

    const Host = createToolHost('test', {
      stale: () => Promise.reject(chunkError()),
    });

    act(() => root.render(createElement(Host, { slug: 'stale' })));
    await settle();

    expect(reload).toHaveBeenCalledTimes(1);
    expect(placeholder()).toBe(true);
    expect(container.querySelector('[data-tool-error]')).toBeNull();
    expect(report).not.toHaveBeenCalled();
  });

  it('shows reload UI and reports when a ChunkLoadError repeats within 60s while online and not stale', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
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

    const Host = createToolHost('test', {
      broken: () => Promise.reject(chunkError()),
    });

    // First failure triggers the one-shot reload.
    act(() => root.render(createElement(Host, { slug: 'broken' })));
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(report).not.toHaveBeenCalled();

    // Unmount and remount on the same path within 60s: no second auto-reload,
    // shows the reload notice, and reports the persistent failure.
    act(() => root.render(createElement('div', null)));
    act(() => root.render(createElement(Host, { slug: 'broken' })));
    await settle();

    expect(reload).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-tool-error]')).not.toBeNull();
    expect(report).toHaveBeenCalledTimes(1);

    const buttons = [...container.querySelectorAll<HTMLButtonElement>('[data-tool-error] button')];
    expect(buttons.map((b) => b.textContent)).toEqual(['Reload page', 'Try again']);
    act(() => buttons[0]!.click());
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('suppresses error reports for ChunkLoadError when offline or when a stale deploy is already known', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const reload = vi.spyOn(pageNavigation, 'reload').mockImplementation(() => undefined);
    const report = vi.fn();
    (window as unknown as Record<string, unknown>)[ERROR_REPORTS_STATE] = { report };

    // Case 1: offline — no auto-reload, no report, button says Try again and calls onRetry.
    const onlineSpy = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    vi.spyOn(offlineStore, 'get').mockReturnValue({
      online: false,
      stale: false,
      statuses: {},
      revision: 0,
    });
    let attempts = 0;
    const OfflineHost = createToolHost('test', {
      offlineTool: () => {
        attempts += 1;
        return attempts === 1
          ? Promise.reject(chunkError())
          : Promise.resolve(toolModule('offlineTool'));
      },
    });
    act(() => root.render(createElement(OfflineHost, { slug: 'offlineTool' })));
    await settle();
    expect(reload).not.toHaveBeenCalled();
    expect(report).not.toHaveBeenCalled();
    const retryButton = container.querySelector<HTMLButtonElement>('[data-tool-error] button');
    expect(retryButton?.textContent).toBe('Try again');
    act(() => retryButton!.click());
    await settle();
    expect(shown()).toBe('offlineTool');

    // Case 2: online + stale deploy already known, after one reload — no report, button reloads.
    onlineSpy.mockReturnValue(true);
    vi.spyOn(offlineStore, 'get').mockReturnValue({
      online: true,
      stale: true,
      statuses: {},
      revision: 0,
    });
    const StaleHost = createToolHost('test', {
      staleTool: () => Promise.reject(chunkError()),
    });
    act(() => root.render(createElement(StaleHost, { slug: 'staleTool' })));
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);

    act(() => root.render(createElement('div', null)));
    act(() => root.render(createElement(StaleHost, { slug: 'staleTool' })));
    await settle();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(report).not.toHaveBeenCalled();
    const reloadButton = container.querySelector<HTMLButtonElement>('[data-tool-error] button');
    expect(reloadButton?.textContent).toBe('Reload page');
  });
});
