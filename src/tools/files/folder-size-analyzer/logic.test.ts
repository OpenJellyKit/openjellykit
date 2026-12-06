import { describe, expect, it } from 'vitest';
import { formatBytes } from '@/lib/format';
import { analyze, share, summarise, type Entry } from './logic';
import type { Options } from './options';
import { entriesFromFiles, scanEntries, type EntryLike } from './scan';
import { s } from './strings';

const base: Options = { view: 'size', sort: 'size', top: '25' };

const tree: Entry[] = [
  { path: 'Project/video/raw.mov', size: 6000 },
  { path: 'Project/video/cut.mp4', size: 2000 },
  { path: 'Project/photos/a.jpg', size: 900 },
  { path: 'Project/photos/b.JPG', size: 100 },
  { path: 'Project/notes.txt', size: 50 },
  { path: 'Project/Makefile', size: 10 },
];

function table(readout: ReturnType<typeof analyze>, title: string): string[][] {
  const section = readout.sections.find((x) => x.kind === 'table' && x.title === title);
  if (section?.kind !== 'table') throw new Error(`no table ${title}`);
  return section.rows;
}

describe('summarise', () => {
  it('adds every size to each folder above it, leaving out the single top folder', () => {
    const summary = summarise(tree);
    expect(summary.totalSize).toBe(9060);
    const folders = Object.fromEntries(summary.folders.map((g) => [g.name, [g.size, g.count]]));
    expect(folders).toEqual({ 'Project/video': [8000, 2], 'Project/photos': [1000, 2] });
  });

  it('keeps every top folder when files come from more than one', () => {
    const summary = summarise([
      { path: 'a/x.txt', size: 1 },
      { path: 'b/c/y.txt', size: 2 },
      { path: 'loose.txt', size: 4 },
    ]);
    expect(summary.folders.map((g) => g.name).sort()).toEqual(['a', 'b', 'b/c']);
  });

  it('accepts leading slashes and backslashes, and treats negative sizes as zero', () => {
    const summary = summarise([
      { path: '/Top/a\\b.txt', size: 5 },
      { path: '/Top/c.txt', size: -3 },
    ]);
    expect(summary.files.map((f) => f.path)).toEqual(['Top/a/b.txt', 'Top/c.txt']);
    expect(summary.totalSize).toBe(5);
    expect(summary.folders.map((g) => g.name)).toEqual(['Top/a']);
  });

  it('groups extensions case-insensitively, with files that have none', () => {
    const exts = Object.fromEntries(summarise(tree).extensions.map((g) => [g.name, g.count]));
    expect(exts).toEqual({ mov: 1, mp4: 1, jpg: 2, txt: 1, '': 1 });
  });

  it('is safe with names like __proto__ and Unicode paths', () => {
    const summary = summarise([
      { path: '__proto__/constructor.__proto__', size: 3 },
      { path: 'Фото/日本 😀.png', size: 4 },
    ]);
    expect(summary.folders.map((g) => g.name).sort()).toEqual(['__proto__', 'Фото']);
    expect(summary.extensions.map((g) => g.name).sort()).toEqual(['__proto__', 'png']);
  });
});

describe('share', () => {
  it('rounds to one decimal and never shows a real part as nothing', () => {
    expect(share(1, 3)).toBe('33.3%');
    expect(share(50, 50)).toBe('100%');
    expect(share(1, 10_000)).toBe('<0.1%');
    expect(share(0, 10)).toBe('0%');
    expect(share(5, 0)).toBe('0%');
  });
});

describe('analyze: largest items', () => {
  it('lists files and folders by size with their shares', () => {
    const readout = analyze(tree, base);
    expect(readout.summary?.text).toBe(s.summary(formatBytes(9060), s.files(6), s.folders(2)));
    expect(table(readout, s.largestFiles).slice(0, 2)).toEqual([
      ['Project/video/raw.mov', formatBytes(6000), '66.2%'],
      ['Project/video/cut.mp4', formatBytes(2000), '22.1%'],
    ]);
    expect(table(readout, s.largestFolders)).toEqual([
      ['Project/video/', '2', formatBytes(8000), '88.3%'],
      ['Project/photos/', '2', formatBytes(1000), '11%'],
    ]);
  });

  it('sorts by name when asked, numbers in order', () => {
    const files: Entry[] = [
      { path: 'f/item10.txt', size: 1 },
      { path: 'f/item2.txt', size: 9 },
      { path: 'f/Item1.txt', size: 5 },
    ];
    const rows = table(analyze(files, { ...base, sort: 'name' }), s.allFiles);
    expect(rows.map((r) => r[0])).toEqual(['f/Item1.txt', 'f/item2.txt', 'f/item10.txt']);
  });

  it('caps rows at the chosen number and says so', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ path: `d/${i}.bin`, size: i }));
    const readout = analyze(many, base);
    expect(table(readout, s.largestFiles)).toHaveLength(25);
    expect(table(readout, s.largestFiles)[0]?.[0]).toBe('d/29.bin');
    expect(
      readout.sections.some((x) => x.kind === 'note' && x.text === s.showingFiles('25', '30')),
    ).toBe(true);
    expect(table(analyze(many, { ...base, top: '100' }), s.largestFiles)).toHaveLength(30);
  });

  it('has no folder table for loose files, and handles empty input', () => {
    const readout = analyze(
      [
        { path: 'a.txt', size: 1 },
        { path: 'b.txt', size: 2 },
      ],
      base,
    );
    expect(readout.sections.some((x) => x.kind === 'table' && x.title === s.largestFolders)).toBe(
      false,
    );
    expect(analyze([], base).summary?.text).toBe(s.emptyFolder);
  });

  it('handles a hundred thousand files quickly', () => {
    const many = Array.from({ length: 100_000 }, (_, i) => ({
      path: `root/d${i % 100}/e${i % 7}/f${i}.dat`,
      size: i,
    }));
    const started = performance.now();
    const readout = analyze(many, base);
    expect(performance.now() - started).toBeLessThan(3000);
    expect(readout.summary?.text).toContain(s.files(100_000));
  });
});

