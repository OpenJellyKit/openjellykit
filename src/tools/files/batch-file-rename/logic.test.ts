import { describe, expect, it } from 'vitest';
import { GROWTH_TIMEOUT, measureGrowth } from '@/lib/growth';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import {
  clashKey,
  compileFind,
  formatDate,
  formatSequence,
  nameProblem,
  orderFiles,
  planRenames,
  renameSteps,
  sampleSources,
  splitName,
  type SourceFile,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const defaults = defaultValues(fields) as Options;
const at = (y: number, m: number, d: number, h = 0, min = 0) =>
  new Date(y, m - 1, d, h, min).getTime();

function files(...names: string[]): SourceFile[] {
  return names.map((name, i) => ({ name, lastModified: at(2024, 1, 1 + i) }));
}

function rename(
  names: string[] | SourceFile[],
  options: Partial<Options>,
  now = at(2026, 12, 5, 8, 7),
) {
  const sources =
    typeof names[0] === 'string' ? files(...(names as string[])) : (names as SourceFile[]);
  return planRenames(sources, { ...defaults, ...options }, now);
}

function targets(names: string[] | SourceFile[], options: Partial<Options>) {
  return rename(names, options).items.map((item) => item.to);
}

describe('splitName', () => {
  it('splits at the last dot, keeping dotfiles whole', () => {
    expect(splitName('report.final.pdf')).toEqual({ base: 'report.final', extension: 'pdf' });
    expect(splitName('.gitignore')).toEqual({ base: '.gitignore', extension: '' });
    expect(splitName('README')).toEqual({ base: 'README', extension: '' });
    expect(splitName('trailing.')).toEqual({ base: 'trailing.', extension: '' });
    expect(splitName('')).toEqual({ base: '', extension: '' });
    expect(splitName('東京.jpeg')).toEqual({ base: '東京', extension: 'jpeg' });
  });
});

describe('planRenames', () => {
  it('changes nothing with the default options', () => {
    const plan = rename(['a.txt', 'b.txt'], {});
    expect(plan.items.map((i) => i.to)).toEqual(['a.txt', 'b.txt']);
    expect(plan.changed).toBe(0);
    expect(plan.blocked).toBe(0);
  });

  it('handles an empty list', () => {
    expect(planRenames([], defaults)).toEqual({ items: [], changed: 0, blocked: 0 });
  });

  it('finds and replaces plain text, ignoring case by default, in the name only', () => {
    expect(targets(['IMG_001.img', 'img_002.IMG'], { find: 'img', replace: 'photo' })).toEqual([
      'photo_001.img',
      'photo_002.IMG',
    ]);
    expect(
      targets(['IMG_001.jpg', 'img_002.jpg'], { find: 'img', replace: 'x', matchCase: true }),
    ).toEqual(['IMG_001.jpg', 'x_002.jpg']);
  });

  it('treats plain search text and replacement literally', () => {
    expect(targets(['a.b (1).txt'], { find: '(1)', replace: '$&$1' })).toEqual(['a.b $&$1.txt']);
    expect(targets(['price.txt'], { find: '.', replace: '!' })).toEqual(['price.txt']);
  });

  it('uses regular expressions with groups', () => {
    expect(
      targets(['2024_03_holiday.jpg'], {
        find: '^(\\d{4})_(\\d{2})_(.+)$',
        replace: '$3 $2-$1',
        useRegex: true,
      }),
    ).toEqual(['holiday 03-2024.jpg']);
    expect(targets(['a1b22c333.txt'], { find: '\\d+', replace: '#', useRegex: true })).toEqual([
      'a#b#c#.txt',
    ]);
    // The u flag makes "." one character, not half an emoji.
    expect(targets(['😀x.txt'], { find: '^.', replace: '', useRegex: true })).toEqual(['x.txt']);
  });

  it('reports an invalid regular expression with the browser’s detail', () => {
    let caught: unknown;
    try {
      rename(['a.txt'], { find: '(unclosed', useRegex: true });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ToolError);
    expect((caught as ToolError).message).toBe(s.badRegex);
    expect((caught as ToolError).detail).toBeTruthy();
    expect(compileFind({ find: '', useRegex: true, matchCase: false })).toBeNull();
  });

  it('adds a prefix and a suffix before the extension', () => {
    expect(targets(['photo.jpg', '.env', 'Makefile'], { prefix: 'trip-', suffix: '_v2' })).toEqual([
      'trip-photo_v2.jpg',
      'trip-.env_v2',
      'trip-Makefile_v2',
    ]);
  });

  it('changes the letter case of names and extensions separately', () => {
    expect(targets(['Straße Ärger.JPG'], { letterCase: 'upper', extension: 'lower' })).toEqual([
      'STRASSE ÄRGER.jpg',
    ]);
    expect(targets(['ÉCOLE.txt'], { letterCase: 'lower', extension: 'upper' })).toEqual([
      'école.TXT',
    ]);
  });

  it('numbers files before, after or instead of the name', () => {
    expect(targets(['a.txt', 'b.txt'], { numbering: 'before', start: 1, digits: 3 })).toEqual([
      '001-a.txt',
      '002-b.txt',
    ]);
    expect(
      targets(['a.txt', 'b.txt'], { numbering: 'after', start: 9, digits: 1, separator: ' ' }),
    ).toEqual(['a 9.txt', 'b 10.txt']);
    expect(
      targets(['x.jpg', 'y.png'], { numbering: 'replace', start: 0, digits: 2, prefix: 'scan_' }),
    ).toEqual(['scan_00.jpg', 'scan_01.png']);
  });

  it('numbers in natural name order or by date, and lists in that order', () => {
    const sources: SourceFile[] = [
      { name: 'file10.txt', lastModified: at(2024, 1, 1) },
      { name: 'file2.txt', lastModified: at(2024, 1, 3) },
      { name: 'File1.txt', lastModified: at(2024, 1, 2) },
    ];
    const byName = rename(sources, { numbering: 'before', order: 'name', digits: 1 });
    expect(byName.items.map((i) => [i.index, i.to])).toEqual([
      [2, '1-File1.txt'],
      [1, '2-file2.txt'],
      [0, '3-file10.txt'],
    ]);
    expect(orderFiles(sources, 'modified')).toEqual([0, 2, 1]);
    expect(orderFiles(sources, 'added')).toEqual([0, 1, 2]);
    const tie = [
      { name: 'b', lastModified: 5 },
      { name: 'a', lastModified: 5 },
    ];
    expect(orderFiles(tie, 'modified')).toEqual([1, 0]);
  });

  it('adds the modified date or today in each format', () => {
    const sources: SourceFile[] = [{ name: 'a.txt', lastModified: at(2023, 7, 4, 9, 5) }];
    expect(rename(sources, { date: 'before' }).items[0]!.to).toBe('2023-07-04-a.txt');
    expect(
      rename(sources, { date: 'after', dateFormat: 'compact', separator: '_' }).items[0]!.to,
    ).toBe('a_20230704.txt');
    expect(rename(sources, { date: 'before', dateFormat: 'ymd-hm' }).items[0]!.to).toBe(
      '2023-07-04_09-05-a.txt',
    );
    expect(
      rename(sources, { date: 'before', dateFormat: 'dmy', dateSource: 'today' }).items[0]!.to,
    ).toBe('05-12-2026-a.txt');
    expect(formatDate(at(1999, 12, 31, 23, 59), 'ymd-hm')).toBe('1999-12-31_23-59');
  });

  it('applies the steps in a fixed order', () => {
    const sources: SourceFile[] = [{ name: 'IMG 7.JPG', lastModified: at(2024, 5, 6) }];
    const plan = rename(sources, {
      find: 'img ',
      replace: 'beach-',
      letterCase: 'lower',
      numbering: 'after',
      date: 'before',
      prefix: '[',
      suffix: ']',
      extension: 'lower',
    });
    expect(plan.items[0]!.to).toBe('[2024-05-06-beach-7-001].jpg');
  });

  it('flags names that would clash, ignoring case and normalisation', () => {
    const plan = rename(['a.txt', 'A.TXT', 'b.txt'], { extension: 'lower', letterCase: 'lower' });
    expect(plan.items.map((i) => i.duplicate)).toEqual([true, true, false]);
    expect(plan.blocked).toBe(2);
    const nfd = 'é.txt';
    const nfc = 'é.txt';
    expect(rename([nfd, nfc], {}).items.every((i) => i.duplicate)).toBe(true);
    expect(clashKey('Ä.TXT')).toBe(clashKey('ä.txt'));
  });

  it('flags names that file systems refuse', () => {
    const plan = rename(['a.txt', 'b.txt', 'c.txt'], { find: '^.*$', replace: '', useRegex: true });
    expect(plan.items.map((i) => i.to)).toEqual(['.txt', '.txt', '.txt']);
    const slash = rename(['a.txt'], { prefix: 'x/' }).items[0]!;
    expect(slash.problem).toBe(s.problemCharacters('/'));
    expect(rename(['a'], { find: 'a', replace: '' }).items[0]!.problem).toBe(s.problemEmpty);
  });

  it(
    'copes with a large batch in time that grows with its size',
    () => {
      const many = (count: number) =>
        Array.from({ length: count }, (_, i) => ({ name: `IMG_${i}.jpg`, lastModified: i }));
      const options = { ...defaults, numbering: 'replace', digits: 4, order: 'name' } as const;
      // Sorting by name makes n log n the best possible: four times the files, about five times
      // the time, still well under the sixteen of comparing every file with every other.
      const growth = measureGrowth(many, (files) => planRenames(files, options), {
        start: 100,
        max: 5_000,
      });
      expect(growth.ok, growth.detail).toBe(true);
      const plan = planRenames(many(5000), options);
      expect(plan.items[4999]!.to).toBe('5000.jpg');
      expect(plan.blocked).toBe(0);
    },
    GROWTH_TIMEOUT,
  );

  it('does not let a file called __proto__ escape the duplicate check', () => {
    const plan = rename(['__proto__', '__PROTO__', 'constructor'], {});
    expect(plan.items.map((i) => i.duplicate)).toEqual([true, true, false]);
  });
});

describe('nameProblem', () => {
  it('accepts ordinary and Unicode names', () => {
    expect(nameProblem('Résumé 2025 (final).pdf')).toBeNull();
    expect(nameProblem('東京 🎉.txt')).toBeNull();
    expect(nameProblem('.hidden')).toBeNull();
    expect(nameProblem('console.log')).toBeNull();
  });

  it('refuses forbidden characters, naming each once', () => {
    expect(nameProblem('a:b:c?.txt')).toBe(s.problemCharacters(': ?'));
    expect(nameProblem('tab\there')).toBe(s.problemCharacters('U+0009'));
    expect(nameProblem('a\\b')).toBe(s.problemCharacters('\\'));
  });

  it('refuses reserved Windows names, trailing dots and spaces, and dot names', () => {
    expect(nameProblem('CON')).toBe(s.problemReserved('CON'));
    expect(nameProblem('nul.txt')).toBe(s.problemReserved('nul'));
    expect(nameProblem('com1.tar.gz')).toBe(s.problemReserved('com1'));
    expect(nameProblem('name.')).toBe(s.problemTrailing);
    expect(nameProblem('name ')).toBe(s.problemTrailing);
    expect(nameProblem('..')).toBe(s.problemDotName);
    expect(nameProblem('')).toBe(s.problemEmpty);
  });

  it('refuses names over 255 UTF-8 bytes, counting bytes not characters', () => {
    expect(nameProblem('a'.repeat(255))).toBeNull();
    expect(nameProblem('a'.repeat(256))).toBe(s.problemTooLong);
    expect(nameProblem('é'.repeat(127))).toBeNull();
    expect(nameProblem('é'.repeat(128))).toBe(s.problemTooLong);
  });
});

describe('formatSequence', () => {
  it('pads without cutting', () => {
    expect(formatSequence(7, 3)).toBe('007');
    expect(formatSequence(12345, 3)).toBe('12345');
    expect(formatSequence(0, 1)).toBe('0');
    expect(formatSequence(5, 0)).toBe('5');
  });
});

describe('renameSteps', () => {
  it('renames directly when no new name is an old one', () => {
    expect(
      renameSteps(
        [
          { from: 'a.txt', to: 'x.txt' },
          { from: 'b.txt', to: 'b.txt' },
        ],
        't',
      ),
    ).toEqual([{ from: 'a.txt', to: 'x.txt' }]);
  });

  it('goes through temporary names for a swap', () => {
    const steps = renameSteps(
      [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'a' },
      ],
      'k',
    );
    expect(steps).toEqual([
      { from: 'a', to: '.rename-k-0' },
      { from: 'b', to: '.rename-k-1' },
      { from: '.rename-k-0', to: 'b' },
      { from: '.rename-k-1', to: 'a' },
    ]);
  });

  it('goes through a temporary name for a change of case only', () => {
    expect(renameSteps([{ from: 'photo.JPG', to: 'photo.jpg' }], 'z')).toHaveLength(2);
  });

  it('never overwrites: simulated on a case-insensitive folder', () => {
    const plan = rename(['3.txt', '1.txt', '2.txt'], { numbering: 'replace', digits: 1, start: 2 });
    const folder = new Map(plan.items.map((i) => [clashKey(i.from), i.from]));
    for (const step of renameSteps(plan.items, 'q')) {
      expect(folder.has(clashKey(step.to))).toBe(false);
      expect(folder.delete(clashKey(step.from))).toBe(true);
      folder.set(clashKey(step.to), step.to);
    }
    expect([...folder.values()].sort()).toEqual(['2.txt', '3.txt', '4.txt']);
  });
});

describe('sampleSources', () => {
  it('gives five named files with distinct dates', () => {
    const sample = sampleSources();
    expect(sample).toHaveLength(5);
    expect(new Set(sample.map((f) => f.lastModified)).size).toBe(5);
    expect(sample[0]!.name).toBe('meeting notes 3.txt');
  });
});

describe('hostile and Unicode input', () => {
  it('handles Unicode case, zero-width matches and path-like prefixes', () => {
    expect(targets(['Äpfel.txt'], { find: 'ä', replace: 'ae' })).toEqual(['aepfel.txt']);
    expect(targets(['a.txt', 'b.txt'], { find: '$', replace: '_v2', useRegex: true })).toEqual([
      'a_v2.txt',
      'b_v2.txt',
    ]);
    expect(targets(['straße.txt'], { letterCase: 'upper' })).toEqual(['STRASSE.txt']);
    expect(rename(['a.txt', 'b.txt'], { prefix: '../' }).blocked).toBe(2);
    expect(nameProblem(' ')).toBe(s.problemTrailing);
    expect(nameProblem('con.tar.gz')).toBe(s.problemReserved('con'));
    expect(nameProblem('CONSOLE.txt')).toBeNull();
  });
});
