// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { zipFiles } from '@/lib/download';
import type * as Download from '@/lib/download';
import { ToolError } from '@/lib/errors';
import { ResultBar, type ResultBarProps } from './ResultBar';
import { toast } from './toast';

/*
 * The result bar with a real DOM and stand-ins for the browser's share sheet,
 * clipboard and downloads. What each button asks the browser to do is the
 * thing asserted; how it looks in each browser is e2e/result-bar.spec.ts.
 */

vi.mock('@/lib/download', async (original) => ({
  ...(await original<typeof Download>()),
  // The real one needs fflate and a Blob that can be read back; this keeps the names.
  zipFiles: vi.fn(
    async (files: { name: string }[]) =>
      new Blob([`zip of ${files.map((file) => file.name).join('+')}`], {
        type: 'application/zip',
      }),
  ),
}));

// What the bar says in a toast is asserted in "a tool that says why".
vi.mock('./toast', () => ({ toast: vi.fn() }));

let root: Root;
let container: HTMLElement;
let saved: { name: string; blob: Blob }[];
let urls: Map<string, Blob>;
let phone = false;
let keyboard = false;

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';

function onDevice(userAgent: string) {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => userAgent });
  Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, get: () => 5 });
}

function render(props: ResultBarProps) {
  act(() => root.render(createElement(ResultBar, props)));
}

/** Lets promises started by a click settle, and React show what they changed. */
async function settle() {
  await act(async () => {
    for (let turn = 0; turn < 8; turn += 1) await Promise.resolve();
  });
}

const nameOf = (element: Element) =>
  element.getAttribute('aria-label') ?? element.textContent?.trim() ?? '';
const buttons = () => [...container.querySelectorAll<HTMLButtonElement>('button')];
const button = (name: string | RegExp) =>
  buttons().find((element) =>
    typeof name === 'string' ? nameOf(element) === name : name.test(nameOf(element)),
  );
const bar = () => container.querySelector<HTMLElement>('[data-result-bar]');
const heading = () => container.querySelector<HTMLElement>('h3');
const isPrimary = (element: Element) => element.className.includes('bg-accent ');

function click(element: Element | null | undefined) {
  if (!element) throw new Error('nothing to click');
  act(() => (element as HTMLElement).click());
}

function press(element: Element | null, key: string) {
  act(() => {
    element?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });
}

function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

type Shared = ShareData[];

/** Gives the page a share sheet that takes files, as Safari and Android Chromium do. */
function stubShare(
  shared: Shared,
  options: { refuse?: RegExp; rejectWith?: () => string | undefined } = {},
) {
  Object.defineProperty(navigator, 'canShare', {
    configurable: true,
    value: (data?: ShareData) =>
      !data?.files || data.files.every((file) => !options.refuse?.test(file.name)),
  });
  Object.defineProperty(navigator, 'share', {
    configurable: true,
    value: (data: ShareData) => {
      shared.push(data);
      const failure = options.rejectWith?.();
      return failure ? Promise.reject(new DOMException('stand-in', failure)) : Promise.resolve();
    },
  });
}

function stubClipboard() {
  const written: string[] = [];
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text: string) => void written.push(text) },
  });
  return written;
}

const pdf = {
  name: 'report-merged.pdf',
  blob: new Blob(['12345678'], { type: 'application/pdf' }),
};
const photos = [
  { name: 'wide.png', blob: new Blob(['aaaa'], { type: 'image/png' }) },
  { name: 'tall.png', blob: new Blob(['bb'], { type: 'image/png' }) },
];
const pages = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    name: `page-${index + 1}.png`,
    blob: new Blob(['x'], { type: 'image/png' }),
  }));

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  saved = [];
  urls = new Map();
  vi.mocked(toast).mockClear();
  phone = false;
  keyboard = false;
  window.localStorage.clear();
  let next = 0;
  URL.createObjectURL = (blob: Blob) => {
    const url = `blob:test/${++next}`;
    urls.set(url, blob);
    return url;
  };
  URL.revokeObjectURL = () => undefined;
  window.matchMedia = ((query: string) => ({
    matches: query.includes('max-width') ? phone : query.includes('hover') ? keyboard : false,
  })) as typeof window.matchMedia;
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    const blob = urls.get(this.href);
    if (this.download && blob) saved.push({ name: this.download, blob });
  });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  for (const key of ['share', 'canShare', 'clipboard', 'userAgent', 'maxTouchPoints'] as const) {
    Reflect.deleteProperty(navigator, key);
  }
  delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
});

describe('what it says', () => {
  it('is a group named Result holding the headline, the detail and the file', () => {
    render({ status: 'done', headline: '1 file made from 2 files', outputs: [pdf] });
    expect(bar()?.getAttribute('role')).toBe('group');
    expect(bar()?.getAttribute('aria-label')).toBe('Result');
    expect(heading()?.textContent).toBe('1 file made from 2 files');
    expect(bar()?.textContent).toContain('report-merged.pdf');
    expect(bar()?.textContent).toContain('8 B');
  });

  it('keeps the headline and the detail as two readable parts', () => {
    render({
      status: 'done',
      headline: '2 files done',
      detail: '5.2 MB → 3.43 MB, 34% smaller',
      outputs: photos,
      listed: true,
    });
    const parts = [...(heading()?.querySelectorAll('span') ?? [])].map((part) => part.textContent);
    expect(parts).toContain('2 files done');
    expect(parts).toContain('5.2 MB → 3.43 MB, 34% smaller');
  });

  it('can be a landmark with a name of its own', () => {
    render({ status: 'done', headline: 'Done', outputs: [pdf], region: true, label: 'Merged' });
    expect(bar()?.tagName).toBe('SECTION');
    expect(bar()?.hasAttribute('role')).toBe(false);
    expect(bar()?.getAttribute('aria-label')).toBe('Merged');
  });
});