describe('analyze: TypeScript sources', () => {
  it('counts .ts files as code, not video', () => {
    const readout = analyze(
      [
        { path: 'app/src/index.ts', size: 100 },
        { path: 'app/src/util.ts', size: 50 },
      ],
      { ...base, view: 'types' },
    );
    expect(table(readout, s.byKind)).toEqual([[s.kindCode, '2', formatBytes(150), '100%']]);
  });
});

describe('analyze: by file type', () => {
  it('groups by kind and extension and sorts by count when asked', () => {
    const readout = analyze(tree, { ...base, view: 'types', sort: 'count' });
    expect(table(readout, s.byExtension)[0]).toEqual(['.jpg', '2', formatBytes(1000), '11%']);
    expect(table(readout, s.byKind)).toEqual([
      [s.kindVideo, '2', formatBytes(8000), '88.3%'],
      [s.kindImage, '2', formatBytes(1000), '11%'],
      [s.kindDocument, '1', formatBytes(50), '0.6%'],
      [s.kindOther, '1', formatBytes(10), '0.1%'],
    ]);
    const bySize = analyze(tree, { ...base, view: 'types' });
    expect(table(bySize, s.byExtension).map((r) => r[0])).toEqual([
      '.mov',
      '.mp4',
      '.jpg',
      '.txt',
      s.noExtension,
    ]);
  });
});

describe('scanEntries', () => {
  const file = (fullPath: string, size: number, fail = false): EntryLike => ({
    isFile: true,
    isDirectory: false,
    fullPath,
    file: (ok, bad) => (fail ? bad(new Error('denied')) : ok({ size })),
  });
  const dir = (fullPath: string, children: EntryLike[], batch = 2): EntryLike => ({
    isFile: false,
    isDirectory: true,
    fullPath,
    createReader: () => {
      let at = 0;
      return {
        readEntries: (ok) => {
          const next = children.slice(at, at + batch);
          at += batch;
          ok(next);
        },
      };
    },
  });

  it('walks nested folders in batches and keeps paths', async () => {
    const root = dir('/Top', [
      file('/Top/a.txt', 1),
      dir('/Top/sub', [
        file('/Top/sub/b.txt', 2),
        file('/Top/sub/c.txt', 3),
        file('/Top/sub/d.txt', 4),
      ]),
      file('/Top/e.txt', 5),
    ]);
    const result = await scanEntries([root], { limit: 100 });
    expect(result.entries).toEqual([
      { path: 'Top/a.txt', size: 1 },
      { path: 'Top/sub/b.txt', size: 2 },
      { path: 'Top/sub/c.txt', size: 3 },
      { path: 'Top/sub/d.txt', size: 4 },
      { path: 'Top/e.txt', size: 5 },
    ]);
    expect(result.overLimit).toBe(false);
  });

  it('counts unreadable files and stops at the limit', async () => {
    const root = dir('/T', [file('/T/a', 1), file('/T/b', 1, true), file('/T/c', 1)]);
    expect(await scanEntries([root], { limit: 100 })).toMatchObject({ unreadable: 1 });
    expect(await scanEntries([root], { limit: 1 })).toMatchObject({ overLimit: true });
  });

  it('survives deep nesting without recursion and stops when cancelled', async () => {
    let deep: EntryLike = file('/x.txt', 1);
    for (let i = 0; i < 5000; i++) deep = dir(`/d${i}`, [deep]);
    expect((await scanEntries([deep], { limit: 10 })).entries).toHaveLength(1);
    const controller = new AbortController();
    controller.abort();
    await expect(scanEntries([deep], { limit: 10, signal: controller.signal })).rejects.toThrow();
  });

  it('uses the relative path of picked files', () => {
    expect(
      entriesFromFiles([
        { name: 'a.txt', size: 1, webkitRelativePath: 'Top/a.txt' },
        { name: 'b.txt', size: 2, webkitRelativePath: '' },
      ]),
    ).toEqual([
      { path: 'Top/a.txt', size: 1 },
      { path: 'b.txt', size: 2 },
    ]);
  });
});
