// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Bar from './ResultBar';
import type { LazyResultBarProps } from './LazyResultBar';

/*
 * The result bar's code arrives on demand. These tests hold it back, let it
 * fail and let it through, to see what a person is left with in each case.
 */

type Arrival = { arrive: () => void; fail: () => void; asked: () => boolean };

/** Makes the next fetch of the bar's code wait until the test lets it end. */
function holdTheCode(): Arrival {
  let arrive!: () => void;
  let fail!: () => void;
  const gate = new Promise<void>((resolve, reject) => {
    arrive = resolve;
    fail = () => reject(new Error('stand-in: the connection dropped'));
  });
  let asked = false;
  vi.doMock('./ResultBar', async () => {
    asked = true;
    await gate;
    return await vi.importActual<typeof Bar>('./ResultBar');
  });
  return { arrive, fail, asked: () => asked };
}

let root: Root;
let container: HTMLElement;

async function mount(props: LazyResultBarProps, options: { preloaded?: boolean } = {}) {
  const { LazyResultBar, preloadResultBar } = await import('./LazyResultBar');
  // As a shell does when input arrives, before there is a result to show.
  if (options.preloaded ?? true) preloadResultBar();
  act(() => root.render(createElement(LazyResultBar, props)));
}

async function settle() {
  await act(async () => {
    for (let turn = 0; turn < 20; turn += 1) await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

const bar = () => container.querySelector<HTMLElement>('[data-result-bar]');

/** Waits for the page to reach a state: loading the real module takes a moment. */
async function until(reached: () => boolean) {
  for (let turn = 0; turn < 400 && !reached(); turn += 1) await settle();
  expect(reached()).toBe(true);
}
const output = { name: 'a.pdf', blob: new Blob(['x'], { type: 'application/pdf' }) };

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.resetModules();
  window.matchMedia = ((query: string) => ({
    matches: query.includes('max-width'),
  })) as typeof window.matchMedia;
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.doUnmock('./ResultBar');
  vi.restoreAllMocks();
});

describe('LazyResultBar', () => {
  it('shows nothing while the code is on its way, then the bar', async () => {
    const code = holdTheCode();
    await mount({ status: 'done', headline: 'Done', outputs: [output] });
    await settle();
    expect(container.innerHTML).toBe('');
    code.arrive();
    await until(() => bar() !== null);
    expect(bar()?.textContent).toContain('a.pdf');
  });

  it('has the bar at once when the code was fetched ahead', async () => {
    const code = holdTheCode();
    const { preloadResultBar } = await import('./LazyResultBar');
    preloadResultBar();
    code.arrive();
    // Importing it here too waits for the very fetch the preload started.
    await import('./ResultBar');
    await settle();
    await mount({ status: 'done', headline: 'Done', outputs: [output] });
    expect(bar()).not.toBeNull();
  });

  it('still brings a phone to a result that finished before the code arrived', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 2000,
      bottom: 2200,
    } as DOMRect);
    const code = holdTheCode();
    await mount({ status: 'working', headline: '' });
    await mount({ status: 'done', headline: 'Done', outputs: [output] });
    code.arrive();
    await until(() => bar() !== null);
    expect(window.scrollTo).toHaveBeenCalledOnce();
  });

  it('does not scroll to a result nobody ran for, however late the code is', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 2000,
      bottom: 2200,
    } as DOMRect);
    const code = holdTheCode();
    await mount({ status: 'done', headline: 'Done', text: { value: 'a', filename: 'a.txt' } });
    code.arrive();
    await until(() => bar() !== null);
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it('says so when the code cannot be fetched, and gets it on a second try', async () => {
    const code = holdTheCode();
    await mount({ status: 'done', headline: 'Done', outputs: [output] });
    code.fail();
    await until(() => container.querySelector('[role="alert"]') !== null);
    expect(bar()).toBeNull();
    const notice = container.querySelector('[role="alert"]');
    expect(notice?.textContent).toContain('The save and share buttons could not be loaded.');
    expect(notice?.textContent).toContain('Your result is still here.');

    // The connection is back.
    vi.doUnmock('./ResultBar');
    const again = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Try again',
    );
    act(() => again?.click());
    await until(() => bar() !== null);
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(bar()?.textContent).toContain('a.pdf');
  });
  describe('a result that was there before anyone touched the page', () => {
    const arrived = { status: 'done', headline: 'Done', outputs: [output] } as const;
    const fallback = createElement('button', { type: 'button' }, 'Plain save');

    it('does not fetch the code, and shows the plain way out instead', async () => {
      const code = holdTheCode();
      await mount({ ...arrived, fallback }, { preloaded: false });
      await settle();
      expect(code.asked()).toBe(false);
      expect(container.textContent).toBe('Plain save');
      expect(bar()).toBeNull();
    });

    it.each(['pointermove', 'touchstart', 'keydown', 'focusin', 'scroll'])(
      'fetches the code at the first %s, and the bar takes over',
      async (sign) => {
        const code = holdTheCode();
        await mount({ ...arrived, fallback }, { preloaded: false });
        act(() => void document.body.dispatchEvent(new Event(sign, { bubbles: true })));
        await until(() => code.asked());
        // On its way: nothing half-working is left on screen.
        expect(container.textContent).toBe('');
        code.arrive();
        await until(() => bar() !== null);
        expect(container.textContent).not.toContain('Plain save');
      },
    );

    it('does not wait when a run is in progress', async () => {
      const code = holdTheCode();
      await mount({ status: 'working', headline: '', fallback }, { preloaded: false });
      await until(() => code.asked());
      expect(container.textContent).toBe('');
    });

    it('stops listening once it is gone', async () => {
      const code = holdTheCode();
      await mount({ ...arrived, fallback }, { preloaded: false });
      act(() => root.render(null));
      act(() => void document.body.dispatchEvent(new Event('keydown', { bubbles: true })));
      await settle();
      expect(code.asked()).toBe(false);
    });

    it('remembers a sign given while it was away, and fetches the code once it is back', async () => {
      const code = holdTheCode();
      await mount({ ...arrived, fallback }, { preloaded: false });
      // A preview that fails takes the bar away; the person carries on meanwhile.
      act(() => root.render(null));
      act(() => void document.body.dispatchEvent(new Event('keydown', { bubbles: true })));
      await settle();
      expect(code.asked()).toBe(false);
      await mount({ ...arrived, fallback }, { preloaded: false });
      await until(() => code.asked());
    });
  });
});