describe('Save', () => {
  it('saves one file under its name, and says which file and how big', () => {
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    const save = button('Save report-merged.pdf, 8 B');
    expect(save?.textContent).toBe('Save');
    click(save);
    expect(saved).toEqual([{ name: 'report-merged.pdf', blob: pdf.blob }]);
  });

  it('is the only primary button once there is a result', () => {
    render({
      status: 'done',
      headline: 'Done',
      outputs: [pdf],
      onRunAgain: () => undefined,
      runAgainLabel: 'Merge PDFs again',
    });
    expect(buttons().filter(isPrimary).map(nameOf)).toEqual(['Save report-merged.pdf, 8 B']);
  });

  it('saves several files as one ZIP, named after the tool', async () => {
    render({ status: 'done', headline: '2 files done', outputs: photos, zipName: 'resized.zip' });
    const save = button('Save all as ZIP: resized.zip, 2 files, 6 B');
    expect(save?.textContent).toBe('Save all as ZIP');
    click(save);
    await settle();
    expect(saved.map((file) => file.name)).toEqual(['resized.zip']);
    expect(await saved[0]?.blob.text()).toBe('zip of wide.png+tall.png');
  });

  it('saves text as a file of the given name and type', async () => {
    render({
      status: 'done',
      headline: 'Done',
      text: { value: '{"a":1}', filename: 'minified.json', mime: 'application/json' },
    });
    click(button('Save minified.json, 7 B'));
    expect(saved[0]?.name).toBe('minified.json');
    expect(saved[0]?.blob.type).toBe('application/json;charset=utf-8');
  });

  it('shows the file name as a second way to save one file, unless the files are listed', () => {
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    click(button('Download report-merged.pdf'));
    expect(saved.map((file) => file.name)).toEqual(['report-merged.pdf']);

    render({ status: 'done', headline: 'Done', outputs: [pdf], listed: true });
    expect(button('Download report-merged.pdf')).toBeUndefined();
    expect(bar()?.textContent).toContain('report-merged.pdf');
  });
});

