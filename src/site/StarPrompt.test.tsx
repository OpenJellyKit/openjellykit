// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAllSiteStorage } from '@/lib/storage';
import { SINK_MS } from '@/ui/toast';
import StarPrompt, { type StarPromptWords } from './StarPrompt';
import {
  canShowStarPrompt,
  recordStarPromptOutcome,
  STAR_PROMPT_DELAY_MS,
  STAR_PROMPT_KEY,
} from './star-prompt-storage';
import { StarPromptMount } from './ThemeControls';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const WORDS: StarPromptWords = {
  regionLabel: 'Support Example Kit on GitHub',
  badge: 'Open source',
  title: 'Enjoying Example Kit?',
  body: 'Free, private, and offline. A star on GitHub helps others find it.',
  starOnGitHub: 'Star on GitHub',
  starTitle: 'Star Example Kit on GitHub (opens in a new tab)',
  dismiss: 'Dismiss',
};

const REPO_URL = 'https://example.com/example/kit';

function setReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: reduce && query.includes('reduce'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
  if (reduce) document.documentElement.dataset.motion = 'reduce';
  else delete document.documentElement.dataset.motion;
}

function setOnline(online: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: online });
}

function pointerEvent(type: 'pointerover' | 'pointerout', pointerType: 'mouse' | 'touch') {
  const event = new MouseEvent(type, { bubbles: true });
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  return event;
}

describe('star-prompt-storage', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    setOnline(true);
  });

  it('allows showing on a fresh visit and blocks after dismissed, starred, seen, or offline', () => {
    expect(canShowStarPrompt()).toBe(true);

    setOnline(false);
    expect(canShowStarPrompt()).toBe(false);
    setOnline(true);

    recordStarPromptOutcome('seen');
    expect(window.sessionStorage.getItem(STAR_PROMPT_KEY)).toBe('seen');
    expect(window.localStorage.getItem(STAR_PROMPT_KEY)).toBeNull();
    expect(canShowStarPrompt()).toBe(false);

    window.sessionStorage.clear();
    expect(canShowStarPrompt()).toBe(true);

    recordStarPromptOutcome('dismissed');
    expect(window.localStorage.getItem(STAR_PROMPT_KEY)).toBe('dismissed');
    expect(canShowStarPrompt()).toBe(false);

    clearAllSiteStorage();
    expect(window.localStorage.getItem(STAR_PROMPT_KEY)).toBeNull();
    expect(canShowStarPrompt()).toBe(true);

    recordStarPromptOutcome('starred');
    expect(window.localStorage.getItem(STAR_PROMPT_KEY)).toBe('starred');
    expect(canShowStarPrompt()).toBe(false);
  });

  it('degrades cleanly when storage throws', () => {
    const getLocal = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const setLocal = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(canShowStarPrompt()).toBe(true);
    expect(() => recordStarPromptOutcome('dismissed')).not.toThrow();
    expect(() => recordStarPromptOutcome('seen')).not.toThrow();

    getLocal.mockRestore();
    setLocal.mockRestore();
  });
});

