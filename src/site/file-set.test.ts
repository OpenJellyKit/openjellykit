// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileFacts } from '@/lib/file-facts';
import { MAX_SET_FILES } from '@/lib/file-tree';
import { claimLocal, OFFER_TTL_MS } from '@/lib/handoff';
import {
  announcement,
  blockedGroups,
  factLine,
  firstDuplicate,
  launcherTitle,
  middleTruncate,
  onlyGenericTools,
  rankItems,
  reasonText,
  subsetsOf,
  summaryByKind,
  usable,
  warningsOf,
} from './file-launcher-model';
import {
  addFiles,
  clearSet,
  closeLauncher,
  fileSetStore,
  forgetFiles,
  handoffToken,
  openLauncher,
  removeItems,
  resetFileSet,
  restoreItems,
  setFacts,
  setText,
  type SetItem,
} from './file-set';
import type { RankTool } from '@/lib/file-rank';

const file = (name: string, size = 3) => new File(['x'.repeat(size)], name);
const facts = (kind: string, extra: Partial<FileFacts> = {}): FileFacts => ({
  kind,
  confidence: 'content',
  signals: [],
  summary: [],
  ...extra,
});
const item = (
  name: string,
  kind: string | null,
  extra: Partial<FileFacts> = {},
  size = 3,
): SetItem => ({
  id: name,
  file: file(name, size),
  facts: kind === null ? null : facts(kind, extra),
});
const names = () => fileSetStore.get().items.map((entry) => entry.file.name);

beforeEach(() => {
  vi.useFakeTimers();
  resetFileSet();
});

afterEach(() => {
  resetFileSet();
  vi.useRealTimers();
});