describe('the Save menu', () => {
  const open = () => click(button('More ways to save'));
  const items = () => [...container.querySelectorAll<HTMLElement>('[role="menuitem"]')];

  it('is not there for one file', () => {
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    expect(button('More ways to save')).toBeUndefined();
  });

  it('offers each file separately for up to ten files, and not for more', async () => {
    render({ status: 'done', headline: 'Done', outputs: pages(10) });
    open();
    expect(items().map((item) => item.textContent)).toEqual(['Save each file']);
    render({ status: 'done', headline: 'Done', outputs: pages(11) });
    expect(button('More ways to save')).toBeUndefined();
  });

  it('saves each file when asked', async () => {
    vi.useFakeTimers();
    render({ status: 'done', headline: 'Done', outputs: photos });
    open();
    click(items()[0]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    vi.useRealTimers();
    expect(saved.map((file) => file.name)).toEqual(['wide.png', 'tall.png']);
  });

  it('offers the save dialog only where the browser has one', async () => {
    const asked: string[] = [];
    const written: Blob[] = [];
    (window as { showSaveFilePicker?: unknown }).showSaveFilePicker = async (options: {
      suggestedName: string;
    }) => {
      asked.push(options.suggestedName);
      return {
        createWritable: async () => ({
          write: async (blob: Blob) => void written.push(blob),
          close: async () => undefined,
        }),
      };
    };
    render({ status: 'done', headline: 'Done', outputs: pages(11), zipName: 'pages.zip' });
    open();
    expect(items().map((item) => item.textContent)).toEqual(['Save as…']);
    click(items()[0]);
    await settle();
    expect(asked).toEqual(['pages.zip']);
    expect(written).toHaveLength(1);
    // Chosen through the dialog: no second copy lands in the downloads folder.
    expect(saved).toEqual([]);
  });

  it('works from the keyboard: arrows move, Escape closes and returns to the caret', () => {
    (window as { showSaveFilePicker?: unknown }).showSaveFilePicker = async () => {
      throw new DOMException('stand-in', 'AbortError');
    };
    render({ status: 'done', headline: 'Done', outputs: photos });
    const caret = button('More ways to save');
    expect(caret?.getAttribute('aria-expanded')).toBe('false');
    press(caret ?? null, 'ArrowDown');
    expect(caret?.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(items()[0]);
    press(document.activeElement, 'ArrowDown');
    expect(document.activeElement).toBe(items()[1]);
    press(document.activeElement, 'ArrowDown');
    expect(document.activeElement).toBe(items()[0]);
    press(document.activeElement, 'End');
    expect(document.activeElement).toBe(items()[1]);
    press(document.activeElement, 'Escape');
    expect(items()).toEqual([]);
    expect(document.activeElement).toBe(caret);
  });

  it('closes when the person presses somewhere else', () => {
    render({ status: 'done', headline: 'Done', outputs: photos });
    open();
    expect(items()).toHaveLength(1);
    act(() => void document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(items()).toEqual([]);
  });
});

describe('the name', () => {
  const field = () => container.querySelector<HTMLInputElement>('input');

  it('can be changed: Enter keeps it, the extension stays, and Save and Share use it', async () => {
    const shared: Shared = [];
    stubShare(shared);
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    click(button('Rename report-merged.pdf'));
    expect(document.activeElement).toBe(field());
    expect(field()?.value).toBe('report-merged');
    expect(field()?.getAttribute('aria-label')).toBe('File name');
    type(field() as HTMLInputElement, 'Annual report.docx');
    act(() => field()?.form?.requestSubmit());

    expect(field()).toBeNull();
    expect(document.activeElement).toBe(button('Rename Annual report.docx.pdf'));
    click(button('Save Annual report.docx.pdf, 8 B'));
    expect(saved[0]?.name).toBe('Annual report.docx.pdf');
    click(button('Share Annual report.docx.pdf'));
    await settle();
    expect(shared[0]?.files?.[0]?.name).toBe('Annual report.docx.pdf');
    expect(await shared[0]?.files?.[0]?.text()).toBe('12345678');
  });

  it('is left alone by Escape, and focus goes back to the pencil', () => {
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    click(button('Rename report-merged.pdf'));
    type(field() as HTMLInputElement, 'something else');
    press(field(), 'Escape');
    expect(field()).toBeNull();
    expect(document.activeElement).toBe(button('Rename report-merged.pdf'));
    expect(button('Save report-merged.pdf, 8 B')).toBeDefined();
  });

  it('is left alone when nothing usable is typed', () => {
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    click(button('Rename report-merged.pdf'));
    type(field() as HTMLInputElement, ' /// ');
    act(() => field()?.form?.requestSubmit());
    expect(button('Save report-merged.pdf, 8 B')).toBeDefined();
  });

  it('is the archive’s name when there are several files', async () => {
    render({ status: 'done', headline: 'Done', outputs: photos, zipName: 'resized.zip' });
    click(button('Rename resized.zip'));
    type(field() as HTMLInputElement, 'holiday');
    act(() => field()?.form?.requestSubmit());
    click(button('Save all as ZIP: holiday.zip, 2 files, 6 B'));
    await settle();
    expect(saved.map((file) => file.name)).toEqual(['holiday.zip']);
  });

  it('goes back to the tool’s own name when the tool changes it', () => {
    const text = { value: '{}', filename: 'formatted.json' };
    render({ status: 'done', headline: 'Done', text });
    click(button('Rename formatted.json'));
    type(field() as HTMLInputElement, 'mine');
    act(() => field()?.form?.requestSubmit());
    expect(button('Save mine.json, 2 B')).toBeDefined();
    render({ status: 'done', headline: 'Done', text: { ...text, filename: 'minified.json' } });
    expect(button('Save minified.json, 2 B')).toBeDefined();
  });
});

describe('Copy', () => {
  it('copies text, under the name the shell gives it', async () => {
    const written = stubClipboard();
    render({
      status: 'done',
      headline: 'Done',
      text: { value: 'aGVsbG8=', filename: 'out.txt', copyLabel: 'Copy result' },
    });
    const copy = button('Copy result');
    expect(copy?.textContent).toBe('Copy');
    click(copy);
    await settle();
    expect(written).toEqual(['aGVsbG8=']);
  });

  it('is absent for files that are not a single picture', () => {
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    expect(button(/^Copy/)).toBeUndefined();
    render({ status: 'done', headline: 'Done', outputs: photos });
    expect(button(/^Copy/)).toBeUndefined();
  });

  it('is absent for a picture where the browser cannot put pictures on the clipboard', () => {
    render({ status: 'done', headline: 'Done', outputs: [photos[0] as (typeof photos)[0]] });
    expect(button(/^Copy/)).toBeUndefined();
  });

  it('copies a summary when the result is figures', async () => {
    const written = stubClipboard();
    render({
      status: 'done',
      headline: 'Monthly payment 353.37',
      readout: { summary: () => 'Monthly payment: 353.37' },
    });
    expect(button(/^Save/)).toBeUndefined();
    click(button('Copy summary'));
    await settle();
    expect(written).toEqual(['Monthly payment: 353.37']);
  });
});

describe('Share', () => {
  it('is absent where the browser has no share sheet', () => {
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    expect(button(/^Share/)).toBeUndefined();
    expect(bar()?.textContent).not.toContain('share sheet');
  });

  it('is absent where the browser will not share this kind of file', () => {
    stubShare([], { refuse: /\.pdf$/ });
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    expect(button(/^Share/)).toBeUndefined();
  });

  it('hands the share sheet the files themselves: right names and types, no link, no text', async () => {
    const shared: Shared = [];
    stubShare(shared);
    render({ status: 'done', headline: 'Done', outputs: photos });
    click(button('Share 2 files'));
    await settle();
    expect(shared).toHaveLength(1);
    expect(Object.keys(shared[0] ?? {})).toEqual(['files']);
    expect(shared[0]?.files?.map((file) => [file.name, file.type])).toEqual([
      ['wide.png', 'image/png'],
      ['tall.png', 'image/png'],
    ]);
    expect(shared[0]?.files?.every((file) => file instanceof File)).toBe(true);
    expect(await shared[0]?.files?.[0]?.text()).toBe('aaaa');
  });

  it('shares text as text', async () => {
    const shared: Shared = [];
    stubShare(shared);
    render({ status: 'done', headline: 'Done', text: { value: 'hello', filename: 'out.txt' } });
    click(button('Share this text'));
    await settle();
    expect(shared).toEqual([{ text: 'hello' }]);
  });

  it('says what Share does until it has been used or the note is hidden, and remembers', async () => {
    const note = 'This site never receives it.';
    stubShare([]);
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    expect(bar()?.textContent).toContain(note);
    click(button('Hide this note'));
    expect(bar()?.textContent).not.toContain(note);

    window.localStorage.clear();
    render({ status: 'done', headline: 'Done', outputs: [pdf], label: 'again' });
    expect(bar()?.textContent).toContain(note);
    click(button('Share report-merged.pdf'));
    await settle();
    expect(bar()?.textContent).not.toContain(note);
    expect(JSON.stringify(window.localStorage)).toContain('share-note-seen');
    // Remembered as a yes or no. Nothing about the file is kept.
    expect(JSON.stringify(window.localStorage)).not.toContain('report');
  });

  it('keeps the note when the sheet was closed without sharing', async () => {
    stubShare([], { rejectWith: () => 'AbortError' });
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    click(button('Share report-merged.pdf'));
    await settle();
    expect(bar()?.textContent).toContain('This site never receives it.');
  });

  it('sends more than ten files as one ZIP', async () => {
    const shared: Shared = [];
    stubShare(shared);
    render({ status: 'done', headline: 'Done', outputs: pages(11), zipName: 'pages.zip' });
    click(button('Share 11 files as one ZIP, pages.zip'));
    await settle();
    expect(shared[0]?.files?.map((file) => [file.name, file.type])).toEqual([
      ['pages.zip', 'application/zip'],
    ]);
  });

  it('opens one share sheet however fast Share is pressed again', async () => {
    const shared: Shared = [];
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    // A sheet that stays open: a second share while it is would be refused by the browser.
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: (data: ShareData) => {
        shared.push(data);
        return new Promise(() => undefined);
      },
    });
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    click(button('Share report-merged.pdf'));
    click(button('Share report-merged.pdf'));
    await settle();
    expect(shared).toHaveLength(1);
  });

  it('asks for a second press when the browser gave up waiting for the ZIP', async () => {
    const shared: Shared = [];
    let attempts = 0;
    stubShare(shared, { rejectWith: () => (++attempts === 1 ? 'NotAllowedError' : undefined) });
    render({ status: 'done', headline: 'Done', outputs: pages(11), zipName: 'pages.zip' });
    click(button(/^Share 11 files/));
    await settle();
    const status = container.querySelector('[role="status"]');
    expect(status?.textContent).toBe('The ZIP is ready. Press Share again to send it.');

    // The archive is ready now, so this press reaches the share sheet at once.
    act(() => button(/^Share 11 files/)?.click());
    expect(shared).toHaveLength(2);
    await settle();
    expect(container.querySelector('[role="status"]')).toBeNull();
  });
});

describe('states', () => {
  const run = { onRunAgain: vi.fn(), runAgainLabel: 'Merge PDFs again' };

  it('working: progress and Cancel, and nothing to save yet', () => {
    const onCancel = vi.fn();
    render({
      status: 'working',
      headline: '',
      progress: 0.3,
      progressLabel: 'Page 12 of 40',
      onCancel,
      outputs: [pdf],
      ...run,
    });
    expect(heading()?.textContent).toBe('Page 12 of 40');
    const progress = container.querySelector('[role="progressbar"]');
    expect(progress?.getAttribute('aria-valuenow')).toBe('30');
    expect(buttons().map(nameOf)).toEqual(['Cancel']);
    click(button('Cancel'));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('Cancel becomes Save in the same spot: one element through the whole job', () => {
    render({ status: 'working', headline: '', onCancel: () => undefined });
    const spot = button('Cancel');
    render({ status: 'done', headline: 'Done', outputs: [pdf], onCancel: () => undefined });
    expect(button('Save report-merged.pdf, 8 B')).toBe(spot);
  });

  it('stale: says so, running again comes first and Save stays', () => {
    render({ status: 'stale', headline: '1 file done', outputs: [pdf], ...run });
    expect(heading()?.textContent).toBe('Made with your earlier settings. 1 file done');
    expect(buttons().filter(isPrimary).map(nameOf)).toEqual(['Merge PDFs again']);
    expect(button('Save report-merged.pdf, 8 B')).toBeDefined();
    click(button('Merge PDFs again'));
    expect(run.onRunAgain).toHaveBeenCalledOnce();
  });

  it('stale for another reason says that reason', () => {
    render({
      status: 'stale',
      headline: '1 file done',
      staleNote: '1 file has not been run yet.',
      outputs: [pdf],
    });
    expect(heading()?.textContent).toBe('1 file has not been run yet. 1 file done');
  });

  it('partial: leads to the problem, and Save still works', () => {
    const onShowProblem = vi.fn();
    render({
      status: 'partial',
      headline: '3 of 4 files done',
      detail: '1 failed',
      outputs: [pdf],
      onShowProblem,
    });
    click(button('Show the problem'));
    expect(onShowProblem).toHaveBeenCalledOnce();
    click(button('Save report-merged.pdf, 8 B'));
    expect(saved).toHaveLength(1);
  });

  it('failed: the error, in words, with a way out', () => {
    const onRunAgain = vi.fn();
    render({
      status: 'failed',
      headline: '',
      error: new ToolError('That file is not a PDF.'),
      onRunAgain,
    });
    expect(bar()).toBeNull();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'That file is not a PDF.',
    );
    click(button('Try again'));
    expect(onRunAgain).toHaveBeenCalledOnce();
  });
});

describe('focus and scrolling', () => {
  it('moves focus to the headline when a run ends with focus still on the button', () => {
    render({ status: 'working', headline: '', onCancel: () => undefined, takeFocus: true });
    expect(document.activeElement).toBe(button('Cancel'));
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    expect(document.activeElement).toBe(heading());
    expect(heading()?.getAttribute('tabindex')).toBe('-1');
  });

  it('leaves focus alone when the person has moved on', () => {
    const elsewhere = document.createElement('button');
    document.body.append(elsewhere);
    render({ status: 'working', headline: '', onCancel: () => undefined, takeFocus: true });
    elsewhere.focus();
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    expect(document.activeElement).toBe(elsewhere);
    elsewhere.remove();
  });

  it('does not take focus when the run was not started from the keyboard’s spot', () => {
    render({ status: 'working', headline: '', onCancel: () => undefined });
    expect(document.activeElement).toBe(document.body);
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    expect(document.activeElement).toBe(document.body);
  });

  it('keeps focus in the bar when it is run again from the bar', () => {
    const props: ResultBarProps = {
      status: 'done',
      headline: 'Done',
      outputs: [pdf],
      onCancel: () => undefined,
      onRunAgain: () => undefined,
    };
    render(props);
    button('Run again')?.focus();
    click(button('Run again'));
    render({ ...props, status: 'working' });
    expect(document.activeElement).toBe(button('Cancel'));
  });

  function place(top: number, bottom: number) {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      top,
      bottom,
    } as DOMRect);
  }

  it('on a phone, scrolls once to a result that finished off screen', () => {
    phone = true;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });
    place(1200, 1400);
    render({ status: 'working', headline: '' });
    expect(window.scrollTo).not.toHaveBeenCalled();
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    // The bar's top ends up a third of the way down the screen.
    expect(window.scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 900, behavior: 'smooth' });
    render({ status: 'done', headline: 'Done again', outputs: [pdf] });
    render({ status: 'stale', headline: 'Done', outputs: [pdf] });
    expect(window.scrollTo).toHaveBeenCalledOnce();
  });

  it('does not scroll a result that is already in view, or on a wide screen', () => {
    phone = true;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });
    place(300, 500);
    render({ status: 'working', headline: '' });
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    expect(window.scrollTo).not.toHaveBeenCalled();

    phone = false;
    place(1200, 1400);
    render({ status: 'working', headline: '' });
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it('scrolls without animation when motion is reduced', () => {
    phone = true;
    document.documentElement.dataset.motion = 'reduce';
    place(1200, 1400);
    render({ status: 'working', headline: '' });
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    expect(window.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'auto' }));
    delete document.documentElement.dataset.motion;
  });

  it('does not scroll for a result that was never run for, such as live text', () => {
    phone = true;
    place(1200, 1400);
    render({ status: 'done', headline: 'Done', text: { value: 'a', filename: 'a.txt' } });
    render({ status: 'done', headline: 'Done', text: { value: 'ab', filename: 'a.txt' } });
    expect(window.scrollTo).not.toHaveBeenCalled();
  });
});

