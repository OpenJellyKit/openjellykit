import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  compilePattern,
  findMatches,
  flagsFor,
  groupCount,
  groupNames,
  splitByPattern,
} from './index';

describe('flagsFor', () => {
  it('always includes g and adds each chosen flag', () => {
    expect(flagsFor({})).toBe('g');
    expect(flagsFor({ ignoreCase: true, multiline: true, dotAll: true, unicode: true })).toBe(
      'gimsu',
    );
  });
});

describe('compilePattern', () => {
  it('compiles a valid pattern with the given flags', () => {
    const re = compilePattern('a+', 'gi');
    expect(re.source).toBe('a+');
    expect(re.flags).toBe('gi');
  });

  it('asks for a pattern when there is none', () => {
    expect(() => compilePattern('', 'g')).toThrow('Enter a pattern.');
  });

  it('keeps the engine’s reason for a syntax error without repeating the pattern', () => {
    try {
      compilePattern('(a', 'g');
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ToolError);
      expect((error as ToolError).message).toBe('That pattern is not a valid regular expression.');
      expect((error as ToolError).detail).toMatch(/unterminated group/i);
      expect((error as ToolError).detail).not.toContain('/(a/');
    }
    expect(() => compilePattern('\\-', 'gu')).toThrow(ToolError);
  });
});

describe('groups', () => {
  it('counts capturing groups but not non-capturing ones or lookarounds', () => {
    expect(groupCount(/abc/)).toBe(0);
    expect(groupCount(/(a)(?:b)(c(d))(?=e)/g)).toBe(3);
    expect(groupCount(/(?<year>\d{4})-(?<month>\d\d)/)).toBe(2);
    expect(groupCount(/x|(y)/y)).toBe(1);
  });

  it('lists named groups in order', () => {
    expect(groupNames(/(?<year>\d{4})-(\d\d)-(?<day>\d\d)/)).toEqual(['year', 'day']);
    expect(groupNames(/(a)/)).toEqual([]);
  });
});

describe('findMatches', () => {
  it('finds every match with its position and groups', () => {
    const { matches, truncated } = findMatches(/(\w)(\d)?/g, 'a1 b');
    expect(truncated).toBe(false);
    expect(matches).toEqual([
      { index: 0, text: 'a1', groups: ['a', '1'], named: {} },
      { index: 3, text: 'b', groups: ['b', undefined], named: {} },
    ]);
  });

  it('works without the g flag and leaves the given regex untouched', () => {
    const re = /o/;
    expect(findMatches(re, 'foo boo').matches).toHaveLength(4);
    expect(re.lastIndex).toBe(0);
  });

  it('agrees with matchAll, including empty matches and astral characters', () => {
    const cases: [RegExp, string][] = [
      [/a*/g, 'baaac'],
      [/(?:)/g, 'ab😀c'],
      [/(?:)/gu, 'ab😀c'],
      [/\b/g, 'hi there'],
      [/^/gm, 'one\ntwo\n'],
      [/./gu, 'é😀ж'],
    ];
    for (const [re, text] of cases) {
      expect(findMatches(re, text).matches.map((m) => [m.index, m.text])).toEqual(
        [...text.matchAll(re)].map((m) => [m.index, m[0]]),
      );
    }
  });

  it('stops at the limit and says so', () => {
    const { matches, truncated } = findMatches(/\d/g, '0123456789', 3);
    expect(matches.map((m) => m.text)).toEqual(['0', '1', '2']);
    expect(truncated).toBe(true);
    expect(findMatches(/\d/g, '012', 3).truncated).toBe(false);
  });

  it('keeps a named group called __proto__ as data', () => {
    const { matches } = findMatches(/(?<__proto__>x)/g, 'x');
    expect(Object.keys(matches[0]!.named)).toEqual(['__proto__']);
    expect(matches[0]!.named['__proto__']).toBe('x');
  });

  it('handles empty text and a long input', () => {
    expect(findMatches(/x/g, '').matches).toEqual([]);
    expect(findMatches(/x*/g, '').matches).toHaveLength(1);
    expect(findMatches(/\d+/g, '12 '.repeat(200_000)).matches).toHaveLength(200_000);
  });
});

describe('splitByPattern', () => {
  it('splits like String.prototype.split for patterns without groups', () => {
    const cases: [RegExp, string][] = [
      [/,/, 'a,b,,c'],
      [/,/, ',a,'],
      [/\s*;\s*/, 'one ; two;three  ;'],
      [/(?:)/, 'abc'],
      [/(?:)/u, 'a😀b'],
      [/(?:)/, 'a😀b'],
      [/x*/, 'axxbxc'],
      [/\b/, 'hello big world'],
      [/$/m, 'one\ntwo'],
      [/^/m, 'one\ntwo'],
      [/a/i, 'bAnAna'],
      [/\d+/, '123'],
      [/z/, 'no match here'],
    ];
    for (const [re, text] of cases) {
      expect(splitByPattern(re, text).pieces, `${re} on ${text}`).toEqual(text.split(re));
    }
  });

  it('returns the delimiters between the pieces', () => {
    expect(splitByPattern(/\s*([,;])\s*/, 'a , b;c')).toEqual({
      pieces: ['a', 'b', 'c'],
      delimiters: [' , ', ';'],
    });
  });

  it('matches split on random inputs', () => {
    const patterns = [/a/, /a*/, /b?/, /(?:ab)+/, /\s+/, /(?:)/, /[😀]/u, /$/];
    const alphabet = ['a', 'b', ' ', '😀', 'c'];
    let seed = 11;
    for (let round = 0; round < 400; round += 1) {
      let text = '';
      const length = round % 9;
      for (let i = 0; i < length; i += 1) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        text += alphabet[seed % alphabet.length];
      }
      if (text === '') continue;
      const re = patterns[round % patterns.length]!;
      const { pieces, delimiters } = splitByPattern(re, text);
      expect(pieces, `${re} on ${JSON.stringify(text)}`).toEqual(text.split(re));
      expect(pieces.length).toBe(delimiters.length + 1);
      expect(pieces.map((piece, i) => piece + (delimiters[i] ?? '')).join('')).toBe(text);
    }
  });

  it('gives one empty piece for empty text', () => {
    expect(splitByPattern(/,/, '')).toEqual({ pieces: [''], delimiters: [] });
  });

  it('splits a large input in linear time', () => {
    const text = 'word, '.repeat(200_000);
    const started = performance.now();
    expect(splitByPattern(/,\s*/, text).pieces).toHaveLength(200_001);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
