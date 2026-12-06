import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  buildFlags,
  compileRegex,
  describeGroups,
  highlight,
  regexReadout,
  runRegex,
  type RegexOptions,
} from './logic';

function options(pattern: string, overrides: Partial<RegexOptions> = {}): RegexOptions {
  return {
    pattern,
    global: true,
    ignoreCase: false,
    multiline: false,
    dotAll: false,
    unicode: false,
    ...overrides,
  };
}

describe('compileRegex', () => {
  it('builds flags from switches', () => {
    expect(
      buildFlags(options('a', { ignoreCase: true, multiline: true, dotAll: true, unicode: true })),
    ).toBe('gimsu');
    expect(buildFlags(options('a', { global: false }))).toBe('');
  });

  it('explains invalid patterns without repeating the pattern', () => {
    try {
      compileRegex(options('(unclosed'));
      throw new Error('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ToolError);
      expect((error as ToolError).detail).not.toContain('(unclosed');
      expect((error as ToolError).detail?.length).toBeGreaterThan(3);
    }
  });

  it('requires a pattern', () => {
    expect(() => compileRegex(options(''))).toThrow(/Enter a pattern/);
  });
});

describe('runRegex', () => {
  it('finds every match with positions', () => {
    const { matches } = runRegex('cat hat bat', options('[a-z]at'));
    expect(matches.map((match) => [match.index, match.text])).toEqual([
      [0, 'cat'],
      [4, 'hat'],
      [8, 'bat'],
    ]);
  });

  it('returns only the first match without the global flag', () => {
    expect(runRegex('aaa', options('a', { global: false })).matches).toHaveLength(1);
  });

  it('captures numbered and named groups, including ones that did not participate', () => {
    const [match] = runRegex(
      '2026-03-14',
      options('(?<year>\\d{4})-(\\d{2})(-(\\d{2}))?(x)?'),
    ).matches;
    expect(match?.groups).toEqual(['2026', '03', '-14', '14', undefined]);
    expect(match?.named).toEqual({ year: '2026' });
    expect(describeGroups(match!)).toContain('5: (not matched)');
    expect(describeGroups(match!)).toContain('year: 2026');
  });

  it('honours the ignore-case, multiline and dot-all flags', () => {
    expect(runRegex('Abc ABC', options('abc', { ignoreCase: true })).matches).toHaveLength(2);
    expect(runRegex('a\nb', options('^.$', { multiline: true })).matches).toHaveLength(2);
    expect(runRegex('a\nb', options('a.b')).matches).toHaveLength(0);
    expect(runRegex('a\nb', options('a.b', { dotAll: true })).matches).toHaveLength(1);
  });

  it('terminates on patterns that match the empty string', () => {
    const { matches } = runRegex('abc', options('x*'));
    expect(matches.map((match) => match.index)).toEqual([0, 1, 2, 3]);
  });

  it('steps over astral characters in unicode mode', () => {
    const { matches } = runRegex('😀😀', options('', { unicode: true, pattern: '(?:)' }));
    expect(matches.map((match) => match.index)).toEqual([0, 2, 4]);
  });

  it('stops at the limit and says so', () => {
    const result = runRegex('a'.repeat(50), options('a'), 10);
    expect(result.matches).toHaveLength(10);
    expect(result.truncated).toBe(true);
  });
});

describe('presentation', () => {
  it('highlights matches and keeps the text intact', () => {
    const text = 'one two three';
    const segments = highlight(text, runRegex(text, options('t\\w+')).matches);
    expect(segments).toEqual([
      { text: 'one ' },
      { text: 'two', tone: 'hit' },
      { text: ' ' },
      { text: 'three', tone: 'hit' },
    ]);
    expect(segments.map((segment) => segment.text).join('')).toBe(text);
  });

  it('skips empty matches when highlighting', () => {
    expect(highlight('ab', runRegex('ab', options('x*')).matches)).toEqual([{ text: 'ab' }]);
  });

  it('summarises results', () => {
    expect(regexReadout('abc', runRegex('abc', options('z'))).summary?.text).toBe('No matches.');
    const readout = regexReadout('a1 b2', runRegex('a1 b2', options('([a-z])(\\d)')));
    expect(readout.summary?.text).toBe('2 matches with flags "g".');
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.columns).toEqual(['#', 'Position', 'Match', 'Groups']);
    expect(table?.kind === 'table' && table.rows[1]).toEqual(['2', '3–5', 'b2', '1: b  ·  2: 2']);
  });
});
