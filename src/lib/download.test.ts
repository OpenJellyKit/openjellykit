// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canSaveAs, downloadEach, saveAs, setDragDownload } from './download';

/*
 * The ways a result leaves the page besides the plain download: several files
 * one by one, the browser's save dialog where it has one, and a drag to the
 * desktop. The browser's parts are stood in for; what is asserted is what the
 * browser is asked to do.
 */

type Saved = { name: string; href: string };

let saved: Saved[];
let urls: Map<string, Blob>;
let revoked: string[];

beforeEach(() => {
  saved = [];
  urls = new Map();
  revoked = [];
  let next = 0;
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: (blob: Blob) => {
        const url = `blob:test/${++next}`;
        urls.set(url, blob);
        return url;
      },
      revokeObjectURL: (url: string) => void revoked.push(url),
    }),
  );
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push({ name: this.download, href: this.href });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
});

const file = (name: string, text = name) => ({ name, blob: new Blob([text]) });

describe('downloadEach', () => {
  it('saves every file, in order, under its own name', async () => {
    const count = await downloadEach([file('a.png'), file('b.png'), file('c.png')], { gapMs: 0 });
    expect(count).toBe(3);
    expect(saved.map((entry) => entry.name)).toEqual(['a.png', 'b.png', 'c.png']);
    expect(await urls.get(saved[1]?.href ?? '')?.text()).toBe('b.png');
  });

  it('drops folders from names and keeps two files with one name apart', async () => {
    await downloadEach([file('one/page.png'), file('two/page.png')], { gapMs: 0 });
    expect(saved.map((entry) => entry.name)).toEqual(['page.png', 'page (2).png']);
  });

  it('leaves a gap between downloads so the browser does not drop any', async () => {
    vi.useFakeTimers();
    const done = downloadEach([file('a.png'), file('b.png')], { gapMs: 300 });
    await vi.advanceTimersByTimeAsync(0);
    expect(saved).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(299);
    expect(saved).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(saved).toHaveLength(2);
    await expect(done).resolves.toBe(2);
  });

  it('stops when it is cancelled, and says how many it started', async () => {
    const abort = new AbortController();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => abort.abort());
    await expect(
      downloadEach([file('a.png'), file('b.png'), file('c.png')], {
        gapMs: 0,
        signal: abort.signal,
      }),
    ).resolves.toBe(1);
  });

  it('does nothing with no files', async () => {
    await expect(downloadEach([])).resolves.toBe(0);
    expect(saved).toHaveLength(0);
  });
});