describe('other ways to save', () => {
  const open = () => click(button('More ways to save'));
  const items = () => [...container.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  const png = new Blob(['png'], { type: 'image/png' });
  const picture = {
    status: 'done' as const,
    headline: 'Code ready',
    image: { filename: 'code.png', blob: () => png },
    alternatives: [
      {
        label: 'Save as JPG',
        filename: 'code.jpg',
        content: () => new Blob(['jpg'], { type: 'image/jpeg' }),
      },
      {
        label: 'Save as SVG',
        filename: 'code.svg',
        mime: 'image/svg+xml',
        content: async () => '<svg/>',
      },
    ],
  };

  it('lists the other formats under the caret, in the order given, and Save stays the first', async () => {
    render(picture);
    expect(button('Save code.png')?.textContent).toBe('Save');
    open();
    expect(items().map((item) => item.textContent)).toEqual(['Save as JPG', 'Save as SVG']);
    click(items()[0]);
    await settle();
    expect(saved.map((file) => [file.name, file.blob.type])).toEqual([['code.jpg', 'image/jpeg']]);
  });

  it('saves a format that is text as a text file of its type', async () => {
    render(picture);
    open();
    click(items()[1]);
    await settle();
    expect(saved[0]?.name).toBe('code.svg');
    expect(saved[0]?.blob.type).toBe('image/svg+xml;charset=utf-8');
    expect(await saved[0]?.blob.text()).toBe('<svg/>');
  });

  it('keeps a new name across formats: the name typed, each format’s own extension', async () => {
    render(picture);
    click(button('Rename code.png'));
    const field = container.querySelector<HTMLInputElement>('input');
    if (!field) throw new Error('no rename field');
    type(field, 'front door');
    press(field, 'Enter');
    act(() => field.form?.requestSubmit());
    open();
    click(items()[1]);
    await settle();
    expect(saved.map((file) => file.name)).toEqual(['front door.svg']);
  });

  it('survives a format that cannot be made: nothing is saved and the bar is still usable', async () => {
    render({
      ...picture,
      alternatives: [
        {
          label: 'Save as WEBP',
          filename: 'code.webp',
          failed: 'This browser could not save a WEBP file',
          content: () => {
            throw new Error('unsupported');
          },
        },
      ],
    });
    open();
    click(items()[0]);
    await settle();
    expect(saved).toEqual([]);
    click(button('Save code.png'));
    await settle();
    expect(saved.map((file) => file.name)).toEqual(['code.png']);
  });

  it('is not offered when there is nothing to save, or while work is under way', () => {
    render({ status: 'done', headline: 'Done', readout: { summary: 'x' } });
    expect(button('More ways to save')).toBeUndefined();
    render({ ...picture, status: 'working', onCancel: () => undefined });
    expect(button('More ways to save')).toBeUndefined();
  });
});

describe('a tool that says why', () => {
  // What a canvas throws where fingerprinting protection alters its pixels.
  const reason = "This browser's fingerprinting protection is changing the picture's pixels.";
  const refused = () => Promise.reject<Blob>(new ToolError(reason));
  const said = () => vi.mocked(toast).mock.calls.map(([message, options]) => [message, options]);
  const picture = {
    status: 'done' as const,
    headline: 'Image ready',
    image: { filename: 'card.png', blob: refused },
  };

  it('Save gives the tool’s reason, and its own words for anything else', async () => {
    render(picture);
    click(button('Save card.png'));
    await settle();
    expect(saved).toEqual([]);
    expect(said()).toEqual([[reason, { tone: 'danger' }]]);

    vi.mocked(toast).mockClear();
    render({
      ...picture,
      image: { filename: 'card.png', blob: () => Promise.reject<Blob>(new Error('boom')) },
    });
    click(button('Save card.png'));
    await settle();
    expect(said()).toEqual([['That could not be saved', { tone: 'danger' }]]);
  });

  it('another format gives the tool’s reason before the words it was given for a failure', async () => {
    const alternative = { label: 'Save as JPG', filename: 'card.jpg', failed: 'No JPG here' };
    render({ ...picture, alternatives: [{ ...alternative, content: refused }] });
    click(button('More ways to save'));
    click(container.querySelector('[role="menuitem"]'));
    await settle();
    expect(said()).toEqual([[reason, { tone: 'danger' }]]);

    vi.mocked(toast).mockClear();
    render({
      ...picture,
      alternatives: [{ ...alternative, content: () => Promise.reject<Blob>(new Error('boom')) }],
    });
    click(button('More ways to save'));
    click(container.querySelector('[role="menuitem"]'));
    await settle();
    expect(said()).toEqual([['No JPG here', { tone: 'danger' }]]);
  });

  it('Copy does not blame the clipboard for a picture that could not be made', async () => {
    const written: unknown[] = [];
    vi.stubGlobal(
      'ClipboardItem',
      class {
        constructor(readonly parts: Record<string, Promise<Blob>>) {}
      },
    );
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        // As a browser does: the write fails when the picture it was promised does.
        write: async ([item]: { parts: Record<string, Promise<Blob>> }[]) => {
          written.push(await item?.parts['image/png']);
        },
      },
    });
    render(picture);
    click(button('Copy image'));
    await settle();
    expect(written).toEqual([]);
    expect(said()).toEqual([[reason, { tone: 'danger' }]]);

    // The clipboard itself refusing is still said as that.
    vi.mocked(toast).mockClear();
    const png = new Blob(['png'], { type: 'image/png' });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { write: () => Promise.reject(new DOMException('no', 'NotAllowedError')) },
    });
    render({ ...picture, image: { filename: 'card.png', blob: () => png } });
    click(button('Copy image'));
    await settle();
    expect(said()).toEqual([['Copying was blocked by the browser', { tone: 'danger' }]]);
    vi.unstubAllGlobals();
  });

  it('Share and Save or share give the tool’s reason when the picture cannot be made', async () => {
    const shared: Shared = [];
    stubShare(shared);
    render(picture);
    click(button('Share card.png'));
    await settle();
    expect(shared).toEqual([]);
    expect(said()).toEqual([[reason, { tone: 'danger' }]]);

    vi.mocked(toast).mockClear();
    onDevice(IPHONE);
    render(picture);
    click(button('Save or share card.png'));
    await settle();
    expect(shared).toEqual([]);
    expect(saved).toEqual([]);
    expect(said()).toEqual([[reason, { tone: 'danger' }]]);
  });
});

