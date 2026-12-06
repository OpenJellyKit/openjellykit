// @vitest-environment jsdom
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DURATION } from '@/lib/motion-flip';
import { readyToMove } from '@/lib/motion-moves';
import { useListMotion } from './list-motion';
import { ChangeMark } from './ChangeMark';
import { DrawnCheck } from './marks';
import { ProgressBar } from './ProgressBar';
import { SINK_MS, toast, Toaster } from './toast';

/*
 * The moving parts of the kit, for what they promise beyond looking right:
 * a bar that never runs backwards, a mark that appears only for a change, a
 * list that is changed at once whatever its rows are doing, and all of it
 * still when motion is off.
 */

let root: Root;
let container: HTMLElement;

function preference(reduce: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({ matches: reduce && query.includes('reduce'), media: query })),
  );
}

function render(element: ReactElement) {
  act(() => root.render(element));
}

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  preference(false);
  // The moves are fetched on demand; here they are simply there.
  readyToMove();
  await vi.dynamicImportSettled();
});

afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  delete document.documentElement.dataset.motion;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('ProgressBar', () => {
  const bar = () => container.querySelector('[role="progressbar"]') as HTMLElement;
  const fill = () => container.querySelector<HTMLElement>('[data-progress-fill]');
  const show = (value: number | null | undefined) =>
    render(createElement(ProgressBar, { value, label: 'Merging' }));

  it('shows the value it is given, moved with transform alone', () => {
    show(0.25);
    expect(bar().getAttribute('aria-valuenow')).toBe('25');
    expect(bar().getAttribute('aria-label')).toBe('Merging');
    expect(fill()?.style.transform).toBe('translateX(-75%)');
    expect(fill()?.style.width).toBe('');
    expect(fill()?.className).toContain('transition-transform');
  });

  it('never runs backwards', () => {
    show(0.4);
    show(0.7);
    expect(bar().getAttribute('aria-valuenow')).toBe('70');
    show(0.2);
    expect(bar().getAttribute('aria-valuenow')).toBe('70');
    expect(fill()?.style.transform).toBe('translateX(-30%)');
    show(0.71);
    expect(bar().getAttribute('aria-valuenow')).toBe('71');
  });

  it('keeps inside 0 to 100 whatever it is handed', () => {
    show(-3);
    expect(bar().getAttribute('aria-valuenow')).toBe('0');
    show(7);
    expect(bar().getAttribute('aria-valuenow')).toBe('100');
    expect(fill()?.style.transform).toBe('translateX(0%)');
  });

  it('shows work of unknown length for no value, NaN or infinity', () => {
    for (const value of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
      show(value);
      expect(bar().hasAttribute('aria-valuenow')).toBe(false);
      expect(fill()).toBeNull();
      expect(container.querySelector('.progress-run')).not.toBeNull();
    }
  });

  it('starts again from nothing after a spell of unknown length', () => {
    show(0.9);
    show(null);
    show(0.1);
    expect(bar().getAttribute('aria-valuenow')).toBe('10');
  });

  it('starts again for a new job when given a new key', () => {
    render(createElement(ProgressBar, { key: 'a', value: 0.9, label: 'One' }));
    render(createElement(ProgressBar, { key: 'b', value: 0.1, label: 'Two' }));
    expect(bar().getAttribute('aria-valuenow')).toBe('10');
  });
});

describe('ChangeMark', () => {
  const mark = () => container.querySelector('[data-change-mark]');
  const show = (value: string) => render(createElement(ChangeMark, { value }));

  it('is absent until the value changes', () => {
    show('353.37');
    expect(mark()).toBeNull();
    show('353.37');
    expect(mark()).toBeNull();
  });

  it('appears for a change, hidden from assistive technology and out of the way', () => {
    show('353.37');
    show('361.02');
    expect(mark()?.getAttribute('aria-hidden')).toBe('true');
    expect(mark()?.className).toContain('animate-highlight');
    expect(mark()?.className).toContain('pointer-events-none');
    // At rest it is invisible: the animation is all that ever shows it.
    expect(mark()?.className).toContain('opacity-0');
  });

  it('starts again on every change, so a value that keeps changing stays marked', () => {
    show('1');
    show('2');
    const first = mark();
    show('3');
    expect(mark()).not.toBe(first);
    show('3');
    const settled = mark();
    show('3');
    expect(mark()).toBe(settled);
  });
});