describe('saveAs', () => {
  function picker(outcome: 'pick' | 'close' | 'refuse' | 'disk-full') {
    const written: Blob[] = [];
    const asked: string[] = [];
    (window as { showSaveFilePicker?: unknown }).showSaveFilePicker = async (options: {
      suggestedName: string;
    }) => {
      asked.push(options.suggestedName);
      if (outcome === 'close') throw new DOMException('stand-in', 'AbortError');
      if (outcome === 'refuse') throw new DOMException('stand-in', 'SecurityError');
      return {
        createWritable: async () => ({
          write: async (data: Blob) => {
            if (outcome === 'disk-full') throw new DOMException('stand-in', 'QuotaExceededError');
            written.push(data);
          },
          close: async () => undefined,
        }),
      };
    };
    return { written, asked };
  }

  it('is not offered where the browser has no save dialog', async () => {
    expect(canSaveAs()).toBe(false);
    await expect(saveAs('a.zip', new Blob(['x']))).resolves.toBe('unsupported');
  });

  it('opens the dialog with the name, then writes the file where the person chose', async () => {
    const { written, asked } = picker('pick');
    expect(canSaveAs()).toBe(true);
    await expect(saveAs('out/pages.zip', new Blob(['PK']))).resolves.toBe('saved');
    expect(asked).toEqual(['pages.zip']);
    expect(await written[0]?.text()).toBe('PK');
  });

  it('opens the dialog before the file is made, while the click still counts', async () => {
    const order: string[] = [];
    (window as { showSaveFilePicker?: unknown }).showSaveFilePicker = async () => {
      order.push('dialog');
      return {
        createWritable: async () => ({
          write: async () => void order.push('write'),
          close: async () => undefined,
        }),
      };
    };
    await saveAs('a.zip', async () => {
      order.push('make');
      return new Blob(['x']);
    });
    expect(order).toEqual(['dialog', 'make', 'write']);
  });

  it('never makes the file when the dialog is closed', async () => {
    picker('close');
    const make = vi.fn(async () => new Blob(['x']));
    await expect(saveAs('a.zip', make)).resolves.toBe('cancelled');
    expect(make).not.toHaveBeenCalled();
  });

  it('reports a failure instead of throwing', async () => {
    picker('refuse');
    await expect(saveAs('a.zip', new Blob(['x']))).resolves.toBe('failed');
    picker('disk-full');
    await expect(saveAs('a.zip', new Blob(['x']))).resolves.toBe('failed');
    picker('pick');
    await expect(
      saveAs('a.zip', async () => {
        throw new Error('stand-in: the archive could not be made');
      }),
    ).resolves.toBe('failed');
  });

  it('aborts the writable stream when writing fails so no swap file is left behind', async () => {
    const abort = vi.fn(async () => undefined);
    const close = vi.fn(async () => undefined);
    (window as { showSaveFilePicker?: unknown }).showSaveFilePicker = async () => ({
      createWritable: async () => ({
        write: async () => {
          throw new DOMException('stand-in', 'QuotaExceededError');
        },
        close,
        abort,
      }),
    });
    await expect(saveAs('a.zip', new Blob(['x']))).resolves.toBe('failed');
    expect(abort).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();

    // Still resolves to failed even if abort itself rejects.
    const failingAbort = vi.fn(async () => {
      throw new Error('abort failed');
    });
    (window as { showSaveFilePicker?: unknown }).showSaveFilePicker = async () => ({
      createWritable: async () => ({
        write: async () => {
          throw new Error('write failed');
        },
        close,
        abort: failingAbort,
      }),
    });
    await expect(saveAs('a.zip', new Blob(['x']))).resolves.toBe('failed');
    expect(failingAbort).toHaveBeenCalledTimes(1);
  });
});

describe('setDragDownload', () => {
  it('describes the file as type, name and an address in this tab’s memory', async () => {
    const data = new Map<string, string>();
    const release = setDragDownload(
      { setData: (format, value) => void data.set(format, value) },
      new Blob(['%PDF'], { type: 'application/pdf' }),
      'docs/report-merged.pdf',
    );
    const [type, name, ...rest] = (data.get('DownloadURL') ?? '').split(':');
    const url = rest.join(':');
    expect(type).toBe('application/pdf');
    expect(name).toBe('report-merged.pdf');
    expect(url).toMatch(/^blob:/);
    expect(await urls.get(url)?.text()).toBe('%PDF');
    expect(revoked).toEqual([]);
    release();
    expect(revoked).toEqual([url]);
  });

  it('keeps a colon in the name from cutting the description short', () => {
    const data = new Map<string, string>();
    setDragDownload(
      { setData: (format, value) => void data.set(format, value) },
      new Blob(['x']),
      'notes 12:30.txt',
    );
    expect(data.get('DownloadURL')).toMatch(/^application\/octet-stream:notes 12-30\.txt:blob:/);
  });

  it('does nothing without a drag to attach to, or when the browser refuses the format', () => {
    expect(() => setDragDownload(null, new Blob(['x']), 'a.txt')()).not.toThrow();
    expect(urls.size).toBe(0);
    const release = setDragDownload(
      {
        setData: () => {
          throw new Error('stand-in');
        },
      },
      new Blob(['x']),
      'a.txt',
    );
    expect(() => release()).not.toThrow();
  });
});
