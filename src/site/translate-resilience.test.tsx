// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Button } from '@/ui/Button';
import { PasswordPrompt } from '@/ui/pdf-stage/PasswordPrompt';
import { Kbd } from '@/ui/primitives';
import { SINK_MS, toast, Toaster } from '@/ui/toast';
import { CategoryNav } from './CategoryNav';
import { offlineStore, type OfflineState } from './offline-client';
import { OfflineFact } from './OfflineFact';
import { FavoriteButton } from './tool-client';
import { favoritesStore } from './user-data';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let mockPathname = '/pdf/pdf-to-docx/';

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    prefetch: _prefetch,
    transitionTypes: _transitionTypes,
    ...rest
  }: {
    href: string;
    children: ReactNode;
    prefetch?: boolean | null;
    transitionTypes?: string[];
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

/**
 * Simulates Chrome / Google Translate mutating every rendered text node in
 * place by replacing each Text node with `<font><font>translated</font></font>`.
 * Without element wrappers around mixed-child text siblings, React's subsequent
 * commit throws `NotFoundError: insertBefore` or `removeChild`.
 */
function simulateBrowserTranslate(
  root: HTMLElement,
  translate: (text: string) => string = (text) => `[ar:${text}]`,
) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (node.textContent && node.textContent.trim().length > 0) {
      textNodes.push(node as Text);
    }
  }
  expect(textNodes.length).toBeGreaterThan(0);
  for (const textNode of textNodes) {
    const parent = textNode.parentNode;
    if (!parent) continue;
    const outer = document.createElement('font');
    const inner = document.createElement('font');
    inner.textContent = translate(textNode.textContent ?? '');
    outer.append(inner);
    parent.replaceChild(outer, textNode);
  }
}

let root: Root;
let container: HTMLElement;

class StubResizeObserver {
  observe() {}
  disconnect() {}
  unobserve() {}
}

