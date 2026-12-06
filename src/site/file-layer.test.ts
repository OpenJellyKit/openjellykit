// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FILE_OFFER_EVENT } from '@/lib/file-entry';
import { DROP_SURFACE_ID } from './file-entry-ids';
import { collect } from './file-inbox';
import { FileLayer } from './FileLayer';

/*
 * The listener every page carries, on its own: what it captures and, as much,
 * what it leaves alone. What happens to a capture afterwards is the runtime's
 * business (file-delivery.test.ts, and end to end in e2e/file-launcher.spec.ts).
 */

// The code it loads on first use is not under test here, and must not load.
vi.mock('./FileLayerRuntime', () => ({ default: () => null }));

const pdf = () => new File(['%PDF-'], 'a.pdf', { type: 'application/pdf' });

let root: Root;
let container: HTMLElement;

/** A drag event as a browser builds one: jsdom has neither DragEvent nor DataTransfer. */
function drag(type: string, files: File[], types = ['Files']): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', {
    value: { types, files, items: files.map(() => ({ webkitGetAsEntry: () => null })) },
  });
  // Where the pointer went: nowhere in the page, as when it leaves the window.
  Object.defineProperty(event, 'relatedTarget', { value: null });
  return event;
}

function paste(files: File[], text = ''): Event {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: { files, getData: (type: string) => (type === 'text/plain' ? text : '') },
  });
  return event;
}

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  document.body.innerHTML = `
    <div id="${DROP_SURFACE_ID}" hidden><p data-drop-tool></p><div data-drop-find></div></div>
    <main>
      <h1>Page</h1>
      <div data-dropzone><span id="inside">A tool’s drop area</span></div>
      <div id="own">A drop area of a tool’s own making</div>
      <input id="field" />
    </main>`;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(createElement(FileLayer)));
  collect();
});

afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  collect();
});

const at = (selector: string) => {
  const element = document.querySelector(selector);
  if (!element) throw new Error(`nothing matches ${selector}`);
  return element;
};
const surface = () => at(`#${DROP_SURFACE_ID}`) as HTMLElement;

