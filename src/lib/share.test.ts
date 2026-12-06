import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  canShare,
  canShareFiles,
  fileShareData,
  share,
  shareFiles,
  shareLink,
  sharePlan,
  shareText,
  toFile,
} from './share';

/*
 * Each browser's share behaviour, stood in for by a navigator that answers the
 * way that browser does. The functions under test must agree with the browser
 * about what can be shared, hand over the files themselves, and never throw.
 */

type Shared = ShareData[];

function fail(name: string): Promise<never> {
  return Promise.reject(new DOMException('stand-in', name));
}

/** Chromium on Android: shares what it lists, refuses the file types it does not know. */
function chromiumAndroid(shared: Shared) {
  const allowed = /\.(png|jpe?g|webp|gif|pdf|txt|csv|mp3|mp4|wav|webm|svg|html?)$/i;
  return {
    canShare: (data?: ShareData) =>
      !data?.files ||
      (data.files.length > 0 && data.files.every((file) => allowed.test(file.name))),
    share: async (data: ShareData) => {
      shared.push(data);
    },
  };
}

/** Safari: shares any file, and rejects with AbortError when the sheet is closed. */
function safari(shared: Shared, ending: 'pick' | 'close' | 'no-gesture' = 'pick') {
  return {
    canShare: () => true,
    share: (data: ShareData) => {
      shared.push(data);
      if (ending === 'close') return fail('AbortError');
      if (ending === 'no-gesture') return fail('NotAllowedError');
      return Promise.resolve();
    },
  };
}

/** Firefox on Android: a share sheet for text and links, none for files. */
function firefoxAndroid(shared: Shared) {
  return {
    canShare: (data?: ShareData) => !data?.files,
    share: async (data: ShareData) => {
      shared.push(data);
    },
  };
}

/** Safari 12 to 14: `share` without `canShare`. */
function oldSafari(shared: Shared) {
  return {
    share: async (data: ShareData) => {
      shared.push(data);
    },
  };
}

function useNavigator(value: object) {
  vi.stubGlobal('navigator', value);
}

const pdf = new File(['%PDF-1.7'], 'report-merged.pdf', { type: 'application/pdf' });
const png = new File(['png'], 'photo.png', { type: 'image/png' });
const zip = new File(['PK'], 'files.zip', { type: 'application/zip' });

afterEach(() => vi.unstubAllGlobals());

describe('canShareFiles', () => {
  it('is what the browser answers for these files', () => {
    useNavigator(chromiumAndroid([]));
    expect(canShareFiles([pdf])).toBe(true);
    expect(canShareFiles([pdf, png])).toBe(true);
    expect(canShareFiles([zip])).toBe(false);
    expect(canShareFiles([pdf, zip])).toBe(false);
  });

  it('is false where there is no share sheet: desktop Firefox, Chromium on macOS', () => {
    useNavigator({});
    expect(canShareFiles([pdf])).toBe(false);
    expect(canShare()).toBe(false);
  });

  it('is false where the sheet takes text but not files', () => {
    useNavigator(firefoxAndroid([]));
    expect(canShareFiles([pdf])).toBe(false);
    expect(canShare()).toBe(true);
  });

  it('is false where the browser cannot say (share without canShare)', () => {
    useNavigator(oldSafari([]));
    expect(canShareFiles([pdf])).toBe(false);
    expect(canShare()).toBe(true);
  });

  it('is false for no files, and when the browser throws instead of answering', () => {
    useNavigator(safari([]));
    expect(canShareFiles([])).toBe(false);
    useNavigator({
      share: async () => undefined,
      canShare: () => {
        throw new TypeError('stand-in');
      },
    });
    expect(canShareFiles([pdf])).toBe(false);
  });

  it('is false outside a browser', () => {
    vi.stubGlobal('navigator', undefined);
    expect(canShareFiles([pdf])).toBe(false);
    expect(canShare()).toBe(false);
  });
});

describe('shareFiles', () => {
  it('hands the share sheet the File objects themselves, and no link or text', async () => {
    const shared: Shared = [];
    useNavigator(safari(shared));
    await expect(shareFiles([pdf, png])).resolves.toBe(true);
    expect(shared).toHaveLength(1);
    expect(shared[0]?.files?.[0]).toBe(pdf);
    expect(shared[0]?.files?.[1]).toBe(png);
    expect(Object.keys(shared[0] ?? {})).toEqual(['files']);
  });

  it('adds a title only when one is given, and still no link', async () => {
    const shared: Shared = [];
    useNavigator(safari(shared));
    await shareFiles([pdf], { title: 'Merged report' });
    expect(Object.keys(shared[0] ?? {}).sort()).toEqual(['files', 'title']);
    expect(fileShareData([pdf])).not.toHaveProperty('url');
    expect(fileShareData([pdf], { title: 'x' })).not.toHaveProperty('text');
  });

  it('does not open the sheet for files the browser refuses', async () => {
    const shared: Shared = [];
    useNavigator(chromiumAndroid(shared));
    await expect(shareFiles([zip])).resolves.toBe(false);
    expect(shared).toHaveLength(0);
  });

  it('resolves false, without throwing, when the person closes the sheet', async () => {
    useNavigator(safari([], 'close'));
    await expect(shareFiles([pdf])).resolves.toBe(false);
  });

  it('resolves false, without throwing, when the browser wants a fresh tap', async () => {
    useNavigator(safari([], 'no-gesture'));
    await expect(shareFiles([pdf])).resolves.toBe(false);
  });

  it('resolves false where there is no share sheet', async () => {
    useNavigator({});
    await expect(shareFiles([pdf])).resolves.toBe(false);
  });
});

