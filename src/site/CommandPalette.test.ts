// @vitest-environment jsdom
import { act, createElement, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('./use-tool-search', () => ({
  useToolSearch: () => ({ items: [], status: 'ready', notice: '', announcement: '' }),
}));

import CommandPalette, { type PalettePanelHandle } from './CommandPalette';
import { closePalette, openPalette, paletteOrigin } from './palette-store';

describe('CommandPalette transform-origin cleanup', () => {
  let root: Root;
  let dialog: HTMLDialogElement;
  let trigger: HTMLButtonElement;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({ matches: false, media: query })),
    );
    dialog = document.createElement('dialog');
    dialog.getAnimations = () => [];
    Object.defineProperty(dialog, 'offsetLeft', { configurable: true, value: 100 });
    Object.defineProperty(dialog, 'offsetTop', { configurable: true, value: 80 });
    document.body.append(dialog);

    trigger = document.createElement('button');
    trigger.getBoundingClientRect = () =>
      ({ x: 300, y: 10, left: 300, top: 10, width: 100, height: 36 }) as DOMRect;
    trigger.getClientRects = () =>
      [{ x: 300, y: 10, width: 100, height: 36 }] as unknown as DOMRectList;
    document.body.append(trigger);

    root = createRoot(dialog);
  });

  afterEach(() => {
    act(() => root.unmount());
    closePalette();
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  it('clears dialog.style.transformOrigin and stored origin when the palette closes', () => {
    openPalette(trigger);
    act(() =>
      root.render(
        createElement(CommandPalette, {
          ref: createRef<PalettePanelHandle>(),
          listId: 'list',
          query: '',
          onState: () => undefined,
        }),
      ),
    );
    expect(dialog.style.transformOrigin).toBe('250px -52px');

    closePalette();
    expect(paletteOrigin()).toBeNull();
    act(() => root.render(null));
    // Before the next keyboard open even mounts CommandPalette, the dialog has
    // no stale button coordinates left on it.
    expect(dialog.style.transformOrigin).toBe('');
  });

  it('ignores a detached or hidden trigger instead of aiming at (0, 0)', () => {
    trigger.getBoundingClientRect = () =>
      ({ x: 0, y: 0, left: 0, top: 0, width: 0, height: 0 }) as DOMRect;
    trigger.getClientRects = () => [] as unknown as DOMRectList;
    openPalette(trigger);
    act(() =>
      root.render(
        createElement(CommandPalette, {
          ref: createRef<PalettePanelHandle>(),
          listId: 'list',
          query: '',
          onState: () => undefined,
        }),
      ),
    );
    expect(dialog.style.transformOrigin).toBe('');
  });
});