describe('DrawnCheck', () => {
  it('is decoration: hidden from assistive technology, drawn once', () => {
    render(createElement(DrawnCheck, { className: 'text-ok' }));
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.getAttribute('class')).toContain('text-ok');
    const path = svg?.querySelector('path');
    expect(path?.getAttribute('pathLength')).toBe('1');
    expect(path?.getAttribute('class')).toContain('animate-draw');
  });
});

describe('toasts', () => {
  const toasts = () => [...container.querySelectorAll('[role="status"] > div')];

  it('sink away for a moment before they are removed', () => {
    vi.useFakeTimers();
    render(createElement(Toaster));
    act(() => toast('Copied', { durationMs: 1000 }));
    expect(toasts()).toHaveLength(1);
    expect(toasts()[0]?.className).toContain('animate-rise');
    act(() => vi.advanceTimersByTime(1000));
    expect(toasts()).toHaveLength(1);
    expect(toasts()[0]?.className).toContain('animate-sink');
    expect(toasts()[0]?.className).not.toContain('animate-rise');
    act(() => vi.advanceTimersByTime(DURATION.quick));
    expect(toasts()).toHaveLength(0);
    // The module writes the time out (every page carries it); it is the token's.
    expect(SINK_MS).toBe(DURATION.quick);
  });

  it('use only the sink the stylesheet times, so motion off makes them vanish at once', () => {
    // Nothing here asks whether motion is allowed: the class is all there is,
    // and the stylesheet's rules for motion off make every animation instant.
    vi.useFakeTimers();
    document.documentElement.dataset.motion = 'reduce';
    render(createElement(Toaster, { notSaved: 'Not saved' }));
    act(() => toast('Copied', { durationMs: 1000 }));
    act(() => vi.advanceTimersByTime(1000));
    expect(toasts()[0]?.className).toContain('animate-sink');
    expect(toasts()[0]?.getAttribute('style')).toBeNull();
    act(() => vi.advanceTimersByTime(DURATION.quick));
    expect(toasts()).toHaveLength(0);
  });

  it('cannot intercept clicks, stay in the accessibility tree, or run its action twice while sinking', () => {
    vi.useFakeTimers();
    const run = vi.fn();
    render(createElement(Toaster, { notSaved: 'Not saved' }));
    act(() => toast('Removed', { durationMs: 5000, action: { label: 'Undo', run } }));
    const button = container.querySelector<HTMLButtonElement>('[role="status"] button');
    expect(button).not.toBeNull();
    expect(toasts()[0]?.className).toContain('pointer-events-auto');

    // First click runs the action and starts the sink.
    act(() => button?.click());
    expect(run).toHaveBeenCalledTimes(1);
    const leaving = toasts()[0] as HTMLElement;
    expect(leaving.className).toContain('animate-sink');
    expect(leaving.className).toContain('pointer-events-none');
    expect(leaving.className).not.toContain('pointer-events-auto');
    expect(leaving.getAttribute('aria-hidden')).toBe('true');
    expect(leaving.hasAttribute('inert')).toBe(true);

    // A second click during the 120 ms sink must not re-run the action.
    act(() => button?.click());
    expect(run).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(DURATION.quick));
    expect(toasts()).toHaveLength(0);
  });
});