describe('the set of files', () => {
  it('starts empty and closed', () => {
    expect(fileSetStore.get()).toMatchObject({ items: [], text: null, open: false });
  });

  it('takes files, keeps their paths, and adds to what is there', () => {
    addFiles([{ file: file('a.pdf') }], { open: true });
    addFiles([{ file: file('b.jpg'), relativePath: 'Trip/b.jpg' }], {
      system: 2,
      fromFolder: true,
    });
    const set = fileSetStore.get();
    expect(names()).toEqual(['a.pdf', 'b.jpg']);
    expect(set.items[1]?.relativePath).toBe('Trip/b.jpg');
    expect(set.items[0]?.facts).toBeNull();
    expect(set).toMatchObject({ open: true, system: 2, fromFolder: true, truncated: false });
    expect(new Set(set.items.map((entry) => entry.id)).size).toBe(2);
  });

  it('holds at most two thousand files and says when some were left out', () => {
    const many = Array.from({ length: MAX_SET_FILES + 5 }, (_, index) => ({
      file: file(`${index}.txt`),
    }));
    const added = addFiles(many);
    expect(added).toHaveLength(MAX_SET_FILES);
    expect(fileSetStore.get().truncated).toBe(true);
    expect(addFiles([{ file: file('one-more.txt') }])).toEqual([]);
    expect(fileSetStore.get().items).toHaveLength(MAX_SET_FILES);
  });

  it('is either files or pasted text, never both', () => {
    addFiles([{ file: file('a.pdf') }]);
    setText('{"a":1}');
    expect(fileSetStore.get()).toMatchObject({ items: [], text: '{"a":1}', open: true });
    addFiles([{ file: file('b.pdf') }]);
    expect(fileSetStore.get().text).toBeNull();
    expect(names()).toEqual(['b.pdf']);
  });

  it('records what was read, and that a file could not be read', () => {
    const [a, b] = addFiles([{ file: file('a.pdf') }, { file: file('b.pdf') }]);
    setFacts(
      new Map<string, FileFacts | 'unreadable'>([
        [a?.id ?? '', facts('application/pdf')],
        [b?.id ?? '', 'unreadable'],
        ['gone', facts('image/png')],
      ]),
    );
    const set = fileSetStore.get();
    expect(set.items[0]?.facts?.kind).toBe('application/pdf');
    expect(set.items[1]).toMatchObject({ facts: null, unreadable: true });
    expect(set.items).toHaveLength(2);
  });

  it('hands a file on as what it is when its name says otherwise', async () => {
    const named = new File(['\u0089PNG'], 'holiday.pdf', { type: 'application/pdf' });
    const [wrong, unknown, honest] = addFiles([
      { file: named },
      { file: new File(['??'], 'notes.pdf', { type: 'application/pdf' }) },
      { file: new File(['%PDF-'], 'real.pdf', { type: 'application/pdf' }) },
    ]);
    setFacts(
      new Map([
        [wrong?.id ?? '', facts('image/png', { signals: ['mismatch'] })],
        [
          unknown?.id ?? '',
          facts('application/octet-stream', { signals: ['unknown', 'mismatch'] }),
        ],
        [honest?.id ?? '', facts('application/pdf')],
      ]),
    );
    const [first, second, third] = fileSetStore.get().items;
    // A tool's file input, which goes by the type, takes it as the image it is.
    expect(first?.file).toMatchObject({ name: 'holiday.pdf', type: 'image/png' });
    expect(await first?.file.text()).toBe(await named.text());
    // Nothing better is known of a file nobody recognises, nor needed of an honest one.
    expect(second?.file.type).toBe('application/pdf');
    expect(third?.file).toBe(honest?.file);
  });

  it('hands a file with no type on as what it was found to be', () => {
    const [bare, generic, mystery] = addFiles([
      { file: new File(['\u0089PNG'], 'IMG_0001') },
      { file: new File(['\u0089PNG'], 'scan.dat', { type: 'application/octet-stream' }) },
      { file: new File(['??'], 'blob') },
    ]);
    setFacts(
      new Map([
        [bare?.id ?? '', facts('image/png')],
        [generic?.id ?? '', facts('image/png')],
        [mystery?.id ?? '', facts('application/octet-stream', { signals: ['unknown'] })],
      ]),
    );
    const [first, second, third] = fileSetStore.get().items;
    expect(first?.file).toMatchObject({ name: 'IMG_0001', type: 'image/png' });
    expect(second?.file).toMatchObject({ name: 'scan.dat', type: 'image/png' });
    expect(third?.file).toBe(mystery?.file);
  });

  it('removes files and puts them back where they were', () => {
    const added = addFiles(['a', 'b', 'c', 'd'].map((name) => ({ file: file(name) })));
    const removed = removeItems(new Set([added[1]?.id ?? '', added[3]?.id ?? '']));
    expect(names()).toEqual(['a', 'c']);
    restoreItems(removed);
    expect(names()).toEqual(['a', 'b', 'c', 'd']);
    // Undoing twice does not double anything.
    restoreItems(removed);
    expect(names()).toEqual(['a', 'b', 'c', 'd']);
    expect(removeItems(new Set(['nothing']))).toEqual([]);
  });

  it('stays open and empty when its last file is removed, so it can be undone', () => {
    const [only] = addFiles([{ file: file('a.pdf') }], { open: true, system: 3 });
    const removed = removeItems(new Set([only?.id ?? '']));
    expect(fileSetStore.get()).toMatchObject({ items: [], open: true, system: 0 });
    restoreItems(removed);
    expect(names()).toEqual(['a.pdf']);
  });

  it('forgets the files a tool has taken and keeps the rest ready', () => {
    const a = file('a.pdf');
    const b = file('b.jpg');
    addFiles([{ file: a }, { file: b }], { open: true });
    forgetFiles([a]);
    expect(names()).toEqual(['b.jpg']);
    expect(fileSetStore.get().open).toBe(false);
    forgetFiles([b]);
    expect(fileSetStore.get()).toMatchObject({ items: [], open: false });
    forgetFiles([file('never-there')]);
  });

  it('keeps the files when the launcher closes, and drops them when cleared', () => {
    addFiles([{ file: file('a.pdf') }], {
      open: true,
      context: { kind: 'refused', title: 'Merge PDF' },
    });
    closeLauncher();
    expect(fileSetStore.get()).toMatchObject({ open: false, context: null });
    expect(names()).toEqual(['a.pdf']);
    openLauncher();
    expect(fileSetStore.get().open).toBe(true);
    clearSet();
    expect(fileSetStore.get()).toMatchObject({ items: [], open: true });
  });

  it('is dropped ten minutes after it was last touched', () => {
    addFiles([{ file: file('a.pdf') }]);
    vi.advanceTimersByTime(OFFER_TTL_MS - 1000);
    closeLauncher();
    openLauncher();
    vi.advanceTimersByTime(OFFER_TTL_MS - 1);
    expect(names()).toEqual(['a.pdf']);
    vi.advanceTimersByTime(1);
    expect(fileSetStore.get()).toMatchObject({ items: [], text: null, open: false });
  });

  it('tells its listeners, until they stop listening', () => {
    const listener = vi.fn();
    const stop = fileSetStore.subscribe(listener);
    addFiles([{ file: file('a.pdf') }]);
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    clearSet();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('writes nothing to storage, the address or history', () => {
    const before = { href: location.href, length: history.length, state: history.state };
    addFiles([{ file: file('tax-return-2026.pdf') }, { file: file('passport.jpg') }], {
      open: true,
    });
    setFacts(
      new Map(fileSetStore.get().items.map((entry) => [entry.id, facts('application/pdf')])),
    );
    handoffToken('all', () => ({ items: [] }));
    closeLauncher();
    setText('secret words');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect({ href: location.href, length: history.length, state: history.state }).toEqual(before);
    expect(document.cookie).toBe('');
  });
});

describe('hand-off tokens for the set', () => {
  it('stay the same while the files do, and survive the launcher closing', () => {
    addFiles([{ file: file('a.pdf') }], { open: true });
    const provide = () => ({
      items: fileSetStore.get().items.map((entry) => ({ file: entry.file })),
    });
    const token = handoffToken('all', provide);
    expect(handoffToken('all', provide)).toBe(token);
    expect(handoffToken('image', provide)).not.toBe(token);
    setFacts(new Map([[fileSetStore.get().items[0]?.id ?? '', facts('application/pdf')]]));
    closeLauncher();
    expect(handoffToken('all', provide)).toBe(token);
    expect(claimLocal(token)?.items).toHaveLength(1);
  });

  it('are withdrawn when the files change, so a link cannot hand out other files', () => {
    addFiles([{ file: file('a.pdf') }]);
    const provide = () => ({
      items: fileSetStore.get().items.map((entry) => ({ file: entry.file })),
    });
    const token = handoffToken('all', provide);
    addFiles([{ file: file('b.pdf') }]);
    expect(claimLocal(token)).toBeNull();
    const next = handoffToken('all', provide);
    expect(next).not.toBe(token);
    expect(claimLocal(next)?.items).toHaveLength(2);
    clearSet();
    expect(claimLocal(next)).toBeNull();
  });

  it('are made afresh once an offer has run out', () => {
    addFiles([{ file: file('a.pdf') }]);
    const provide = () => ({ items: [{ file: file('a.pdf') }] });
    const token = handoffToken('all', provide);
    vi.advanceTimersByTime(OFFER_TTL_MS - 1000);
    closeLauncher();
    openLauncher();
    vi.advanceTimersByTime(2000);
    const renewed = handoffToken('all', provide);
    expect(renewed).not.toBe(token);
    expect(claimLocal(renewed)).not.toBeNull();
  });
});

describe('what the launcher says', () => {
  const PDF = 'application/pdf';

  it('shortens a long name in the middle, keeping its ending', () => {
    expect(middleTruncate('short.pdf')).toBe('short.pdf');
    const long = middleTruncate('annual-report-of-the-year-2026-final-final-v3.pdf', 30);
    expect(long).toHaveLength(30);
    expect(long.endsWith('al-v3.pdf')).toBe(true);
    expect(long).toContain('…');
  });

  it('asks about one file by name, several of a kind by kind, a mix as files', () => {
    expect(launcherTitle([item('report.pdf', PDF)], null)).toBe(
      'What do you want to do with report.pdf?',
    );
    expect(launcherTitle([item('a.pdf', PDF), item('b.pdf', PDF), item('c.pdf', PDF)], null)).toBe(
      'What do you want to do with these 3 PDF documents?',
    );
    expect(launcherTitle([item('a.pdf', PDF), item('b.jpg', 'image/jpeg')], null)).toBe(
      'What do you want to do with these 2 files?',
    );
    // Not yet read, or unknown: no claim about what they are.
    expect(launcherTitle([item('a', null), item('b', null)], null)).toBe(
      'What do you want to do with these 2 files?',
    );
    expect(
      launcherTitle(
        [item('a', 'application/octet-stream'), item('b', 'application/octet-stream')],
        null,
      ),
    ).toBe('What do you want to do with these 2 files?');
    expect(launcherTitle([], 'pasted')).toBe('What do you want to do with this text?');
    expect(launcherTitle([], null)).toBe('Open a file');
  });

  it('states what a file is in plain words, as far as it is known', () => {
    expect(factLine(item('a.pdf', PDF, { summary: ['12 pages', 'PDF 1.7'] }, 3_565_158))).toEqual([
      'PDF document',
      '12 pages',
      'PDF 1.7',
      '3.4 MB',
    ]);
    expect(factLine(item('a.bin', null, {}, 2048))).toEqual(['2 KB']);
    expect(
      factLine(item('a.bin', 'application/octet-stream', { signals: ['unknown'] }, 10)),
    ).toEqual(['Unknown type', '10 B']);
    expect(factLine(item('a.bin', 'application/octet-stream', { signals: ['empty'] }, 0))).toEqual([
      'Empty file (0 bytes)',
    ]);
  });

  it('warns about what matters before choosing a tool, once each', () => {
    expect(warningsOf(item('a.pdf', PDF))).toEqual([]);
    expect(warningsOf(item('a.pdf', null))).toEqual([]);
    expect(
      warningsOf(
        item('holiday.jpg', 'image/png', { signals: ['mismatch'], extensionKind: 'image/jpeg' }),
      ),
    ).toEqual(['Named .jpg, is a PNG image.']);
    expect(
      warningsOf(
        item('song.wav', 'audio/mpeg', { signals: ['mismatch'], extensionKind: 'audio/wav' }),
      ),
    ).toEqual(['Named .wav, is an MP3 audio.']);
    expect(
      warningsOf(
        item('broken.pdf', 'application/octet-stream', {
          signals: ['mismatch', 'unknown'],
          extensionKind: PDF,
        }),
      ),
    ).toEqual(['Named .pdf, but it is not a PDF document.']);
    expect(warningsOf(item('a.pdf', PDF, { signals: ['encrypted'] }))).toEqual([
      'Password-protected.',
    ]);
    expect(warningsOf(item('a.heic', 'image/heic', { signals: ['undecodable'] }))).toEqual([
      'This browser cannot display an HEIC image.',
    ]);
    expect(
      warningsOf(
        item('a.json', 'application/json', {
          signals: ['parseError'],
          parseErrorAt: { line: 3, column: 7 },
        }),
      ),
    ).toEqual(['Has a syntax error at line 3, column 7.']);
    expect(warningsOf(item('a.json', 'application/json', { signals: ['parseError'] }))).toEqual([
      'Has a syntax error.',
    ]);
    expect(warningsOf(item('a.svg', 'image/svg+xml', { signals: ['svgHasScripts'] }))[0]).toMatch(
      /scripts/,
    );
    const gone = { ...item('cloud.pdf', null), unreadable: true };
    expect(warningsOf(gone)[0]).toMatch(/^Could not read cloud\.pdf/);
  });

  it('leaves out of ranking what no tool could be given', () => {
    const items = [
      item('ok.pdf', PDF),
      item('reading.pdf', null),
      item('empty.pdf', 'application/octet-stream', { signals: ['empty'] }),
      { ...item('gone.pdf', null), unreadable: true },
    ];
    expect(usable(items).map((entry) => entry.id)).toEqual(['ok.pdf']);
  });

  it('splits a mixed set into groups, and leaves a set of one family whole', () => {
    expect(subsetsOf([item('a.pdf', PDF), item('b.pdf', PDF)])).toEqual([]);
    expect(subsetsOf([item('a.jpg', 'image/jpeg'), item('b.png', 'image/png')])).toEqual([]);
    const mixed = subsetsOf([
      item('a.jpg', 'image/jpeg'),
      item('b.pdf', PDF),
      item('c.png', 'image/png'),
      item('d.jpg', 'image/jpeg'),
      item('still-reading', null),
    ]);
    expect(mixed.map((entry) => [entry.key, entry.label, entry.items.length])).toEqual([
      ['all', 'All 4 files', 4],
      ['pdf', '1 PDF document', 1],
      ['image', '3 images', 3],
    ]);
    expect(
      subsetsOf([
        item('a.jpg', 'image/jpeg'),
        item('b.jpg', 'image/jpeg'),
        item('c.csv', 'text/csv'),
      ])[1]?.label,
    ).toBe('2 JPEG images');
  });

  it('sums up a large set by kind, most numerous first', () => {
    const items = [
      ...Array.from({ length: 5 }, (_, index) =>
        item(`${index}.jpg`, 'image/jpeg', {}, 1024 * 1024),
      ),
      ...Array.from({ length: 2 }, (_, index) =>
        item(`${index}.png`, 'image/png', {}, 1024 * 1024),
      ),
      item('reading', null, {}, 1024 * 1024),
    ];
    // The size is of the files read so far: the one still being read is not in it yet.
    expect(summaryByKind(items)).toEqual([
      '5 × JPEG image',
      '2 × PNG image',
      '1 × Reading…',
      '7 MB',
    ]);
  });

  it('never asks the size of a file that has not been read yet', () => {
    // In Safari's engine the first look at a file's size waits on another process:
    // five hundred of those in one go, at every redraw, froze the page.
    let asked = 0;
    const watched = (name: string, kind: string | null): SetItem => {
      const entry = item(name, kind);
      Object.defineProperty(entry.file, 'size', {
        get: () => {
          asked += 1;
          return 1024;
        },
      });
      return entry;
    };
    const waiting = Array.from({ length: 500 }, (_, index) => watched(`${index}.png`, null));
    expect(summaryByKind(waiting)).toEqual(['500 × Reading…', '0 B']);
    expect(launcherTitle(waiting, null)).toBe('What do you want to do with these 500 files?');
    expect(subsetsOf(waiting)).toEqual([]);
    expect(firstDuplicate(waiting)).toBeNull();
    expect(rankItems(waiting, [])).toBeNull();
    expect(asked).toBe(0);

    const read = [watched('a.png', 'image/png'), watched('b.png', 'image/png'), ...waiting];
    expect(summaryByKind(read)).toEqual(['500 × Reading…', '2 × PNG image', '2 KB']);
    expect(asked).toBe(2);
  });

  it('points out two files that are the same', () => {
    const a = item('a.jpg', 'image/jpeg', { fingerprint: '3:abc' });
    const b = item('b.jpg', 'image/jpeg', { fingerprint: '3:xyz' });
    const copy = item('a (2).jpg', 'image/jpeg', { fingerprint: '3:abc' });
    expect(firstDuplicate([a, b, copy])?.map((entry) => entry.id)).toEqual(['a.jpg', 'a (2).jpg']);
    expect(firstDuplicate([a, b])).toBeNull();
  });

  const tool = (id: string, extra: Partial<RankTool> = {}): RankTool => ({
    id,
    title: id,
    action: `Do ${id}`,
    intent: 'edit',
    relevance: 50,
    kinds: [PDF],
    minFiles: 1,
    maxFiles: Infinity,
    mixedKinds: false,
    prefersMany: false,
    heavy: false,
    bestFor: [],
    boostWhen: [],
    demoteWhen: [],
    mustInclude: [],
    produces: [],
    warnBytes: 0,
    text: [],
    ...extra,
  });

  it('ranks what has been read, with what is known about the set', () => {
    const tools = [
      tool('pdf/a'),
      tool('files/dupes', { kinds: ['*'], boostWhen: ['duplicateSizes'], relevance: 20 }),
      tool('files/folder', { kinds: ['*'], boostWhen: ['fromFolder'], relevance: 20 }),
    ];
    expect(rankItems([item('reading', null)], tools)).toBeNull();
    expect(rankItems([], tools)).toBeNull();
    const plain = rankItems([item('a.pdf', PDF)], tools);
    expect(plain?.top[0]?.tool.id).toBe('pdf/a');
    const twins = [
      item('a.pdf', PDF, { fingerprint: '1:x' }),
      item('b.pdf', PDF, { fingerprint: '1:x' }),
    ];
    const dupes = rankItems(twins, tools)
      ?.byIntent.flatMap((group) => group.tools)
      .find((entry) => entry.tool.id === 'files/dupes');
    expect(dupes?.reason).toEqual({ type: 'signal', signal: 'duplicateSizes' });
    const folder = rankItems([item('a.pdf', PDF)], tools, { fromFolder: true })
      ?.byIntent.flatMap((group) => group.tools)
      .find((entry) => entry.tool.id === 'files/folder');
    expect(folder?.reason).toEqual({ type: 'signal', signal: 'fromFolder' });
    expect(
      rankItems([item('a.pdf', PDF)], tools, { excludeTool: 'pdf/a' })?.top.map(
        (entry) => entry.tool.id,
      ),
    ).not.toContain('pdf/a');
  });

  it('knows when only catch-all tools are left', () => {
    const generic = [tool('files/zip', { kinds: ['*'] })];
    const ranking = rankItems([item('a.psd', 'image/vnd.adobe.photoshop')], generic);
    expect(ranking && onlyGenericTools(ranking)).toBe(true);
    const specific = rankItems([item('a.pdf', PDF)], [...generic, tool('pdf/a')]);
    expect(specific && onlyGenericTools(specific)).toBe(false);
    // A tool that names one kind beside `*` is a catch-all for every other kind, and not for its own.
    const gzip = [...generic, tool('files/gzip', { kinds: ['application/gzip', '*'] })];
    const psd = rankItems([item('a.psd', 'image/vnd.adobe.photoshop')], gzip);
    expect(psd && onlyGenericTools(psd, 'image/vnd.adobe.photoshop')).toBe(true);
    const gz = rankItems([item('a.gz', 'application/gzip')], gzip);
    expect(gz && onlyGenericTools(gz, 'application/gzip')).toBe(false);
  });

  it('gathers the tools that cannot work on a file by what stops them', () => {
    const tools = [
      tool('pdf/a', { demoteWhen: ['encrypted'], relevance: 90 }),
      tool('pdf/b', { demoteWhen: ['scanned', 'encrypted'], relevance: 80 }),
      tool('pdf/c', { demoteWhen: ['scanned'], relevance: 70 }),
      tool('pdf/open'),
    ];
    const ranking = rankItems([item('a.pdf', PDF, { signals: ['encrypted', 'scanned'] })], tools);
    const groups = blockedGroups(ranking?.blocked ?? []);
    expect(
      groups.map((group) => [group.signal, group.tools.map((entry) => entry.tool.id)]),
    ).toEqual([
      ['encrypted', ['pdf/a']],
      // Each tool once, under the first thing that stops it; groups in ranking order.
      ['scanned', ['pdf/b', 'pdf/c']],
    ]);
    expect(blockedGroups([])).toEqual([]);
  });

  it('words every reason', () => {
    expect(reasonText(undefined, 1)).toBe('');
    expect(reasonText({ type: 'bestFor', kind: 'image/heic' }, 1)).toBe('Made for an HEIC image');
    expect(reasonText({ type: 'signal', signal: 'encrypted' }, 1)).toBe('It is password-protected');
    expect(reasonText({ type: 'setFit', count: 3 }, 3)).toBe('Works on all 3 files');
    expect(reasonText({ type: 'pairing' }, 2)).toBe('Uses these files together');
    expect(reasonText({ type: 'personal' }, 1)).toBe('One of your tools');
    expect(reasonText({ type: 'partial', takes: 1 }, 3)).toBe(
      'Takes one file at a time: the first of your 3',
    );
    expect(reasonText({ type: 'partial', takes: 2 }, 5)).toBe('Takes 2 of your 5 files');
  });

  it('tells a screen reader what was read and what is suggested', () => {
    const tools = [
      tool('pdf/merge', { action: 'Merge', minFiles: 2 }),
      tool('pdf/split', { action: 'Split' }),
    ];
    const one = [item('report.pdf', PDF, { summary: ['12 pages'] }, 2048)];
    expect(announcement(one, rankItems(one, tools))).toBe(
      'Read report.pdf: PDF document, 12 pages, 2 KB. 1 suggestion, 1 tool in total.',
    );
    const locked = [item('report.pdf', PDF, { signals: ['encrypted'] }, 2048)];
    expect(announcement(locked, rankItems(locked, tools))).toMatch(/Password-protected\.$/);
    const three = [item('a.pdf', PDF), item('b.pdf', PDF), item('c.pdf', PDF)];
    expect(announcement(three, rankItems(three, tools))).toBe(
      'Read 3 files. Merge is suggested first.',
    );
    const none = [item('a.pdf', PDF), item('b.jpg', 'image/jpeg')];
    expect(announcement(none, rankItems(none, tools))).toBe(
      'Read 2 files. No tool fits them together.',
    );
    expect(announcement([item('reading', null)], null)).toBe('');
  });
});
