// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let lastProps: Record<string, unknown> = {};

vi.mock('next/link', () => ({
  default: (props: Record<string, unknown>) => {
    lastProps = props;
    const { children, prefetch: _prefetch, transitionTypes: _transitionTypes, ...rest } = props;
    return createElement('a', rest, children as never);
  },
}));

import { Link } from './Link';

function preference(reduce: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({ matches: reduce && query.includes('reduce'), media: query })),
  );
}

describe('Link page-move arming', () => {
  let root: Root;
  let container: HTMLElement;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    lastProps = {};
    preference(false);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    document.body.replaceChildren();
    delete document.documentElement.dataset.motion;
    delete document.documentElement.dataset.pageMove;
    vi.unstubAllGlobals();
  });

  it('disarms page-move transitionTypes when reduced motion is switched on after hovering', () => {
    act(() => root.render(createElement(Link, { href: '/pdf/' }, 'PDF')));
    const anchor = container.querySelector('a') as HTMLAnchorElement;

    act(() => {
      anchor.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }));
    });
    expect(lastProps.prefetch).toBeNull();
    expect(lastProps.transitionTypes).toEqual(['page-move']);

    // Visitor turns on Reduce motion in Settings while the header link stays mounted.
    document.documentElement.dataset.motion = 'reduce';
    act(() => {
      anchor.focus();
    });
    expect(lastProps.prefetch).toBeNull();
    expect(lastProps.transitionTypes).toBeUndefined();

    // Turning it back off re-arms the move on next intent.
    delete document.documentElement.dataset.motion;
    act(() => {
      anchor.blur();
      anchor.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }));
    });
    expect(lastProps.transitionTypes).toEqual(['page-move']);

    // Same for the system preference.
    preference(true);
    act(() => {
      anchor.focus();
    });
    expect(lastProps.transitionTypes).toBeUndefined();
  });

  it('does not mark data-page-move on click when motion is off', () => {
    act(() =>
      root.render(
        createElement(Link, { href: '/pdf/', onClick: (event) => event.preventDefault() }, 'PDF'),
      ),
    );
    const anchor = container.querySelector('a') as HTMLAnchorElement;
    act(() => {
      anchor.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }));
    });
    expect(lastProps.transitionTypes).toEqual(['page-move']);

    // Even if reduced motion flips right before a click without a fresh hover:
    document.documentElement.dataset.motion = 'reduce';
    act(() => {
      anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(document.documentElement.dataset.pageMove).toBeUndefined();
  });
});