describe('a drop', () => {
  it('anywhere on the page is captured, with its files, before the event ends', async () => {
    const file = pdf();
    const event = drag('drop', [file]);
    await act(async () => void at('h1').dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
    const [incoming, ...rest] = collect();
    expect(rest).toEqual([]);
    expect(incoming).toMatchObject({ files: [file], source: 'drop', find: false });
  });

  it('on the strip that asks for the launcher says so', async () => {
    await act(async () => void at('[data-drop-find]').dispatchEvent(drag('drop', [pdf()])));
    expect(collect()[0]).toMatchObject({ find: true });
  });

  it('inside a tool’s drop area is left to the tool', async () => {
    const event = drag('drop', [pdf()]);
    await act(async () => void at('#inside').dispatchEvent(event));
    expect(event.defaultPrevented).toBe(false);
    expect(collect()).toEqual([]);
  });

  it('that the page has already taken is not taken again', async () => {
    // A tool with a drop area of its own making: it handles the drop itself.
    const taken = vi.fn((event: Event) => event.preventDefault());
    at('#own').addEventListener('drop', taken);
    await act(async () => void at('#own').dispatchEvent(drag('drop', [pdf()])));
    expect(taken).toHaveBeenCalledTimes(1);
    expect(collect()).toEqual([]);
  });

  it('that carries no files (text dragged within the page) is not ours', async () => {
    const event = drag('drop', [], ['text/plain']);
    await act(async () => void at('h1').dispatchEvent(event));
    expect(event.defaultPrevented).toBe(false);
    expect(collect()).toEqual([]);
  });
});

describe('a drag over the page', () => {
  it('shows the surface, names the tool when the page has one, and allows the drop', async () => {
    const over = drag('dragover', [pdf()]);
    await act(async () => void at('h1').dispatchEvent(over));
    expect(surface().hidden).toBe(false);
    expect(surface().hasAttribute('data-for-tool')).toBe(false);
    // Without this the browser refuses the drop and opens the file instead.
    expect(over.defaultPrevented).toBe(true);

    await act(async () => void document.dispatchEvent(drag('drop', [])));
    expect(surface().hidden).toBe(true);
    at('main').setAttribute('data-drop-label', 'Drop to use in Merge PDF');
    await act(async () => void at('h1').dispatchEvent(drag('dragover', [pdf()])));
    expect(surface().hasAttribute('data-for-tool')).toBe(true);
    expect(at('[data-drop-tool]').textContent).toBe('Drop to use in Merge PDF');
  });

  it('leaves a tool’s drop area to decide for itself', async () => {
    const over = drag('dragover', [pdf()]);
    await act(async () => void at('#inside').dispatchEvent(over));
    expect(over.defaultPrevented).toBe(false);
  });

  it('is ignored when it carries no files', async () => {
    const over = drag('dragover', [], ['text/plain']);
    await act(async () => void at('h1').dispatchEvent(over));
    expect(surface().hidden).toBe(true);
    expect(over.defaultPrevented).toBe(false);
  });

  it('ends when the files leave the window', async () => {
    vi.useFakeTimers();
    try {
      await act(async () => void at('h1').dispatchEvent(drag('dragover', [pdf()])));
      expect(surface().hidden).toBe(false);
      await act(async () => void document.dispatchEvent(drag('dragleave', [])));
      await act(async () => void vi.advanceTimersByTime(200));
      expect(surface().hidden).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not flicker as it crosses from one element to the next in Safari’s engine', async () => {
    // There every dragleave says it goes nowhere, and the dragover that follows is at once.
    const hidden: boolean[] = [];
    const element = surface();
    const watch = new MutationObserver(() => hidden.push(element.hasAttribute('hidden')));
    watch.observe(element, { attributes: true, attributeFilter: ['hidden'] });
    await act(async () => void at('h1').dispatchEvent(drag('dragover', [pdf()])));
    for (let step = 0; step < 3; step += 1) {
      await act(async () => void at('h1').dispatchEvent(drag('dragleave', [pdf()])));
      await act(async () => void at('main').dispatchEvent(drag('dragover', [pdf()])));
    }
    watch.disconnect();
    expect(element.hidden).toBe(false);
    expect(hidden).toEqual([false]);
  });
});

describe('a paste', () => {
  it('of files or of text, outside a field, is captured', async () => {
    const file = pdf();
    const files = paste([file]);
    await act(async () => void at('h1').dispatchEvent(files));
    expect(files.defaultPrevented).toBe(true);
    expect(collect()[0]).toMatchObject({ files: [file], text: '', source: 'paste' });

    await act(async () => void at('h1').dispatchEvent(paste([], '{"a":1}')));
    expect(collect()[0]).toMatchObject({ files: [], text: '{"a":1}', source: 'paste' });
  });

  it('into a field is the field’s own business, and so is one already handled', async () => {
    const typed = paste([], 'hello');
    await act(async () => void at('#field').dispatchEvent(typed));
    expect(typed.defaultPrevented).toBe(false);

    at('#own').addEventListener('paste', (event) => event.preventDefault());
    await act(async () => void at('#own').dispatchEvent(paste([pdf()])));
    expect(collect()).toEqual([]);
  });

  it('of nothing but blank space is left alone', async () => {
    const blank = paste([], '  \n ');
    await act(async () => void at('h1').dispatchEvent(blank));
    expect(blank.defaultPrevented).toBe(false);
    expect(collect()).toEqual([]);
  });
});

describe('an offer from elsewhere on the site', () => {
  it('is passed on as it was made', async () => {
    const file = pdf();
    const detail = { files: [file], source: 'drop', find: true };
    await act(async () => void window.dispatchEvent(new CustomEvent(FILE_OFFER_EVENT, { detail })));
    expect(collect()[0]).toMatchObject({ files: [file], source: 'drop', find: true });
  });
});

describe('readiness signal', () => {
  it('marks the drop surface ready while listeners are attached and clears it on unmount', () => {
    expect(surface().hasAttribute('data-ready')).toBe(true);
    act(() => root.unmount());
    expect(surface().hasAttribute('data-ready')).toBe(false);
  });
});
