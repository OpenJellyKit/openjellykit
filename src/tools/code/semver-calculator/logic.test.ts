import { describe, expect, it } from 'vitest';
import { GROWTH_TIMEOUT, measureGrowth } from '@/lib/growth';
import { ToolError } from '@/lib/errors';
import { defaultValues } from '@/lib/fields';
import { bumpReadout, calculate, compareReadout, parseReadout, rangeReadout } from './logic';
import { fields } from './options';
import {
  changeType,
  compare,
  formatFull,
  formatRange,
  formatVersion,
  increment,
  parseRange,
  parseVersion,
  satisfies,
  type ReleaseType,
} from './semver';

const P = parseVersion;
const inc = (version: string, type: ReleaseType, preid = '') =>
  formatVersion(increment(P(version), type, preid));
const sat = (version: string, range: string) => satisfies(P(version), parseRange(range));
const means = (range: string) => formatRange(parseRange(range));

function message(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    if (error instanceof ToolError) return error.message;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('parseVersion', () => {
  it('splits a full version', () => {
    expect(P('1.2.3-alpha.10.beta+exp.sha.5114f85')).toEqual({
      major: 1,
      minor: 2,
      patch: 3,
      prerelease: ['alpha', 10, 'beta'],
      build: ['exp', 'sha', '5114f85'],
    });
  });

  it('accepts a leading v or = and surrounding space', () => {
    expect(formatFull(P('  v1.0.0 '))).toBe('1.0.0');
    expect(formatFull(P('=1.0.0+001'))).toBe('1.0.0+001');
    expect(formatFull(P('V2.0.0'))).toBe('2.0.0');
  });

  it('allows hyphens inside identifiers and leading zeros in build metadata', () => {
    expect(P('1.0.0-x-y-z.--').prerelease).toEqual(['x-y-z', '--']);
    expect(P('1.0.0+0017').build).toEqual(['0017']);
  });

  it('rejects malformed versions with a specific reason', () => {
    expect(message(() => P(''))).toBe('Enter a version.');
    expect(message(() => P('   '))).toBe('Enter a version.');
    expect(message(() => P('1.2'))).toBe('“1.2” is not a valid semantic version.');
    expect(message(() => P('1.2.3.4'))).toBe('“1.2.3.4” is not a valid semantic version.');
    expect(message(() => P('1.02.3'))).toBe(
      'The minor number has a leading zero, which semantic versioning does not allow.',
    );
    expect(message(() => P('1.2.3-01'))).toBe(
      'The prerelease identifier “01” is a number with a leading zero, which is not allowed.',
    );
    expect(message(() => P('1.2.3-a..b'))).toBe(
      'The prerelease part has an empty identifier (two dots in a row, or a dot at an end).',
    );
    expect(message(() => P('1.2.3+'))).toBe(
      'The build part has an empty identifier (two dots in a row, or a dot at an end).',
    );
    expect(message(() => P('1.2.3-beta_1'))).toBe(
      'The prerelease identifier “beta_1” may contain only letters, digits and hyphens.',
    );
    expect(message(() => P('9007199254740992.0.0'))).toBe(
      'The major number is larger than 9,007,199,254,740,991, the most npm accepts.',
    );
    expect(message(() => P('1.2.x'))).toBe('“1.2.x” is not a valid semantic version.');
    expect(message(() => P('1.2.3' + 'a'.repeat(300)))).toBe(
      'A version can be at most 256 characters long.',
    );
  });

  it('rejects non-ASCII letters and digits', () => {
    expect(message(() => P('1.0.0-βeta'))).toBe(
      'The prerelease identifier “βeta” may contain only letters, digits and hyphens.',
    );
    expect(message(() => P('١.٢.٣'))).toBe('“١.٢.٣” is not a valid semantic version.');
    expect(message(() => P('1.0.0-🚀'))).toBe(
      'The prerelease identifier “🚀” may contain only letters, digits and hyphens.',
    );
  });

  it('keeps the largest safe numbers exact', () => {
    expect(P('9007199254740991.0.0').major).toBe(9007199254740991);
    // A numeric prerelease identifier beyond 2^53 is kept as text and still ordered as a number.
    const huge = P('1.0.0-99999999999999999999');
    expect(huge.prerelease).toEqual(['99999999999999999999']);
    expect(compare(huge, P('1.0.0-100000000000000000000'))).toBe(-1);
    expect(compare(huge, P('1.0.0-9'))).toBe(1);
  });
});

describe('compare', () => {
  it('orders the example chain from the specification', () => {
    const chain = [
      '1.0.0-alpha',
      '1.0.0-alpha.1',
      '1.0.0-alpha.beta',
      '1.0.0-beta',
      '1.0.0-beta.2',
      '1.0.0-beta.11',
      '1.0.0-rc.1',
      '1.0.0',
      '2.0.0',
      '2.1.0',
      '2.1.1',
    ].map(P);
    for (let i = 0; i < chain.length - 1; i++) {
      expect(compare(chain[i]!, chain[i + 1]!)).toBe(-1);
      expect(compare(chain[i + 1]!, chain[i]!)).toBe(1);
    }
    const shuffled = [...chain].reverse().sort(compare);
    expect(shuffled.map(formatVersion)).toEqual(chain.map(formatVersion));
  });

  it('ignores build metadata and compares numbers numerically', () => {
    expect(compare(P('1.0.0+a'), P('1.0.0+b'))).toBe(0);
    expect(compare(P('1.10.0'), P('1.9.0'))).toBe(1);
    expect(compare(P('1.0.0-Beta'), P('1.0.0-alpha'))).toBe(-1); // ASCII: upper case first
  });
});

describe('changeType', () => {
  const diff = (a: string, b: string) => changeType(P(a), P(b));
  it('matches npm diff', () => {
    expect(diff('1.2.3', '1.2.3')).toBeNull();
    expect(diff('1.2.3+a', '1.2.3+b')).toBeNull();
    expect(diff('1.2.3', '2.0.0')).toBe('major');
    expect(diff('2.0.0', '1.2.3')).toBe('major');
    expect(diff('1.2.3', '1.3.0')).toBe('minor');
    expect(diff('1.2.3', '1.2.4')).toBe('patch');
    expect(diff('1.2.3', '2.0.0-pre')).toBe('premajor');
    expect(diff('1.2.3', '1.3.0-pre')).toBe('preminor');
    expect(diff('1.2.3', '1.2.4-pre')).toBe('prepatch');
    expect(diff('1.2.3-pre.0', '1.2.3-pre.1')).toBe('prerelease');
    expect(diff('1.0.0-1', '1.0.0')).toBe('major');
    expect(diff('1.1.0-1', '1.1.0')).toBe('minor');
    expect(diff('1.1.1-1', '1.1.1')).toBe('patch');
    expect(diff('0.0.0-1', '0.0.0')).toBe('major');
  });
});

describe('increment', () => {
  it('bumps releases', () => {
    expect(inc('1.2.3', 'major')).toBe('2.0.0');
    expect(inc('1.2.3', 'minor')).toBe('1.3.0');
    expect(inc('1.2.3', 'patch')).toBe('1.2.4');
    expect(inc('1.2.3+build.7', 'patch')).toBe('1.2.4');
  });

  it('finishes a prerelease the way npm does', () => {
    expect(inc('2.0.0-beta.4', 'major')).toBe('2.0.0');
    expect(inc('2.1.0-beta.4', 'major')).toBe('3.0.0');
    expect(inc('1.3.0-rc.1', 'minor')).toBe('1.3.0');
    expect(inc('1.3.1-rc.1', 'minor')).toBe('1.4.0');
    expect(inc('1.2.4-0', 'patch')).toBe('1.2.4');
  });

  it('makes pre-releases', () => {
    expect(inc('1.2.3', 'premajor')).toBe('2.0.0-0');
    expect(inc('1.2.3', 'preminor', 'beta')).toBe('1.3.0-beta.0');
    expect(inc('1.2.3', 'prepatch', 'rc')).toBe('1.2.4-rc.0');
    expect(inc('1.2.3', 'prerelease')).toBe('1.2.4-0');
    expect(inc('1.2.3', 'prerelease', 'alpha')).toBe('1.2.4-alpha.0');
    expect(inc('1.2.4-0', 'prerelease')).toBe('1.2.4-1');
    expect(inc('1.2.4-alpha.9', 'prerelease')).toBe('1.2.4-alpha.10');
    expect(inc('1.2.4-alpha.9', 'prerelease', 'alpha')).toBe('1.2.4-alpha.10');
    expect(inc('1.2.4-alpha.9', 'prerelease', 'beta')).toBe('1.2.4-beta.0');
    expect(inc('1.2.4-alpha', 'prerelease')).toBe('1.2.4-alpha.0');
    expect(inc('1.2.4-alpha', 'prerelease', 'alpha')).toBe('1.2.4-alpha.0');
    expect(inc('1.2.4-1.beta', 'prerelease')).toBe('1.2.4-2.beta');
    expect(inc('1.2.4-rc.1', 'premajor', 'rc')).toBe('2.0.0-rc.0');
  });

  it('refuses a bad label and a number that would overflow', () => {
    expect(message(() => inc('1.0.0', 'prerelease', 'be ta'))).toBe(
      '“be ta” cannot be used as a prerelease label: use letters, digits, hyphens and dots.',
    );
    expect(message(() => inc('1.0.0', 'prerelease', '01'))).toBe(
      '“01” cannot be used as a prerelease label: use letters, digits, hyphens and dots.',
    );
    expect(message(() => inc('9007199254740991.0.0', 'major'))).toBe(
      'The major number is larger than 9,007,199,254,740,991, the most npm accepts.',
    );
  });
});

describe('parseRange', () => {
  it('rewrites ranges as npm does', () => {
    expect(means('^1.2.3')).toEqual(['>=1.2.3 <2.0.0-0']);
    expect(means('^0.2.3')).toEqual(['>=0.2.3 <0.3.0-0']);
    expect(means('^0.0.3')).toEqual(['>=0.0.3 <0.0.4-0']);
    expect(means('^1.2.3-beta.2')).toEqual(['>=1.2.3-beta.2 <2.0.0-0']);
    expect(means('^1.2.x')).toEqual(['>=1.2.0 <2.0.0-0']);
    expect(means('^0.0.x')).toEqual(['>=0.0.0 <0.1.0-0']);
    expect(means('^0.x')).toEqual(['>=0.0.0 <1.0.0-0']);
    expect(means('~1.2.3')).toEqual(['>=1.2.3 <1.3.0-0']);
    expect(means('~1.2')).toEqual(['>=1.2.0 <1.3.0-0']);
    expect(means('~1')).toEqual(['>=1.0.0 <2.0.0-0']);
    expect(means('~>0.2.3')).toEqual(['>=0.2.3 <0.3.0-0']);
    expect(means('1.x')).toEqual(['>=1.0.0 <2.0.0-0']);
    expect(means('1.2.*')).toEqual(['>=1.2.0 <1.3.0-0']);
    expect(means('*')).toEqual(['*']);
    expect(means('1.2.3 - 2.3.4')).toEqual(['>=1.2.3 <=2.3.4']);
    expect(means('1.2 - 2.3.4')).toEqual(['>=1.2.0 <=2.3.4']);
    expect(means('1.2.3 - 2.3')).toEqual(['>=1.2.3 <2.4.0-0']);
    expect(means('1.2.3 - 2')).toEqual(['>=1.2.3 <3.0.0-0']);
    expect(means('>1')).toEqual(['>=2.0.0']);
    expect(means('>1.2')).toEqual(['>=1.3.0']);
    expect(means('<1.2')).toEqual(['<1.2.0-0']);
    expect(means('<=1.2')).toEqual(['<1.3.0-0']);
    expect(means('>= 1.2.3 < 2')).toEqual(['>=1.2.3 <2.0.0-0']);
    expect(means('1.2.7 || >=1.2.9 <2.0.0')).toEqual(['1.2.7', '>=1.2.9 <2.0.0']);
    expect(means('>*')).toEqual(['<0.0.0-0']);
  });

  it('rejects what a range cannot contain', () => {
    expect(message(() => parseRange(''))).toBe('Enter a range.');
    expect(message(() => parseRange('latest'))).toBe(
      '“latest” is not something a version range can contain.',
    );
    expect(message(() => parseRange('>=1.2.3 <'))).toBe(
      '“<” is not something a version range can contain.',
    );
    expect(message(() => parseRange('1.2-beta'))).toBe(
      '“1.2-beta” is not something a version range can contain.',
    );
    expect(message(() => parseRange('^1.02'))).toBe(
      'The minor number has a leading zero, which semantic versioning does not allow.',
    );
    expect(message(() => parseRange('1'.repeat(3000)))).toBe(
      'A range can be at most 2048 characters long.',
    );
  });

  it(
    'parses a long, adversarial range in time that grows with its length',
    () => {
      const range = (count: number) =>
        Array.from({ length: count }, (_, i) => `>=${i}.0.0 <${i}.9.9`).join(' || ');
      expect(sat('75.5.0', range(80))).toBe(true);
      // Eighty alternatives is about as many as the 2048-character limit allows.
      const growth = measureGrowth(range, (text) => sat('99.0.0', text), { start: 5, max: 20 });
      expect(growth.ok, growth.detail).toBe(true);
    },
    GROWTH_TIMEOUT,
  );
});

describe('satisfies', () => {
  it('matches the npm documentation examples', () => {
    expect(sat('1.2.7', '1.2.7 || >=1.2.9 <2.0.0')).toBe(true);
    expect(sat('1.2.9', '1.2.7 || >=1.2.9 <2.0.0')).toBe(true);
    expect(sat('1.4.6', '1.2.7 || >=1.2.9 <2.0.0')).toBe(true);
    expect(sat('1.2.8', '1.2.7 || >=1.2.9 <2.0.0')).toBe(false);
    expect(sat('2.0.0', '1.2.7 || >=1.2.9 <2.0.0')).toBe(false);
    expect(sat('3.4.5-alpha.9', '>1.2.3-alpha.3')).toBe(false);
    expect(sat('1.2.3-alpha.7', '>1.2.3-alpha.3')).toBe(true);
    expect(sat('1.2.3', '>1.2.3-alpha.3')).toBe(true);
  });

  it('treats boundaries and prereleases correctly', () => {
    expect(sat('2.0.0-0', '^1.2.3')).toBe(false);
    expect(sat('1.9.9', '^1.2.3')).toBe(true);
    expect(sat('1.3.0-beta', '^1.2.3')).toBe(false);
    expect(sat('1.2.3-beta.4', '^1.2.3-beta.2')).toBe(true);
    expect(sat('1.2.4-beta.4', '^1.2.3-beta.2')).toBe(false);
    expect(sat('0.0.4', '^0.0.3')).toBe(false);
    expect(sat('1.2.3+build', '1.2.3')).toBe(true);
    expect(sat('0.0.0', '*')).toBe(true);
    expect(sat('1.0.0-rc.1', '*')).toBe(false);
    expect(sat('9.9.9', '>*')).toBe(false);
    expect(sat('2.3.4', '1.2.3 - 2.3.4')).toBe(true);
    expect(sat('2.3.5', '1.2.3 - 2.3.4')).toBe(false);
  });
});

describe('readouts', () => {
  it('compares two versions', () => {
    const r = compareReadout('2.4.0-beta.3', '2.4.0');
    expect(r.summary?.text).toBe('2.4.0-beta.3 is lower than 2.4.0');
    expect(r.sections[0]).toMatchObject({
      kind: 'stats',
      stats: [{ value: '<' }, { value: 'Minor' }],
    });
    const same = compareReadout('1.0.0+a', '1.0.0+b');
    expect(same.summary?.text).toBe('1.0.0+a and 1.0.0+b have the same precedence');
    expect(same.sections.at(-1)).toMatchObject({ kind: 'note' });
  });

  it('bumps and lists every release type', () => {
    const r = bumpReadout('1.9.4', 'minor', '');
    expect(r.summary?.text).toBe('Minor: 1.9.4 becomes 1.10.0');
    const table = r.sections[1];
    expect(table?.kind === 'table' && table.rows.length).toBe(7);
  });

  it('tests a list of versions against a range, reporting invalid lines', () => {
    const r = rangeReadout('^2.3.0 || >=3.1 <3.4', '2.2.9\n2.3.0\n3.2.0-rc.1\n3.3.5\n3.4.0\nnope');
    expect(r.summary?.text).toBe('2 of 6 versions satisfy the range');
    expect(rangeReadout('^1.0.0', '1.2.0').summary?.text).toBe(
      '1 of 1 version satisfies the range',
    );
    const table = r.sections.find((x) => x.kind === 'table');
    expect(table?.kind === 'table' && table.rows.map((row) => row[1])).toEqual([
      'No',
      'Yes',
      'No',
      'Yes',
      'No',
      'Not valid: “nope” is not a valid semantic version.',
    ]);
    expect(r.sections[0]).toMatchObject({ stats: [{ value: '3.3.5' }, { value: '2.3.0' }] });
    expect(r.sections[1]).toMatchObject({ text: '>=2.3.0 <3.0.0-0\n>=3.1.0 <3.4.0-0' });
  });

  it('handles an empty or oversized version list', () => {
    expect(rangeReadout('*', '  \n ').summary).toBeUndefined();
    const many = Array.from({ length: 1001 }, () => '1.0.0').join('\n');
    expect(message(() => rangeReadout('*', many))).toBe('Test at most 1000 versions at once.');
    const thousand = Array.from({ length: 1000 }, (_, i) => `1.${i}.0`).join('\n');
    expect(rangeReadout('^1.500.0', thousand).summary?.text).toBe(
      '500 of 1,000 versions satisfy the range',
    );
  });

  it('parses a version into its parts', () => {
    const r = parseReadout('v3.0.0-rc.2+build.20261204');
    expect(r.summary?.text).toBe('3.0.0-rc.2+build.20261204 is a valid semantic version');
    expect(r.sections.at(-1)).toMatchObject({ kind: 'note' });
    const ids = r.sections.find((x) => x.kind === 'table');
    expect(ids?.kind === 'table' && ids.rows).toEqual([
      ['rc', 'Prerelease', 'Alphanumeric'],
      ['2', 'Prerelease', 'Numeric'],
      ['build', 'Build metadata', 'Alphanumeric'],
      ['20261204', 'Build metadata', 'Numeric'],
    ]);
    expect(parseReadout('0.4.1').sections[0]).toMatchObject({
      rows: expect.arrayContaining([
        expect.objectContaining({ value: 'Initial development (0.y.z): anything may change' }),
      ]),
    });
  });

  it('computes every mode from the default form', () => {
    const values = defaultValues(fields);
    for (const mode of ['compare', 'bump', 'range', 'parse'] as const) {
      expect(calculate({ ...values, mode }).sections.length).toBeGreaterThan(0);
    }
  });
});

describe('agreement with npm semver on its own fixtures', () => {
  it.each([
    ['1.0.0 - 2.0.0', '1.2.3'],
    ['^1.2.3+build', '1.3.0'],
    ['1.2.3-pre+asdf - 2.4.3-pre+asdf', '1.2.3-pre.2'],
    ['1.2.3-pre+asdf - 2.4.3-pre+asdf', '2.4.3-alpha'],
    ['>=*', '0.2.4'],
    ['<\t2.0.0', '0.2.9'],
    ['>=   1.0.0', '1.0.1'],
    ['>=0.2.3 || <0.0.1', '0.0.0'],
    ['||', '1.3.4'],
    ['1.2.x || 2.x', '2.1.3'],
    ['2.3', '2.3.1'],
    ['~0.0.1', '0.0.2'],
    ['~> 1', '1.2.3'],
    ['~v0.5.4-pre', '0.5.4'],
    ['<=0.7.x', '0.6.2'],
    ['~1.2.1 >=1.2.3 1.2.3', '1.2.3'],
    ['^0.1', '0.1.2'],
    ['^1.2 ^1', '1.4.2'],
    ['^1.2.3-alpha', '1.2.3-pre'],
    ['^0.0.1-alpha', '0.0.1-beta'],
    ['^x', '1.2.3'],
    ['x - 1.0.0', '0.9.7'],
    ['1.x - x', '1.9.7'],
    ['<=7.x', '7.9.9'],
  ])('%s includes %s', (range, version) => expect(sat(version, range)).toBe(true));

  it.each([
    ['1.2.3+asdf - 2.4.3+asdf', '2.4.3-alpha'],
    ['^1.2.3+build', '1.2.0'],
    ['^1.2', '1.2.0-pre'],
    ['>1.2', '1.3.0-beta'],
    ['<=1.2.3', '1.2.3-beta'],
    ['>=0.7.x', '0.7.0-asdf'],
    ['<=2.0.0', '2.2.9'],
    ['>=0.2.3 || <0.0.1', '0.0.3'],
    ['~0.0.1', '0.1.0-alpha'],
    ['~>3.2.1', '3.3.2'],
    ['<1', '1.0.0'],
    ['<0.7.x', '0.7.2'],
    ['=1.2.3', '1.2.3-beta'],
    ['>1.2', '1.2.8'],
    ['^0.0.1', '0.0.2'],
    ['^1.2.3', '2.0.0-alpha'],
    ['>=1.0.0 <1.1.0', '1.1.0-pre'],
    ['*', '1.0.0-beta'],
  ])('%s excludes %s', (range, version) => expect(sat(version, range)).toBe(false));

  it.each([
    ['1.2.3-4', 'patch', '', '1.2.3'],
    ['1.2.3-alpha.0.beta', 'minor', '', '1.3.0'],
    ['1.2.3-alpha.9.beta', 'prerelease', '', '1.2.3-alpha.10.beta'],
    ['1.2.3-alpha.10.beta.0', 'prerelease', '', '1.2.3-alpha.10.beta.1'],
    ['1.2.0-1', 'prepatch', 'dev', '1.2.1-dev.0'],
    ['1.2.3-alpha.0', 'prerelease', 'dev', '1.2.3-dev.0'],
    ['1.2.3-alpha.10.0.beta', 'prerelease', 'alpha', '1.2.3-alpha.10.1.beta'],
    ['1.2.3-dev.bar', 'prerelease', 'dev', '1.2.3-dev.0'],
    ['1.0.0-1', 'major', 'dev', '1.0.0'],
  ] as const)('inc %s %s %s is %s', (version, type, preid, expected) =>
    expect(inc(version, type, preid)).toBe(expected),
  );

  it.each([
    ['1.0.1', '1.1.0-pre', 'preminor'],
    ['0.0.1', '0.0.1-pre-2', 'patch'],
    ['1.1.0-pre-1', '1.1.0-pre-2', 'prerelease'],
    ['0.0.2-1', '0.1.0', 'minor'],
    ['0.0.0-1', '0.0.0', 'major'],
    ['1.0.0-1', '2.0.0-1', 'premajor'],
    ['1.7.2-1', '1.8.1', 'minor'],
    ['2.0.0-1', '2.1.1', 'major'],
    ['1.0.0+a', '1.0.0+b', null],
  ])('diff %s %s is %s', (a, b, expected) => expect(changeType(P(a), P(b))).toBe(expected));

  it('orders the specification example list', () => {
    const list = [
      '1.0.0-alpha',
      '1.0.0-alpha.1',
      '1.0.0-alpha.beta',
      '1.0.0-beta',
      '1.0.0-beta.2',
      '1.0.0-beta.11',
      '1.0.0-rc.1',
      '1.0.0',
    ];
    for (let i = 1; i < list.length; i++) {
      expect(compare(P(list[i - 1] as string), P(list[i] as string))).toBe(-1);
    }
  });

  it('rejects hostile ranges with a message instead of crashing', () => {
    for (const range of ['^', '>=', '^^1', '1.2.3 -', '1..2', '1.2.3.4', 'blerg', '1.2-beta']) {
      expect(() => parseRange(range)).toThrow(ToolError);
    }
    expect(() => parseRange('^9007199254740991.0.0')).toThrow(ToolError);
  });

  it('keeps the largest range and version list fast', () => {
    const range = Array.from({ length: 300 }, (_, i) => `^${i}.0.0`)
      .join('||')
      .slice(0, 2048)
      .replace(/\|+$/, '');
    const versions = Array.from({ length: 1000 }, (_, i) => `${i % 300}.1.${i}`).join('\n');
    const start = performance.now();
    const readout = rangeReadout(range, versions);
    expect(performance.now() - start).toBeLessThan(2000);
    expect(readout.summary?.text).toMatch(/of 1,000 versions/);
  });

  it('rejects versions with non-ASCII digits or letters', () => {
    for (const bad of ['١.٢.٣', '1.2.3-béta', '1.2.3+ß', '１.2.3']) {
      expect(() => P(bad)).toThrow(ToolError);
    }
  });
});
