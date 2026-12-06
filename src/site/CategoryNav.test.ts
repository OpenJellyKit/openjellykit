// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STRIP_SETTLE_MS } from './category-strip';

let currentPath = '/pdf/';

vi.mock('next/navigation', () => ({
  usePathname: () => currentPath,
}));

vi.mock('./Link', () => ({
  Link: ({ children, ...props }: Record<string, unknown>) =>
    createElement('a', props, children as never),
}));

import { CategoryNav, type CategoryNavItem } from './CategoryNav';

const ITEMS: readonly CategoryNavItem[] = [
  { id: 'pdf', label: 'PDF', hue: 10 },
  { id: 'image', label: 'Image', hue: 120 },
  { id: 'text', label: 'Text', hue: 220 },
];

describe('CategoryNav strip settle timer', () => {
  let root: Root;
  let container: HTMLElement;
  let scrollTo: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    currentPath = '/pdf/';
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({ matches: false, media: query })),
    );
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    scrollTo = vi.fn();
  });

  afterEach(() => {
    act(() => root.unmount());
    document.body.replaceChildren();
    delete document.documentElement.dataset.motion;
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function mountAndStubLayout() {
    act(() => root.render(createElement(CategoryNav, { items: ITEMS, label: 'Categories' })));
    const list = container.querySelector('ul') as HTMLUListElement;
    list.scrollTo = scrollTo as unknown as typeof list.scrollTo;
    Object.defineProperty(list, 'clientWidth', { configurable: true, value: 300 });
    Object.defineProperty(list, 'scrollWidth', { configurable: true, value: 1200 });
    list.getBoundingClientRect = () => ({ left: 0, width: 300 }) as DOMRect;
    const positions: Record<string, number> = {
      '/pdf/': 0,
      '/image/': 400,
      '/text/': 900,
    };
    for (const link of list.querySelectorAll<HTMLAnchorElement>('a')) {
      const left = positions[link.getAttribute('href') ?? ''] ?? 0;
      link.getBoundingClientRect = () => ({ left, width: 100 }) as DOMRect;
    }
    return list;
  }

  function navigate(path: string) {
    currentPath = path;
    act(() => root.render(createElement(CategoryNav, { items: ITEMS, label: 'Categories' })));
  }

  it('cancels an earlier settle timer when the visitor moves on again', () => {
    mountAndStubLayout();
    navigate('/image/');
    act(() => vi.advanceTimersByTime(STRIP_SETTLE_MS / 2));
    navigate('/text/');
    act(() => vi.advanceTimersByTime(STRIP_SETTLE_MS * 2));
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith({ left: 800, behavior: 'smooth' });
  });

  it('cancels a pending settle timer on unmount', () => {
    mountAndStubLayout();
    navigate('/image/');
    act(() => root.unmount());
    act(() => vi.advanceTimersByTime(STRIP_SETTLE_MS * 2));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('does not smooth-scroll if reduced motion is enabled before the timer fires', () => {
    mountAndStubLayout();
    navigate('/image/');
    document.documentElement.dataset.motion = 'reduce';
    act(() => vi.advanceTimersByTime(STRIP_SETTLE_MS));
    expect(scrollTo).toHaveBeenCalledWith({ left: 300, behavior: 'auto' });
  });
});