describe('share', () => {
  it('tells a closed sheet from a blocked one from a broken one', async () => {
    useNavigator(safari([], 'close'));
    await expect(share({ text: 'a' })).resolves.toBe('dismissed');
    useNavigator(safari([], 'no-gesture'));
    await expect(share({ text: 'a' })).resolves.toBe('blocked');
    useNavigator({ share: () => fail('InvalidStateError') });
    await expect(share({ text: 'a' })).resolves.toBe('failed');
    useNavigator({
      share: () => {
        throw new TypeError('stand-in: thrown, not rejected');
      },
    });
    await expect(share({ text: 'a' })).resolves.toBe('failed');
    useNavigator({ share: () => Promise.reject('a string, not an error') });
    await expect(share({ text: 'a' })).resolves.toBe('failed');
    useNavigator({});
    await expect(share({ text: 'a' })).resolves.toBe('unsupported');
  });
});

describe('shareText and shareLink', () => {
  it('share text as text', async () => {
    const shared: Shared = [];
    useNavigator(firefoxAndroid(shared));
    await expect(shareText('aGVsbG8=')).resolves.toBe(true);
    expect(shared).toEqual([{ text: 'aGVsbG8=' }]);
  });

  it('share a link as a link, with a title when given', async () => {
    const shared: Shared = [];
    useNavigator(oldSafari(shared));
    await expect(shareLink('https://example.test/tool/')).resolves.toBe(true);
    await expect(shareLink('https://example.test/tool/', { title: 'A tool' })).resolves.toBe(true);
    expect(shared).toEqual([
      { url: 'https://example.test/tool/' },
      { url: 'https://example.test/tool/', title: 'A tool' },
    ]);
  });

  it('do nothing with nothing to share, or nowhere to share it', async () => {
    const shared: Shared = [];
    useNavigator(oldSafari(shared));
    await expect(shareText('')).resolves.toBe(false);
    await expect(shareLink('')).resolves.toBe(false);
    expect(shared).toHaveLength(0);
    useNavigator({});
    await expect(shareText('hello')).resolves.toBe(false);
    await expect(shareLink('https://example.test/')).resolves.toBe(false);
  });

  it('resolve false when the sheet is closed', async () => {
    useNavigator(safari([], 'close'));
    await expect(shareText('hello')).resolves.toBe(false);
    await expect(shareLink('https://example.test/')).resolves.toBe(false);
  });
});

describe('toFile', () => {
  it('keeps the bytes and the type, and drops folders from the name', async () => {
    const blob = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    const file = toFile({ name: 'docs/2026/report.pdf', blob });
    expect(file.name).toBe('report.pdf');
    expect(file.type).toBe('application/pdf');
    expect(await file.text()).toBe('%PDF-1.7');
  });

  it('works out the type from the name when the Blob has none', () => {
    expect(toFile({ name: 'photo.webp', blob: new Blob(['x']) }).type).toBe('image/webp');
    expect(toFile({ name: 'mystery', blob: new Blob(['x']) }).type).toBe(
      'application/octet-stream',
    );
  });
});

describe('sharePlan', () => {
  const many = Array.from(
    { length: 11 },
    (_, index) => new File(['x'], `page-${index + 1}.png`, { type: 'image/png' }),
  );

  it('shares up to ten files as they are', () => {
    useNavigator(safari([]));
    expect(sharePlan([pdf], 'files.zip')).toBe('files');
    expect(sharePlan(many.slice(0, 10), 'files.zip')).toBe('files');
  });

  it('shares more than ten as one ZIP, where the browser shares a ZIP', () => {
    useNavigator(safari([]));
    expect(sharePlan(many, 'pages.zip')).toBe('zip');
  });

  it('offers nothing where the browser shares neither the set nor a ZIP of it', () => {
    useNavigator(chromiumAndroid([]));
    expect(sharePlan(many, 'pages.zip')).toBeNull();
    const refused = new File(['x'], 'data.bin', { type: 'application/octet-stream' });
    expect(sharePlan([pdf, refused], 'files.zip')).toBeNull();
    expect(sharePlan([refused], 'files.zip')).toBeNull();
  });

  it('falls back to a ZIP for a set the browser refuses but whose ZIP it takes', () => {
    // A browser that shares archives but not this file type.
    useNavigator({
      share: async () => undefined,
      canShare: (data?: ShareData) =>
        !data?.files || data.files.every((file) => !file.name.endsWith('.bin')),
    });
    const refused = new File(['x'], 'data.bin', { type: 'application/octet-stream' });
    expect(sharePlan([pdf, refused], 'files.zip')).toBe('zip');
    // One refused file is not worth an archive: there is nothing to offer.
    expect(sharePlan([refused], 'files.zip')).toBeNull();
  });

  it('offers nothing for no files, and nothing without a share sheet', () => {
    useNavigator(safari([]));
    expect(sharePlan([], 'files.zip')).toBeNull();
    useNavigator({});
    expect(sharePlan([pdf], 'files.zip')).toBeNull();
    expect(sharePlan(many, 'files.zip')).toBeNull();
  });
});