describe('StarPrompt', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
    window.sessionStorage.clear();
    setOnline(true);
    setReducedMotion(false);
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete document.documentElement.dataset.motion;
  });

  function renderPrompt(onClose = vi.fn(), durationMs = 2000) {
    act(() => {
      root.render(
        <StarPrompt
          repoUrl={REPO_URL}
          githubIcon={<svg data-testid="gh" />}
          starIcon={<svg data-testid="star" />}
          closeIcon={<svg data-testid="x" />}
          words={WORDS}
          onClose={onClose}
          durationMs={durationMs}
        />,
      );
    });
    return onClose;
  }

  it('renders accessible landmark, GitHub link, and dismiss button', () => {
    renderPrompt();
    const aside = host.querySelector('aside');
    expect(aside?.getAttribute('aria-label')).toBe(WORDS.regionLabel);
    const link = aside?.querySelector('a');
    expect(link?.getAttribute('href')).toBe(REPO_URL);
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
    const closeBtn = aside?.querySelector('button');
    expect(closeBtn?.getAttribute('aria-label')).toBe(WORDS.dismiss);
  });

  it('dismisses permanently when the close button is clicked', () => {
    const onClose = renderPrompt();
    const closeBtn = host.querySelector('button')!;

    act(() => {
      closeBtn.click();
    });

    expect(window.localStorage.getItem(STAR_PROMPT_KEY)).toBe('dismissed');
    expect(host.querySelector('aside')?.className).toContain('animate-sink');
    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(SINK_MS);
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('dismisses permanently on Escape when focus is inside the card', () => {
    const onClose = renderPrompt();
    const aside = host.querySelector('aside')!;

    act(() => {
      aside.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    act(() => {
      vi.advanceTimersByTime(SINK_MS);
    });

    expect(window.localStorage.getItem(STAR_PROMPT_KEY)).toBe('dismissed');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('marks as starred in localStorage and defers inert state when clicking the Star CTA', () => {
    const onClose = renderPrompt();
    const link = host.querySelector('a')!;

    act(() => {
      link.addEventListener('click', (event) => event.preventDefault());
      link.click();
    });

    // Recorded synchronously, while inert waits a tick so native link activation completes.
    expect(window.localStorage.getItem(STAR_PROMPT_KEY)).toBe('starred');
    expect(host.querySelector('aside')?.hasAttribute('inert')).toBe(false);

    act(() => {
      vi.advanceTimersByTime(1 + SINK_MS);
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('auto-dismisses after durationMs and records seen in sessionStorage (reduced motion timer)', () => {
    setReducedMotion(true);
    const onClose = renderPrompt(vi.fn(), 1000);

    // No animated progress bar when reduced motion is active.
    expect(host.querySelector('.origin-left')).toBeNull();

    act(() => {
      vi.advanceTimersByTime(900);
    });
    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(100 + SINK_MS);
    });
    expect(window.sessionStorage.getItem(STAR_PROMPT_KEY)).toBe('seen');
    expect(window.localStorage.getItem(STAR_PROMPT_KEY)).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('pauses auto-dismiss on mouse hover and resumes on mouse leave', () => {
    setReducedMotion(true);
    const onClose = renderPrompt(vi.fn(), 1000);
    const aside = host.querySelector('aside')!;

    act(() => {
      vi.advanceTimersByTime(400);
      aside.dispatchEvent(pointerEvent('pointerover', 'mouse'));
    });

    // Advance well past original duration while hovered — must remain open.
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(onClose).not.toHaveBeenCalled();

    // Resume on mouse leave; remaining ~600ms + SINK_MS closes it.
    act(() => {
      aside.dispatchEvent(pointerEvent('pointerout', 'mouse'));
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(200 + SINK_MS);
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('does not freeze auto-dismiss on touch pointerenter without pointerleave', () => {
    setReducedMotion(true);
    const onClose = renderPrompt(vi.fn(), 1000);
    const aside = host.querySelector('aside')!;

    act(() => {
      vi.advanceTimersByTime(300);
      aside.dispatchEvent(pointerEvent('pointerover', 'touch'));
    });

    act(() => {
      vi.advanceTimersByTime(750 + SINK_MS);
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('pauses auto-dismiss while the tab is hidden', () => {
    setReducedMotion(true);
    const onClose = renderPrompt(vi.fn(), 1000);

    act(() => {
      vi.advanceTimersByTime(300);
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: false });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    act(() => {
      vi.advanceTimersByTime(750 + SINK_MS);
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('renders and animates the progress bar when motion is allowed', () => {
    const onClose = renderPrompt(vi.fn(), 1000);
    const bar = host.querySelector<HTMLDivElement>('.origin-left');
    expect(bar).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(1200 + SINK_MS);
    });
    expect(window.sessionStorage.getItem(STAR_PROMPT_KEY)).toBe('seen');
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('StarPromptMount', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
    window.sessionStorage.clear();
    setOnline(true);
    setReducedMotion(false);
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete document.documentElement.dataset.motion;
  });

  it('waits STAR_PROMPT_DELAY_MS before loading and showing the prompt', async () => {
    act(() => {
      root.render(
        <StarPromptMount
          repoUrl={REPO_URL}
          githubIcon={<svg />}
          starIcon={<svg />}
          closeIcon={<svg />}
          words={WORDS}
        />,
      );
    });

    expect(host.querySelector('aside')).toBeNull();

    await act(async () => {
      vi.advanceTimersByTime(STAR_PROMPT_DELAY_MS - 100);
      await vi.dynamicImportSettled();
    });
    expect(host.querySelector('aside')).toBeNull();

    await act(async () => {
      vi.advanceTimersByTime(150);
      await vi.dynamicImportSettled();
    });
    expect(host.querySelector('aside')).not.toBeNull();
  });

  it('never loads or shows when already permanently dismissed', async () => {
    recordStarPromptOutcome('dismissed');

    act(() => {
      root.render(
        <StarPromptMount
          repoUrl={REPO_URL}
          githubIcon={<svg />}
          starIcon={<svg />}
          closeIcon={<svg />}
          words={WORDS}
        />,
      );
    });

    await act(async () => {
      vi.advanceTimersByTime(STAR_PROMPT_DELAY_MS + 5000);
      await vi.dynamicImportSettled();
    });
    expect(host.querySelector('aside')).toBeNull();
  });
});