describe('useListMotion', () => {
  function List({ ids }: { ids: string[] }) {
    const ref = useListMotion<HTMLUListElement>();
    return createElement(
      'ul',
      { ref },
      ids.map((id) => createElement('li', { key: id, 'data-row': id, id: `row-${id}` }, id)),
    );
  }

  /** The height of every row; a test changes it to stand for a layout that moved by itself. */
  let rowHeight = 40;
  /** How far down the page the list starts; a test changes it for something growing above it. */
  let listTop = 0;

  /** jsdom lays nothing out: give each row the place its position in the list implies. */
  function layOut() {
    rowHeight = 40;
    listTop = 0;
    const animate = vi.fn(() => ({
      cancel: vi.fn(),
      finished: new Promise<void>(() => undefined),
    }));
    Object.defineProperty(Element.prototype, 'animate', { configurable: true, value: animate });
    for (const name of ['offsetTop', 'offsetLeft', 'offsetWidth', 'offsetHeight'] as const) {
      Object.defineProperty(HTMLElement.prototype, name, {
        configurable: true,
        get(this: HTMLElement) {
          if (this.tagName === 'UL') return name === 'offsetTop' ? listTop : 0;
          if (!('row' in this.dataset)) return 0;
          const index = [...(this.parentElement?.children ?? [])].indexOf(this);
          return {
            // Rows are measured from the same place as their list.
            offsetTop: listTop + index * rowHeight,
            offsetLeft: 0,
            offsetWidth: 300,
            offsetHeight: rowHeight,
          }[name];
        },
      });
    }
    return animate;
  }

  afterEach(() => {
    delete (Element.prototype as { animate?: unknown }).animate;
    for (const name of ['offsetTop', 'offsetLeft', 'offsetWidth', 'offsetHeight']) {
      delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
    }
  });

  const rows = () => [...container.querySelectorAll('ul > li')].map((row) => row.textContent);
  const moves = (animate: ReturnType<typeof layOut>) =>
    animate.mock.calls.map((call) => (call as unknown as [Keyframe[]])[0][0]?.transform);

  it('slides rows that changed place, by transform, from where they were', () => {
    const animate = layOut();
    render(createElement(List, { ids: ['a', 'b', 'c'] }));
    expect(animate).not.toHaveBeenCalled();
    render(createElement(List, { ids: ['b', 'a', 'c'] }));
    // The list itself is already in its new order.
    expect(rows()).toEqual(['b', 'a', 'c']);
    expect(moves(animate).sort()).toEqual(['translate(0px, -40px)', 'translate(0px, 40px)']);
  });

  it('closes the gap when a row is removed, and fades a copy of it where it was', () => {
    const animate = layOut();
    render(createElement(List, { ids: ['a', 'b', 'c'] }));
    render(createElement(List, { ids: ['a', 'c'] }));
    expect(rows()).toEqual(['a', 'c']);
    expect(moves(animate)).toContain('translate(0px, 40px)');
    const ghost = document.body.querySelector<HTMLElement>('body > li');
    expect(ghost?.textContent).toBe('b');
    expect(ghost?.getAttribute('aria-hidden')).toBe('true');
    expect(ghost?.hasAttribute('inert')).toBe(true);
    expect(ghost?.id).toBe('');
    expect(ghost?.style.top).toBe('40px');
  });

  it('plays a change from where the rows are now, not where they were at the last render', () => {
    // A font arrives and a line wraps; a phone is turned: rows move with no render.
    let resized: () => void = () => undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    const animate = layOut();
    render(createElement(List, { ids: ['a', 'b', 'c'] }));
    rowHeight = 60;
    resized();
    render(createElement(List, { ids: ['b', 'a', 'c'] }));
    // Only the two that swapped move, by the height the rows have now.
    expect(moves(animate).sort()).toEqual(['translate(0px, -60px)', 'translate(0px, 60px)']);
  });

  it('is not thrown by the page moving above the list', () => {
    // A notice arrives above the tool, or a line up there wraps: every row is
    // somewhere else on the page, with no render and no change to the list.
    const animate = layOut();
    render(createElement(List, { ids: ['a', 'b', 'c'] }));
    listTop = 20;
    render(createElement(List, { ids: ['b', 'a', 'c'] }));
    expect(moves(animate).sort()).toEqual(['translate(0px, -40px)', 'translate(0px, 40px)']);
    listTop = 55;
    render(createElement(List, { ids: ['b', 'c'] }));
    // Only the row below the gap moves, and the copy fades where the row was in the list.
    // (The copy's fade has no transform.)
    expect(moves(animate).slice(2)).toEqual([undefined, 'translate(0px, 40px)']);
    expect(document.body.querySelector<HTMLElement>('body > li')?.style.top).toBe('40px');
  });

  it('plays the first change even when the code that moves rows arrives after them', async () => {
    // A page fetches that code only once a list has rows. It notes where they
    // are the moment it arrives, without waiting for another render.
    vi.resetModules();
    const fresh = await import('./list-motion');
    function LateList({ ids }: { ids: string[] }) {
      const ref = fresh.useListMotion<HTMLUListElement>();
      return createElement(
        'ul',
        { ref },
        ids.map((id) => createElement('li', { key: id, 'data-row': id }, id)),
      );
    }
    const animate = layOut();
    render(createElement(LateList, { ids: ['a', 'b', 'c'] }));
    await vi.dynamicImportSettled();
    render(createElement(LateList, { ids: ['b', 'a', 'c'] }));
    expect(moves(animate).sort()).toEqual(['translate(0px, -40px)', 'translate(0px, 40px)']);
  });

  it('leaves rows that only gained a neighbour alone', () => {
    const animate = layOut();
    render(createElement(List, { ids: ['a', 'b'] }));
    render(createElement(List, { ids: ['a', 'b', 'c'] }));
    expect(animate).not.toHaveBeenCalled();
  });

  it('changes a long list at once: hundreds of rows are not moved', () => {
    const animate = layOut();
    const many = Array.from({ length: 80 }, (_, index) => `f${index}`);
    render(createElement(List, { ids: many }));
    render(createElement(List, { ids: [...many].reverse() }));
    expect(rows()[0]).toBe('f79');
    expect(animate).not.toHaveBeenCalled();
    expect(document.body.querySelector('body > li')).toBeNull();
  });

  it('moves nothing when motion is off, under either setting', () => {
    for (const off of ['system', 'switch']) {
      preference(off === 'system');
      if (off === 'switch') document.documentElement.dataset.motion = 'reduce';
      const animate = layOut();
      render(createElement(List, { ids: ['a', 'b', 'c'] }));
      render(createElement(List, { ids: ['c', 'a'] }));
      expect(rows()).toEqual(['c', 'a']);
      expect(animate, off).not.toHaveBeenCalled();
      expect(document.body.querySelector('body > li'), off).toBeNull();
      delete document.documentElement.dataset.motion;
      render(createElement(List, { ids: [] }));
    }
  });

  it('disconnects its ResizeObserver when the list unmounts or clears', () => {
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect = disconnect;
      },
    );
    layOut();
    function OptionalList({ ids }: { ids: string[] }) {
      const ref = useListMotion<HTMLUListElement>();
      if (ids.length === 0) return null;
      return createElement(
        'ul',
        { ref },
        ids.map((id) => createElement('li', { key: id, 'data-row': id }, id)),
      );
    }
    // Clearing removes the <ul> while the host component stays mounted.
    render(createElement(OptionalList, { ids: ['a', 'b'] }));
    expect(disconnect).toHaveBeenCalledTimes(0);
    render(createElement(OptionalList, { ids: [] }));
    expect(disconnect).toHaveBeenCalledTimes(1);

    // Re-adding and unmounting the component disconnects the second observer too.
    render(createElement(OptionalList, { ids: ['c', 'd'] }));
    act(() => root.unmount());
    expect(disconnect).toHaveBeenCalledTimes(2);
    // Re-create root so afterEach's unmount is safe.
    root = createRoot(container);
  });

  it('still loads the moves if reduced motion is turned off after the list already had rows', async () => {
    vi.resetModules();
    document.documentElement.dataset.motion = 'reduce';
    const fresh = await import('./list-motion');
    function LateList({ ids }: { ids: string[] }) {
      const ref = fresh.useListMotion<HTMLUListElement>();
      return createElement(
        'ul',
        { ref },
        ids.map((id) => createElement('li', { key: id, 'data-row': id }, id)),
      );
    }
    const animate = layOut();
    render(createElement(LateList, { ids: ['a', 'b'] }));
    delete document.documentElement.dataset.motion;
    render(createElement(LateList, { ids: ['a', 'b', 'c'] }));
    await vi.dynamicImportSettled();
    render(createElement(LateList, { ids: ['b', 'a', 'c'] }));
    expect(moves(animate).sort()).toEqual(['translate(0px, -40px)', 'translate(0px, 40px)']);
  });
});
