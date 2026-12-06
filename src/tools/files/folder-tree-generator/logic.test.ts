import { describe, expect, it } from 'vitest';
import { buildTree, compileIgnore, folderTree, renderTree, wildcardMatch } from './logic';
import type { Options } from './options';
import { s } from './strings';

const options = (patch: Partial<Options> = {}): Options => ({
  ignore: '',
  style: 'unicode',
  depth: 0,
  dirsFirst: true,
  showSizes: false,
  foldersOnly: false,
  ...patch,
});

const project = {
  folders: ['project', 'project/src', 'project/src/lib', 'project/empty', 'project/node_modules'],
  files: [
    { path: 'project/README.md', size: 100 },
    { path: 'project/src/index.ts', size: 1000 },
    { path: 'project/src/lib/util.ts', size: 24 },
    { path: 'project/src/file10.ts', size: 1 },
    { path: 'project/src/file2.ts', size: 1 },
    { path: 'project/node_modules/x/index.js', size: 5000 },
    { path: 'project/debug.log', size: 7 },
  ],
};

const textOf = (patch: Partial<Options> = {}, scan = project) =>
  folderTree(scan, options(patch)).text;

describe('wildcardMatch', () => {
  it('matches * and ? by code point', () => {
    expect(wildcardMatch('*.log', 'debug.log')).toBe(true);
    expect(wildcardMatch('*.log', 'debug.logs')).toBe(false);
    expect(wildcardMatch('file?.ts', 'file2.ts')).toBe(true);
    expect(wildcardMatch('file?.ts', 'file10.ts')).toBe(false);
    expect(wildcardMatch('?.txt', '🦊.txt')).toBe(true);
    expect(wildcardMatch('*', '')).toBe(true);
    expect(wildcardMatch('', 'a')).toBe(false);
  });

  it('stays fast on a pattern built to backtrack', () => {
    const started = Date.now();
    expect(wildcardMatch('*a*a*a*a*a*a*a*a*a*a*b', 'a'.repeat(5000))).toBe(false);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe('compileIgnore', () => {
  it('matches names at any depth and paths from the top', () => {
    const ignore = compileIgnore('node_modules, *.log\nsrc/lib, docs/**/draft*');
    expect(ignore(['node_modules'])).toBe(true);
    expect(ignore(['a', 'b', 'node_modules'])).toBe(true);
    expect(ignore(['logs', 'today.log'])).toBe(true);
    expect(ignore(['src', 'lib'])).toBe(true);
    expect(ignore(['other', 'src', 'lib'])).toBe(false);
    expect(ignore(['docs', 'draft1.md'])).toBe(true);
    expect(ignore(['docs', 'a', 'b', 'draft-x'])).toBe(true);
    expect(ignore(['src', 'index.ts'])).toBe(false);
  });

  it('ignores nothing for empty or blank text', () => {
    expect(compileIgnore('')(['a'])).toBe(false);
    expect(compileIgnore(' , \n ')(['a'])).toBe(false);
  });

  it('copes with many ** segments', () => {
    const ignore = compileIgnore(`${'**/'.repeat(30)}z`);
    const started = Date.now();
    expect(ignore(Array.from({ length: 200 }, (_, i) => `d${i}`))).toBe(false);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe('folderTree', () => {
  it('draws the tree like the tree command, folders first and numbers in order', () => {
    expect(textOf()).toBe(
      [
        'project/',
        '├── empty/',
        '├── node_modules/',
        '│   └── x/',
        '│       └── index.js',
        '├── src/',
        '│   ├── lib/',
        '│   │   └── util.ts',
        '│   ├── file2.ts',
        '│   ├── file10.ts',
        '│   └── index.ts',
        '├── debug.log',
        '└── README.md',
        '',
        '5 directories, 7 files',
        '',
      ].join('\n'),
    );
  });

  it('leaves out ignored items and counts them', () => {
    const result = folderTree(project, options({ ignore: 'node_modules, *.log' }));
    expect(result.text).not.toContain('node_modules');
    expect(result.text).not.toContain('debug.log');
    expect(result.text).toContain('3 directories, 5 files');
    expect(result.readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: s.ignoredCount(2),
    });
  });

  it('draws plain ASCII', () => {
    const text = textOf({ style: 'ascii', ignore: 'node_modules' });
    expect(text).toContain('|-- src/\n|   |-- lib/\n|   |   `-- util.ts');
    expect(text).toContain('`-- README.md');
  });

  it('limits the depth', () => {
    const text = textOf({ depth: 1, ignore: 'node_modules' });
    expect(text).toContain('├── src/\n');
    expect(text).not.toContain('index.ts');
    expect(text).toContain('2 directories, 2 files');
  });

  it('shows folders only, and sizes summed up the tree', () => {
    expect(textOf({ foldersOnly: true })).toContain('0 files');
    const sized = textOf({ showSizes: true, ignore: 'node_modules' });
    expect(sized).toMatch(/src\/ {2}\(1(\.\d+)? KB\)/);
    expect(sized.split('\n')[0]).toMatch(/^project\/ {2}\(1(\.\d+)? KB\)$/);
  });

  it('mixes folders and files alphabetically when asked', () => {
    const lines = textOf({ dirsFirst: false, ignore: 'node_modules' }).split('\n');
    expect(lines.slice(1, 5)).toEqual(['├── debug.log', '├── empty/', '├── README.md', '└── src/']);
  });

  it('uses "." as the root for loose files', () => {
    const scan = {
      folders: [],
      files: [
        { path: 'a.txt', size: 1 },
        { path: 'Zoë 日本.md', size: 2 },
      ],
    };
    expect(textOf({}, scan)).toBe('.\n├── a.txt\n└── Zoë 日本.md\n\n0 directories, 2 files\n');
  });

  it('keeps a file named __proto__', () => {
    const scan = {
      folders: ['p'],
      files: [
        { path: 'p/__proto__', size: 1 },
        { path: 'p/b', size: 1 },
      ],
    };
    expect(textOf({}, scan)).toContain('├── __proto__');
  });

  it('handles a folder nested a thousand deep', () => {
    const parts = Array.from({ length: 1_000 }, (_, i) => `d${i}`);
    const scan = { folders: [], files: [{ path: `root/${parts.join('/')}/leaf`, size: 1 }] };
    const text = textOf({}, scan);
    expect(text).toContain('1,000 directories, 1 file');
  });

  it('handles many files', () => {
    const files = Array.from({ length: 50_000 }, (_, i) => ({
      path: `r/d${i % 100}/f${i}`,
      size: 1,
    }));
    expect(textOf({}, { folders: [], files })).toContain('100 directories, 50,000 files');
  });

  it('reports an empty drop and everything ignored', () => {
    expect(() => folderTree({ folders: [], files: [] }, options())).toThrow(s.nothingDropped);
    expect(() =>
      folderTree(
        { folders: ['p'], files: [{ path: 'p/a.log', size: 1 }] },
        options({ ignore: '*.log' }),
      ),
    ).toThrow(s.everythingIgnored);
  });

  it('shows an empty dropped folder', () => {
    expect(textOf({}, { folders: ['solo'], files: [] })).toBe('solo/\n\n0 directories, 0 files\n');
  });
});

describe('buildTree and renderTree', () => {
  it('agree on counts', () => {
    const tree = buildTree(project, compileIgnore(''));
    const rendered = renderTree(tree.root, options());
    expect([rendered.folders, rendered.files]).toEqual([5, 7]);
    expect(tree.root.size).toBe(6133);
  });
});