describe('Print', () => {
  it('is there when the tool can print, with its word, and prints', () => {
    const onPrint = vi.fn();
    render({ status: 'done', headline: 'Payment: 353.37', readout: { summary: 'x' }, onPrint });
    expect(button('Print')?.textContent).toBe('Print');
    click(button('Print'));
    expect(onPrint).toHaveBeenCalledTimes(1);
    // Copy summary stays the one filled button.
    expect(buttons().filter(isPrimary).map(nameOf)).toEqual(['Copy summary']);
  });

  it('is absent otherwise, and while work is under way', () => {
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    expect(button('Print')).toBeUndefined();
    render({ status: 'working', headline: '', onPrint: () => undefined });
    expect(button('Print')).toBeUndefined();
  });
});

describe('Ctrl or Command with S', () => {
  function keydown(init: KeyboardEventInit, target: EventTarget = document.body) {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    act(() => {
      target.dispatchEvent(event);
    });
    return event;
  }

  it('saves the result from anywhere on the page, and keeps the browser’s own dialog away', () => {
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    const event = keydown({ key: 's', ctrlKey: true });
    expect(event.defaultPrevented).toBe(true);
    expect(saved.map((file) => file.name)).toEqual(['report-merged.pdf']);
    keydown({ key: 'S', metaKey: true });
    expect(saved).toHaveLength(2);
  });

  it('saves text and several files the way the button does', async () => {
    render({ status: 'done', headline: 'Done', text: { value: 'hello', filename: 'out.txt' } });
    keydown({ key: 's', ctrlKey: true });
    expect(saved.map((file) => file.name)).toEqual(['out.txt']);
    render({ status: 'done', headline: 'Done', outputs: photos, zipName: 'photos.zip' });
    keydown({ key: 's', ctrlKey: true });
    await settle();
    expect(saved.map((file) => file.name)).toEqual(['out.txt', 'photos.zip']);
  });

  it('is left to the browser while there is nothing to save', () => {
    render({ status: 'working', headline: '', onCancel: () => undefined });
    expect(keydown({ key: 's', ctrlKey: true }).defaultPrevented).toBe(false);
    render({ status: 'failed', headline: '', error: new ToolError('No.') });
    expect(keydown({ key: 's', ctrlKey: true }).defaultPrevented).toBe(false);
    // Figures have a summary to copy and no file: there is nothing for Save to mean.
    render({ status: 'done', headline: 'Done', readout: { summary: 'x' } });
    expect(keydown({ key: 's', ctrlKey: true }).defaultPrevented).toBe(false);
    expect(saved).toEqual([]);
  });

  it('is left alone when something else has already taken the key, or other keys are held', () => {
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    const editor = document.createElement('textarea');
    editor.addEventListener('keydown', (event) => event.preventDefault());
    container.append(editor);
    keydown({ key: 's', ctrlKey: true }, editor);
    keydown({ key: 's', ctrlKey: true, shiftKey: true });
    keydown({ key: 's', ctrlKey: true, altKey: true });
    keydown({ key: 's' });
    expect(saved).toEqual([]);
  });

  it('is left alone inside a dialog, another menu or an editable region', () => {
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    for (const [tag, attr, value] of [
      ['dialog', 'open', ''],
      ['div', 'role', 'dialog'],
      ['div', 'role', 'alertdialog'],
      ['div', 'role', 'menu'],
      ['div', 'contenteditable', 'true'],
    ] as const) {
      const host = document.createElement(tag);
      host.setAttribute(attr, value);
      const child = document.createElement('input');
      host.append(child);
      container.append(host);
      const event = keydown({ key: 's', ctrlKey: true }, child);
      expect(event.defaultPrevented).toBe(false);
      host.remove();
    }
    expect(saved).toEqual([]);
  });

  it('still saves when focus is inside the bar’s own More ways to save menu', () => {
    render({
      status: 'done',
      headline: 'Done',
      outputs: [pdf],
      alternatives: [{ label: 'Save as PNG', filename: 'report.png', content: () => pdf.blob }],
    });
    const more = button('More ways to save');
    expect(more).not.toBeNull();
    act(() => more?.click());
    const item = container.querySelector<HTMLButtonElement>('[role="menu"] [role="menuitem"]');
    expect(item).not.toBeNull();
    act(() => item?.focus());
    const event = keydown({ key: 's', ctrlKey: true }, item ?? document.body);
    expect(event.defaultPrevented).toBe(true);
    expect(saved.map((file) => file.name)).toEqual(['report-merged.pdf']);
  });

  it('does not save over and over while the keys are held down', () => {
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    keydown({ key: 's', ctrlKey: true });
    const held = keydown({ key: 's', ctrlKey: true, repeat: true });
    expect(held.defaultPrevented).toBe(true);
    expect(saved).toHaveLength(1);
  });

  it('with two results on a page, saves the one holding the focus, or else the first', () => {
    const second = document.createElement('div');
    document.body.append(second);
    const other = createRoot(second);
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    act(() =>
      other.render(
        createElement(ResultBar, {
          status: 'done',
          headline: 'Done',
          text: { value: 'two', filename: 'second.txt' },
        }),
      ),
    );
    keydown({ key: 's', ctrlKey: true });
    expect(saved.map((file) => file.name)).toEqual(['report-merged.pdf']);
    const inSecond = second.querySelector<HTMLButtonElement>('button');
    act(() => inSecond?.focus());
    keydown({ key: 's', ctrlKey: true }, inSecond ?? document.body);
    expect(saved.map((file) => file.name)).toEqual(['report-merged.pdf', 'second.txt']);
    act(() => other.unmount());
    second.remove();
  });

  it('is named in the Save button’s tooltip where a keyboard is likely, and only there', () => {
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    const save = () => button('Save report-merged.pdf, 8 B');
    expect(save()?.getAttribute('aria-keyshortcuts')).toBe('Control+S Meta+S');
    expect(save()?.hasAttribute('title')).toBe(false);
    act(() => root.unmount());
    keyboard = true;
    root = createRoot(container);
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    expect(save()?.getAttribute('title')).toBe('Save (Ctrl+S)');
  });

  it('names the keys that run the tool on the run-again button when it is told them', () => {
    render({
      status: 'done',
      headline: 'Done',
      outputs: [pdf],
      onRunAgain: () => undefined,
      runAgainLabel: 'Merge PDFs again',
      runShortcut: 'Ctrl+Enter',
    });
    const again = button('Merge PDFs again');
    expect(again?.getAttribute('title')).toBe('Merge PDFs again (Ctrl+Enter)');
    expect(again?.getAttribute('aria-keyshortcuts')).toBe('Control+Enter Meta+Enter');
  });
});