beforeEach(() => {
  mockPathname = '/pdf/pdf-to-docx/';
  window.localStorage.clear();
  favoritesStore.clear();
  vi.stubGlobal('ResizeObserver', StubResizeObserver);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  window.localStorage.clear();
  favoritesStore.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('browser auto-translate DOM resilience', () => {
  it('survives OfflineFact flipping enginesReady after Google Translate wraps text nodes', () => {
    const path = '/pdf/pdf-to-docx/';
    const listeners = new Set<() => void>();
    let state: OfflineState = {
      online: true,
      stale: false,
      statuses: { [path]: { saved: true, engines: { pdf: false } } },
      revision: 1,
    };
    vi.spyOn(offlineStore, 'get').mockImplementation(() => state);
    vi.spyOn(offlineStore, 'subscribe').mockImplementation((listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    });

    act(() => {
      root.render(
        <ul>
          <OfflineFact path={path} className="fact-chip" />
        </ul>,
      );
    });
    expect(container.querySelector('[data-offline-fact="engine"]')?.textContent).toBe(
      'Offline after first run',
    );

    simulateBrowserTranslate(container);
    expect(container.querySelector('font')).not.toBeNull();

    // Flip enginesReady from false -> true: icon swaps and label updates.
    act(() => {
      state = {
        ...state,
        statuses: { [path]: { saved: true, engines: { pdf: true } } },
        revision: 2,
      };
      for (const listener of listeners) listener();
    });

    expect(container.querySelector('[data-offline-fact="ready"]')?.textContent).toBe(
      'Available offline',
    );
  });

  it('survives FavoriteButton toggling after Google Translate wraps its label', () => {
    vi.useFakeTimers();
    act(() => {
      root.render(<FavoriteButton id="pdf/pdf-to-docx" title="PDF to DOCX" />);
    });
    const button = () => container.querySelector<HTMLButtonElement>('button')!;
    expect(button().getAttribute('aria-pressed')).toBe('false');
    expect(button().textContent).toBe('Favorite');

    simulateBrowserTranslate(container);
    act(() => button().click());
    expect(button().getAttribute('aria-pressed')).toBe('true');
    expect(button().textContent).toBe('Favorited');

    simulateBrowserTranslate(container);
    act(() => button().click());
    expect(button().getAttribute('aria-pressed')).toBe('false');
    expect(button().textContent).toBe('Favorite');

    // Drain the module-level toast queue created by toggling favorites.
    act(() => {
      vi.runAllTimers();
    });
  });

  it('survives Button label and icon changes after Google Translate wraps text nodes', () => {
    act(() => {
      root.render(<Button icon={<svg data-icon="copy" />}>Copy</Button>);
    });
    expect(container.querySelector('button')?.textContent).toBe('Copy');
    expect(container.querySelector('[data-icon="copy"]')).not.toBeNull();

    simulateBrowserTranslate(container);
    act(() => {
      root.render(<Button icon={<svg data-icon="check" />}>Copied</Button>);
    });
    expect(container.querySelector('button')?.textContent).toBe('Copied');
    expect(container.querySelector('[data-icon="check"]')).not.toBeNull();

    // Removing and re-adding the icon after translation must also never throw.
    simulateBrowserTranslate(container);
    act(() => {
      root.render(<Button>Plain label</Button>);
    });
    expect(container.querySelector('button')?.textContent).toBe('Plain label');

    simulateBrowserTranslate(container);
    act(() => {
      root.render(<Button icon={<svg data-icon="spin" />}>Working</Button>);
    });
    expect(container.querySelector('button')?.textContent).toBe('Working');
    expect(container.querySelector('[data-icon="spin"]')).not.toBeNull();
  });

  it('survives a spinner appearing before a translated button label', () => {
    const prompt = (trying: boolean) => (
      <PasswordPrompt
        name="a.pdf"
        note="Note"
        wrongPassword={false}
        trying={trying}
        onSubmit={() => {}}
      />
    );
    act(() => {
      root.render(prompt(false));
    });
    simulateBrowserTranslate(container);
    act(() => {
      root.render(prompt(true));
    });
    expect(container.querySelector('button[type="submit"] .animate-spin')).not.toBeNull();
    expect(container.querySelector('button[type="submit"]')?.textContent).toContain('Opening');
    simulateBrowserTranslate(container);
    act(() => {
      root.render(prompt(false));
    });
    expect(container.querySelector('button[type="submit"] .animate-spin')).toBeNull();
  });

  it('survives CategoryNav active route changes after Google Translate wraps chip labels', () => {
    const items = [
      { id: 'pdf', label: 'PDF', hue: 10 },
      { id: 'code', label: 'Code', hue: 210 },
      { id: 'image', label: 'Image', hue: 140 },
    ];
    act(() => {
      root.render(<CategoryNav label="Categories" items={items} />);
    });
    expect(container.querySelector('[aria-current="page"]')?.getAttribute('href')).toBe('/pdf/');

    simulateBrowserTranslate(container);
    mockPathname = '/code/gitignore-generator/';
    act(() => {
      root.render(<CategoryNav label="Categories" items={items} />);
    });
    expect(container.querySelector('[aria-current="page"]')?.getAttribute('href')).toBe('/code/');
  });

  it('survives Toaster adding and dismissing toasts after Google Translate wraps messages', () => {
    vi.useFakeTimers();
    act(() => {
      root.render(<Toaster notSaved="Not saved" />);
    });

    act(() => {
      toast('Added to favorites', {
        tone: 'ok',
        durationMs: 2000,
        action: { label: 'Undo', run: () => undefined },
      });
    });
    expect(container.textContent).toContain('Added to favorites');

    simulateBrowserTranslate(container);

    act(() => {
      toast('Copied to clipboard', { tone: 'neutral', durationMs: 2000 });
    });
    expect(container.textContent).toContain('Copied to clipboard');

    simulateBrowserTranslate(container);

    // Advance past duration + sink animation so both toasts leave and unmount cleanly.
    act(() => {
      vi.advanceTimersByTime(2000 + SINK_MS + 50);
    });
    expect(container.querySelectorAll('[role="status"] > div')).toHaveLength(0);
  });

  it('marks Kbd keycaps with translate="no"', () => {
    act(() => {
      root.render(<Kbd>K</Kbd>);
    });
    expect(container.querySelector('kbd')?.getAttribute('translate')).toBe('no');
  });
});
