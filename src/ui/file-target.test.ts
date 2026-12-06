// @vitest-environment jsdom
/* eslint-disable react/no-children-prop -- this file has no JSX */
import { act, createElement, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FILE_OFFER_EVENT, type FileOffer } from '@/lib/file-entry';
import { encodeFileRoutes } from '@/lib/file-routes';
import { currentFileTargets, currentTextTargets } from '@/lib/file-targets';
import { Dropzone, type DropzoneProps } from './Dropzone';
import { useToolFileTarget, useToolTextTarget, type ToolFileTarget } from './file-target';
import { Toaster } from './toast';
import { ToolRuntimeProvider, type ToolRuntime } from './tool-runtime';

/*
 * How a tool's file entry point makes itself known to the rest of the page.
 * Every shell's file input goes through this, so it is tested once, here.
 */

const runtime: ToolRuntime = { id: 'pdf/merge-pdf', title: 'Merge PDF', host: 'pdf/merge-pdf' };
const pdf = () => new File(['%PDF-'], 'a.pdf', { type: 'application/pdf' });
const jpg = () => new File(['x'], 'b.jpg', { type: 'image/jpeg' });

let root: Root;
let container: HTMLElement;

function render(node: React.ReactNode, strict = false) {
  act(() => {
    root.render(
      createElement(
        strict ? StrictMode : 'div',
        null,
        createElement(ToolRuntimeProvider, { value: runtime, children: node }),
        createElement(Toaster),
      ),
    );
  });
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function FileProbe(props: ToolFileTarget) {
  useToolFileTarget(props);
  return null;
}

function TextProbe({ receive, enabled }: { receive: (text: string) => void; enabled?: boolean }) {
  useToolTextTarget(receive, enabled);
  return null;
}

describe('useToolFileTarget', () => {
  it('registers the tool as the place its page’s files go, and removes it on unmount', () => {
    const receive = vi.fn();
    render(createElement(FileProbe, { accept: ['.pdf'], multiple: false, receive }));
    expect(currentFileTargets()).toHaveLength(1);
    expect(currentFileTargets()[0]).toMatchObject({
      toolId: 'pdf/merge-pdf',
      accept: ['.pdf'],
      multiple: false,
      paste: true,
    });
    const file = pdf();
    currentFileTargets()[0]?.takeFiles([file]);
    expect(receive).toHaveBeenCalledWith([file]);

    render(null);
    expect(currentFileTargets()).toEqual([]);
  });

  it('always calls the latest function, without registering again', () => {
    const first = vi.fn();
    const second = vi.fn();
    render(createElement(FileProbe, { accept: ['.pdf'], receive: first }));
    const target = currentFileTargets()[0];
    render(createElement(FileProbe, { accept: ['.pdf'], receive: second }));
    expect(currentFileTargets()[0]).toBe(target);
    target?.takeFiles([pdf()]);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('steps aside while disabled', () => {
    const receive = vi.fn();
    render(createElement(FileProbe, { receive, disabled: true }));
    expect(currentFileTargets()).toEqual([]);
    render(createElement(FileProbe, { receive, disabled: false }));
    expect(currentFileTargets()).toHaveLength(1);
    expect(currentFileTargets()[0]?.accept).toEqual([]);
  });

  it('stays listed while paused, marked as not taking files for now', () => {
    const receive = vi.fn();
    render(createElement(FileProbe, { accept: ['.pdf'], receive, paused: true }));
    expect(currentFileTargets()).toHaveLength(1);
    expect(currentFileTargets()[0]).toMatchObject({ accept: ['.pdf'], paused: true });
    render(createElement(FileProbe, { accept: ['.pdf'], receive }));
    expect(currentFileTargets()).toHaveLength(1);
    expect(currentFileTargets()[0]?.paused).toBe(false);
  });

  it('registers once under StrictMode’s double mount', () => {
    render(createElement(FileProbe, { receive: vi.fn() }), true);
    expect(currentFileTargets()).toHaveLength(1);
  });
});

describe('useToolTextTarget', () => {
  it('registers a place for text, unless switched off', () => {
    const receive = vi.fn();
    render(createElement(TextProbe, { receive }));
    expect(currentTextTargets()).toHaveLength(1);
    currentTextTargets()[0]?.takeText('pasted');
    expect(receive).toHaveBeenCalledWith('pasted');
    render(createElement(TextProbe, { receive, enabled: false }));
    expect(currentTextTargets()).toEqual([]);
  });

  it('says which files it can stand in for, only when the tool declares files', () => {
    render(createElement(TextProbe, { receive: vi.fn() }));
    expect(currentTextTargets()[0]?.accept).toBeUndefined();

    const declares: ToolRuntime = {
      ...runtime,
      files: { accept: ['text/plain', '.txt'], minFiles: 1 },
    };
    act(() => {
      root.render(
        createElement(ToolRuntimeProvider, {
          value: declares,
          children: createElement(TextProbe, { receive: vi.fn() }),
        }),
      );
    });
    expect(currentTextTargets()[0]?.accept).toEqual(['text/plain', '.txt']);
  });
});

describe('Dropzone', () => {
  const dropzone = (props: Partial<DropzoneProps> & Pick<DropzoneProps, 'onFiles'>) =>
    createElement(Dropzone, { accept: ['application/pdf', '.pdf'], ...props });

  it('marks its drop area, so a drop inside it is left to it', () => {
    render(dropzone({ onFiles: vi.fn() }));
    expect(container.querySelector('[data-dropzone]')).not.toBeNull();
  });

  it('takes files given to the page as if they were dropped on it', () => {
    const onFiles = vi.fn();
    render(dropzone({ onFiles }));
    const target = currentFileTargets()[0];
    expect(target).toMatchObject({ toolId: 'pdf/merge-pdf', multiple: true, paste: true });
    const file = pdf();
    act(() => target?.takeFiles([file]));
    expect(onFiles).toHaveBeenCalledWith([file]);
  });

  it('says whether it wants pasted files, and whether it takes one or many', () => {
    render(dropzone({ onFiles: vi.fn(), paste: false, multiple: false }));
    expect(currentFileTargets()[0]).toMatchObject({ paste: false, multiple: false });
  });

  it('is still known to take its files while disabled, but takes none for now', () => {
    const onFiles = vi.fn();
    render(dropzone({ onFiles, disabled: true }));
    // Listed, so the page can say "busy" where it would say "does not take this".
    expect(currentFileTargets()).toHaveLength(1);
    expect(currentFileTargets()[0]).toMatchObject({ paused: true });
    // And should anything hand it files regardless, they go nowhere.
    act(() => currentFileTargets()[0]?.takeFiles([pdf()]));
    expect(onFiles).not.toHaveBeenCalled();
  });

  it('does not light up on drag while disabled, and clears dragging if disabled mid-drag', () => {
    const onFiles = vi.fn();
    const drag = (type: string, files: File[] = [pdf()]) => {
      const event = new Event(type, { bubbles: true, cancelable: true }) as Event & {
        dataTransfer?: { types: string[]; files: File[]; items: unknown[] };
      };
      event.dataTransfer = { types: ['Files'], files, items: [] };
      return event;
    };

    render(dropzone({ onFiles, disabled: true }));
    const zone = () => container.querySelector('[data-dropzone]') as HTMLDivElement;

    const enterDisabled = drag('dragenter');
    act(() => {
      zone().dispatchEvent(enterDisabled);
    });
    expect(enterDisabled.defaultPrevented).toBe(true);
    expect(zone().hasAttribute('data-dragging')).toBe(false);

    const dropDisabled = drag('drop');
    act(() => {
      zone().dispatchEvent(dropDisabled);
    });
    expect(dropDisabled.defaultPrevented).toBe(true);
    expect(zone().hasAttribute('data-dragging')).toBe(false);
    expect(onFiles).not.toHaveBeenCalled();

    // Re-enable, begin a drag, then disable mid-drag.
    render(dropzone({ onFiles, disabled: false }));
    act(() => {
      zone().dispatchEvent(drag('dragenter'));
    });
    expect(zone().hasAttribute('data-dragging')).toBe(true);

    render(dropzone({ onFiles, disabled: true }));
    expect(zone().hasAttribute('data-dragging')).toBe(false);

    // Re-enabling later must not resurrect the stale drag highlight.
    render(dropzone({ onFiles, disabled: false }));
    expect(zone().hasAttribute('data-dragging')).toBe(false);
  });

  it('no longer listens for paste itself: the page’s one listener routes it here', () => {
    const onFiles = vi.fn();
    render(dropzone({ onFiles }));
    const event = new Event('paste', { bubbles: true }) as Event & { clipboardData?: unknown };
    event.clipboardData = { files: [pdf()], items: [] };
    act(() => {
      window.dispatchEvent(event);
    });
    expect(onFiles).not.toHaveBeenCalled();
  });

  // First: a list that loads is kept for the visit, and the next test loads it.
  it('when the site cannot be reached, links to every tool instead of the launcher', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('offline');
      }),
    );
    render(dropzone({ onFiles: vi.fn() }));
    act(() => currentFileTargets()[0]?.takeFiles([jpg()]));
    await vi.waitFor(() => expect(container.querySelector('a[href="/"]')).not.toBeNull());
    expect(container.querySelector('a[href="/"]')?.textContent).toBe('Find a tool for it');
    const buttons = [...container.querySelectorAll('button')].map((item) => item.textContent);
    expect(buttons).not.toContain('Find a tool for it');
    vi.unstubAllGlobals();
  });

  it('offers a file it cannot take to the launcher, from the message that says so', async () => {
    // The site answers for its list of tools, so the launcher's code can load as well.
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(encodeFileRoutes([])))),
    );
    const onFiles = vi.fn();
    const offers: FileOffer[] = [];
    const listen = (event: Event) => offers.push((event as CustomEvent<FileOffer>).detail);
    window.addEventListener(FILE_OFFER_EVENT, listen);
    render(dropzone({ onFiles }));

    const good = pdf();
    const bad = jpg();
    act(() => currentFileTargets()[0]?.takeFiles([good, bad]));
    expect(onFiles).toHaveBeenCalledWith([good]);

    const findButton = () =>
      [...container.querySelectorAll('button')].find(
        (item) => item.textContent === 'Find a tool for it',
      );
    await vi.waitFor(() => expect(findButton()).toBeDefined());
    expect(container.textContent).toContain('b.jpg was not added');
    act(() => findButton()?.click());
    expect(offers).toHaveLength(1);
    expect(offers[0]).toMatchObject({ source: 'drop', find: true });
    expect(offers[0]?.files).toEqual([bad]);
    // The message goes once its button has been used.
    expect(container.textContent).not.toContain('b.jpg was not added');
    window.removeEventListener(FILE_OFFER_EVENT, listen);
    vi.unstubAllGlobals();
  });
});