describe('on an iPhone or iPad', () => {
  const open = () => click(button('More ways to save'));
  const items = () => [...container.querySelectorAll<HTMLElement>('[role="menuitem"]')];

  it('the one button is Save or share: it opens the share sheet with the file itself', async () => {
    const shared: Shared = [];
    stubShare(shared);
    onDevice(IPHONE);
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    const main = button('Save or share report-merged.pdf, 8 B');
    expect(main?.textContent).toBe('Save or share');
    expect(isPrimary(main as Element)).toBe(true);
    // One button, not two that do the same thing.
    expect(button('Share report-merged.pdf')).toBeUndefined();
    click(main);
    // Nothing was awaited between the tap and the sheet.
    expect(shared).toHaveLength(1);
    await settle();
    expect(Object.keys(shared[0] ?? {})).toEqual(['files']);
    expect(shared[0]?.files?.map((file) => [file.name, file.type, file instanceof File])).toEqual([
      ['report-merged.pdf', 'application/pdf', true],
    ]);
    expect(saved).toEqual([]);
  });

  it('says what the button does, in its own words, until it has been used', async () => {
    stubShare([]);
    onDevice(IPHONE);
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    expect(bar()?.textContent).toContain('Save or share opens your device’s own share sheet');
    expect(bar()?.textContent).toContain('This site never receives it.');
    click(button(/^Save or share/));
    await settle();
    expect(bar()?.textContent).not.toContain('This site never receives it.');
  });

  it('keeps a plain download one step away, under the caret', async () => {
    const shared: Shared = [];
    stubShare(shared);
    onDevice(IPHONE);
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    open();
    expect(items().map((item) => item.textContent)).toEqual(['Download instead']);
    click(items()[0]);
    await settle();
    expect(saved.map((file) => file.name)).toEqual(['report-merged.pdf']);
    expect(shared).toEqual([]);
  });

  it('downloads after all if the share sheet cannot be opened, and not if it was only closed', async () => {
    let ending: string | undefined = 'DataError';
    stubShare([], { rejectWith: () => ending });
    onDevice(IPHONE);
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    click(button(/^Save or share/));
    await settle();
    expect(saved.map((file) => file.name)).toEqual(['report-merged.pdf']);
    ending = 'AbortError';
    click(button(/^Save or share/));
    await settle();
    expect(saved).toHaveLength(1);
  });

  it('several files go as the files, and past ten as one ZIP packed ahead of the tap', async () => {
    const shared: Shared = [];
    stubShare(shared);
    onDevice(IPHONE);
    render({ status: 'done', headline: 'Done', outputs: photos, zipName: 'photos.zip' });
    click(button('Save or share 2 files'));
    expect(shared[0]?.files?.map((file) => file.name)).toEqual(['wide.png', 'tall.png']);
    await settle();

    render({ status: 'done', headline: 'Done', outputs: pages(11), zipName: 'pages.zip' });
    await settle();
    click(button(/^Save or share all as one ZIP: pages\.zip, 11 files/));
    // The archive was ready: the sheet opens in the same turn as the tap.
    expect(shared).toHaveLength(2);
    expect(shared[1]?.files?.map((file) => [file.name, file.type])).toEqual([
      ['pages.zip', 'application/zip'],
    ]);
    await settle();
  });

  it('Command with S opens the same sheet', async () => {
    const shared: Shared = [];
    stubShare(shared);
    onDevice(IPHONE);
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    act(() => {
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 's', metaKey: true, bubbles: true, cancelable: true }),
      );
    });
    await settle();
    expect(shared).toHaveLength(1);
    expect(saved).toEqual([]);
  });

  it('is plain Save where the browser there cannot share files', () => {
    onDevice(IPHONE);
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    expect(button('Save report-merged.pdf, 8 B')?.textContent).toBe('Save');
    expect(button(/^Save or share/)).toBeUndefined();
  });

  it('text keeps Save, Copy and Share: there is no file a download would open', () => {
    stubShare([]);
    onDevice(IPHONE);
    render({ status: 'done', headline: 'Done', text: { value: 'hello', filename: 'out.txt' } });
    expect(button('Save out.txt, 5 B')).toBeDefined();
    expect(button('Share this text')).toBeDefined();
    expect(button(/^Save or share/)).toBeUndefined();
  });

  it('is not what an Android phone gets: Save downloads there, and Share is its own button', () => {
    stubShare([]);
    onDevice(ANDROID);
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    expect(button('Save report-merged.pdf, 8 B')).toBeDefined();
    expect(button('Share report-merged.pdf')).toBeDefined();
  });
});

describe('a picture is made ahead of the tap', () => {
  const png = () => new Blob(['pixels'], { type: 'image/png' });

  async function rest() {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
  }

  it('Share waits for the picture, then hands it over in the same turn as the tap', async () => {
    vi.useFakeTimers();
    const shared: Shared = [];
    stubShare(shared);
    const blob = vi.fn(png);
    render({
      status: 'done',
      headline: 'Code ready',
      image: { filename: 'code.png', blob, version: 1 },
    });
    expect(button('Share code.png')?.disabled).toBe(true);
    await rest();
    expect(blob).toHaveBeenCalledTimes(1);
    expect(button('Share code.png')?.disabled).toBe(false);
    click(button('Share code.png'));
    expect(shared).toHaveLength(1);
    expect(shared[0]?.files?.map((file) => [file.name, file.type])).toEqual([
      ['code.png', 'image/png'],
    ]);
    // The file made earlier was used: the picture was not encoded again for the tap.
    expect(blob).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('makes it again when the picture changes, and not for every frame of a drag', async () => {
    vi.useFakeTimers();
    stubShare([]);
    const blob = vi.fn(png);
    const at = (version: number) =>
      render({
        status: 'done',
        headline: 'Code ready',
        image: { filename: 'code.png', blob, version },
      });
    at(1);
    await rest();
    at(2);
    expect(button('Share code.png')?.disabled).toBe(true);
    at(3);
    at(4);
    await rest();
    expect(blob).toHaveBeenCalledTimes(2);
    expect(button('Share code.png')?.disabled).toBe(false);
    vi.useRealTimers();
  });

  it('on an iPhone the one button waits the same way', async () => {
    vi.useFakeTimers();
    const shared: Shared = [];
    stubShare(shared);
    onDevice(IPHONE);
    render({
      status: 'done',
      headline: 'Code ready',
      image: { filename: 'code.png', blob: png, version: 'a' },
    });
    expect(button('Save or share code.png')?.disabled).toBe(true);
    await rest();
    expect(button('Save or share code.png')?.disabled).toBe(false);
    click(button('Save or share code.png'));
    expect(shared).toHaveLength(1);
    vi.useRealTimers();
  });

  it('on an iPhone or iPad, Command with S waits for the picture instead of downloading it', async () => {
    vi.useFakeTimers();
    try {
      const shared: Shared = [];
      stubShare(shared);
      onDevice(IPHONE);
      render({
        status: 'done',
        headline: 'Code ready',
        image: { filename: 'code.png', blob: png, version: 'a' },
      });
      const press = () => {
        const event = new KeyboardEvent('keydown', {
          key: 's',
          metaKey: true,
          bubbles: true,
          cancelable: true,
        });
        act(() => {
          document.body.dispatchEvent(event);
        });
        return event;
      };
      // While the picture is still being made, the shortcut stays quiet rather than downloading.
      expect(press().defaultPrevented).toBe(true);
      await act(async () => {
        await Promise.resolve();
      });
      expect(saved).toEqual([]);
      expect(shared).toEqual([]);
      // Once the picture is ready, the same shortcut opens the share sheet.
      await rest();
      press();
      expect(shared).toHaveLength(1);
      expect(saved).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('still shares a picture that could not be made ahead, by making it at the tap', async () => {
    vi.useFakeTimers();
    const shared: Shared = [];
    stubShare(shared);
    let fail = true;
    const blob = () => {
      if (fail) throw new Error('not yet');
      return png();
    };
    render({
      status: 'done',
      headline: 'Code ready',
      image: { filename: 'code.png', blob, version: 1 },
    });
    await rest();
    expect(button('Share code.png')?.disabled).toBe(false);
    fail = false;
    click(button('Share code.png'));
    await rest();
    expect(shared).toHaveLength(1);
    vi.useRealTimers();
  });

  it('is not done where nothing can be shared, or when no version is given', async () => {
    vi.useFakeTimers();
    const blob = vi.fn(png);
    render({
      status: 'done',
      headline: 'Code ready',
      image: { filename: 'code.png', blob, version: 1 },
    });
    await rest();
    expect(blob).not.toHaveBeenCalled();
    stubShare([]);
    act(() => root.unmount());
    root = createRoot(container);
    render({ status: 'done', headline: 'Code ready', image: { filename: 'code.png', blob } });
    await rest();
    expect(blob).not.toHaveBeenCalled();
    expect(button('Share code.png')?.disabled).toBe(false);
    vi.useRealTimers();
  });
});

describe('the next row', () => {
  it('is absent until the tool page supplies next tools, and holds no place meanwhile', () => {
    render({ status: 'done', headline: 'Done', outputs: [pdf] });
    expect(container.querySelector('a')).toBeNull();
    const without = bar()?.children.length;
    expect(bar()?.textContent).not.toContain('Next');
    render({ status: 'done', headline: 'Done', outputs: [pdf], next: [] });
    expect(container.querySelector('a')).toBeNull();
    // Not an empty row waiting to be filled: the bar has no element for it at all.
    expect(bar()?.children.length).toBe(without);
    expect(bar()?.lastElementChild?.querySelector('button')).not.toBeNull();
    expect([...(bar()?.children ?? [])].every((child) => child.textContent !== '')).toBe(true);
  });

  it('links to at most three tools, each named for what it does with this file', () => {
    const onNext = vi.fn();
    const next = ['compress-pdf', 'number-pages', 'split-pdf', 'protect-pdf'].map((slug) => ({
      id: `pdf/${slug}`,
      title: slug === 'compress-pdf' ? 'Compress PDF' : slug,
      action: slug === 'compress-pdf' ? 'Compress' : slug,
    }));
    render({ status: 'done', headline: 'Done', outputs: [pdf], next, onNext });
    const links = [...container.querySelectorAll('a')];
    expect(links).toHaveLength(3);
    expect(links[0]?.getAttribute('href')).toBe('/pdf/compress-pdf/');
    expect(links[0]?.textContent).toBe('Compress');
    expect(nameOf(links[0] as Element)).toBe('Compress: send report-merged.pdf to Compress PDF');
    // Dispatched rather than clicked, and stopped short of following the link.
    links[0]?.addEventListener('click', (event) => event.preventDefault());
    act(() => {
      links[0]?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(onNext).toHaveBeenCalledWith(next[0], expect.anything());
  });
});

describe('ZIP cache cleanup', () => {
  it('clears the cached ZIP when transitioning to working and rebuilds on the next save', async () => {
    const zipMock = vi.mocked(zipFiles);
    zipMock.mockClear();

    render({ status: 'done', headline: '2 files done', outputs: photos, zipName: 'photos.zip' });
    click(button(/^Save all as ZIP/));
    await settle();
    expect(zipMock).toHaveBeenCalledTimes(1);

    // Repeating Save for the same outputs reuses the cached archive.
    click(button(/^Save all as ZIP/));
    await settle();
    expect(zipMock).toHaveBeenCalledTimes(1);

    // Transitioning to working releases the cached archive.
    render({
      status: 'working',
      headline: '',
      outputs: photos,
      onCancel: () => undefined,
    });
    render({ status: 'done', headline: '2 files done', outputs: photos, zipName: 'photos.zip' });
    click(button(/^Save all as ZIP/));
    await settle();
    expect(zipMock).toHaveBeenCalledTimes(2);
  });

  it('clears the cached ZIP when outputs shrink to one file or empty', async () => {
    const zipMock = vi.mocked(zipFiles);
    zipMock.mockClear();

    render({ status: 'done', headline: '2 files done', outputs: photos, zipName: 'photos.zip' });
    click(button(/^Save all as ZIP/));
    await settle();
    expect(zipMock).toHaveBeenCalledTimes(1);

    // Dropping to a single file releases the previous archive.
    render({ status: 'done', headline: '1 file done', outputs: [pdf] });
    render({ status: 'done', headline: '2 files done', outputs: photos, zipName: 'photos.zip' });
    click(button(/^Save all as ZIP/));
    await settle();
    expect(zipMock).toHaveBeenCalledTimes(2);

    // Dropping to zero files also releases the archive.
    render({ status: 'done', headline: 'Done', outputs: [] });
    render({ status: 'done', headline: '2 files done', outputs: photos, zipName: 'photos.zip' });
    click(button(/^Save all as ZIP/));
    await settle();
    expect(zipMock).toHaveBeenCalledTimes(3);
  });

  it('aborts an in-flight archive on working, single-file, and unmount, and ignores stale resolutions', async () => {
    const zipMock = vi.mocked(zipFiles);
    zipMock.mockClear();

    const shared: Shared = [];
    stubShare(shared);
    onDevice(IPHONE);

    let resolveStale: (blob: Blob) => void = () => undefined;
    let firstSignal: AbortSignal | undefined;
    let secondSignal: AbortSignal | undefined;
    const staleBlob = new Blob(['stale-zip'], { type: 'application/zip' });
    const freshBlob = new Blob(['fresh-zip'], { type: 'application/zip' });

    const eleven = pages(11);
    zipMock
      .mockImplementationOnce((_files, options) => {
        firstSignal = options?.signal;
        return new Promise<Blob>((resolve) => {
          resolveStale = resolve;
        });
      })
      .mockImplementationOnce((_files, options) => {
        secondSignal = options?.signal;
        return Promise.resolve(freshBlob);
      });

    // iPhone packs >10 files ahead of the tap.
    render({ status: 'done', headline: '11 files done', outputs: eleven, zipName: 'pages.zip' });
    expect(zipMock).toHaveBeenCalledTimes(1);
    expect(firstSignal?.aborted).toBe(false);

    // Transition to working aborts the in-flight archive and clears zip.current.
    render({
      status: 'working',
      headline: '',
      outputs: eleven,
      onCancel: () => undefined,
    });
    expect(firstSignal?.aborted).toBe(true);

    // Even if the stale archive resolves late, it cannot repopulate `made`.
    resolveStale(staleBlob);
    await settle();

    // Returning to done triggers a fresh packAhead and shares the fresh archive, never the stale one.
    render({ status: 'done', headline: '11 files done', outputs: eleven, zipName: 'pages.zip' });
    await settle();
    expect(zipMock).toHaveBeenCalledTimes(2);
    expect(secondSignal?.aborted).toBe(false);

    click(button(/^Save or share all as one ZIP/));
    expect(shared).toHaveLength(1);
    await settle();
    expect(await shared[0]?.files?.[0]?.text()).toBe('fresh-zip');

    // Unmount also aborts any in-flight archive.
    let unmountSignal: AbortSignal | undefined;
    zipMock.mockImplementationOnce((_files, options) => {
      unmountSignal = options?.signal;
      return new Promise<Blob>(() => undefined);
    });
    render({ status: 'done', headline: '12 files done', outputs: pages(12), zipName: 'more.zip' });
    expect(unmountSignal?.aborted).toBe(false);
    act(() => root.unmount());
    expect(unmountSignal?.aborted).toBe(true);
    root = createRoot(container);
  });
});
