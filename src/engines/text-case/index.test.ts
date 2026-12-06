import { describe, expect, it } from 'vitest';
import { GROWTH_TIMEOUT, measureGrowth } from '@/lib/growth';
import { splitWords, toDelimited, toDelimitedLines } from '.';

describe('splitWords', () => {
  it('splits plain phrases at spaces and punctuation', () => {
    expect(splitWords('Hello, world!  How are you?')).toEqual([
      'Hello',
      'world',
      'How',
      'are',
      'you',
    ]);
  });

  it('splits identifiers in every common style', () => {
    expect(splitWords('fooBarBaz')).toEqual(['foo', 'Bar', 'Baz']);
    expect(splitWords('FooBarBaz')).toEqual(['Foo', 'Bar', 'Baz']);
    expect(splitWords('foo_bar-baz.qux/quux\\end')).toEqual([
      'foo',
      'bar',
      'baz',
      'qux',
      'quux',
      'end',
    ]);
    expect(splitWords('MAX_RETRY_COUNT')).toEqual(['MAX', 'RETRY', 'COUNT']);
  });

  it('keeps an acronym together and starts the next word at its last capital', () => {
    expect(splitWords('parseHTTPResponse')).toEqual(['parse', 'HTTP', 'Response']);
    expect(splitWords('XMLParser')).toEqual(['XML', 'Parser']);
    expect(splitWords('apiBaseURL')).toEqual(['api', 'Base', 'URL']);
  });

  it('breaks after a digit before a capital but keeps digits inside a word', () => {
    expect(splitWords('html5Video')).toEqual(['html5', 'Video']);
    expect(splitWords('v2api')).toEqual(['v2api']);
    expect(splitWords('version 2 api')).toEqual(['version', '2', 'api']);
  });

  it('removes apostrophes without breaking the word', () => {
    expect(splitWords("don't stop")).toEqual(['dont', 'stop']);
    expect(splitWords('user’s id')).toEqual(['users', 'id']);
  });

  it('keeps accents, combining marks and non-Latin scripts in their words', () => {
    expect(splitWords('Crème Brûlée')).toEqual(['Crème', 'Brûlée']);
    // Decomposed é (e + U+0301) stays one word.
    expect(splitWords('café au lait')).toEqual(['café', 'au', 'lait']);
    expect(splitWords('Привет мир')).toEqual(['Привет', 'мир']);
    expect(splitWords('नमस्ते दुनिया')).toEqual(['नमस्ते', 'दुनिया']);
    expect(splitWords('東京 タワー')).toEqual(['東京', 'タワー']);
  });

  it('drops emoji and lone marks, which cannot start a word', () => {
    expect(splitWords('🎉 party 🎉')).toEqual(['party']);
    expect(splitWords('́')).toEqual([]);
  });

  it('returns no words for empty or separator-only input', () => {
    expect(splitWords('')).toEqual([]);
    expect(splitWords('   \t ')).toEqual([]);
    expect(splitWords('--__..//')).toEqual([]);
  });

  it('is not misled by keys like __proto__', () => {
    expect(splitWords('__proto__')).toEqual(['proto']);
  });
});

describe('toDelimited', () => {
  it('joins with any separator in each letter case', () => {
    expect(toDelimited('User Profile Card', '.', 'lower')).toBe('user.profile.card');
    expect(toDelimited('userProfileCard', '/', 'lower')).toBe('user/profile/card');
    expect(toDelimited('user profile card', '_', 'upper')).toBe('USER_PROFILE_CARD');
    expect(toDelimited('parseHTTPResponse', '.', 'keep')).toBe('parse.HTTP.Response');
  });

  it('collapses runs of separators and drops them at the ends', () => {
    expect(toDelimited('  --first -- name..  ', '.', 'lower')).toBe('first.name');
  });

  it('follows Unicode case rules', () => {
    expect(toDelimited('STRASSE Ödön', '.', 'lower')).toBe('strasse.ödön');
    expect(toDelimited('straße', '.', 'upper')).toBe('STRASSE');
    expect(toDelimited('ΟΔΟΣ', '.', 'lower')).toBe('οδος');
  });

  it('gives an empty string when there are no words', () => {
    expect(toDelimited('', '.', 'lower')).toBe('');
    expect(toDelimited('!!!', '.', 'lower')).toBe('');
  });
});

describe('toDelimitedLines', () => {
  it('converts every line on its own and keeps empty lines', () => {
    expect(toDelimitedLines('first name\n\nlastName', '.', 'lower')).toBe(
      'first.name\n\nlast.name',
    );
  });

  it('normalises CRLF line ends', () => {
    expect(toDelimitedLines('a b\r\nc d\r\n', '/', 'lower')).toBe('a/b\nc/d\n');
  });

  it(
    'takes time in proportion to very large input, including one long run of capitals',
    () => {
      const capitals = 'A'.repeat(1_000_000) + 'b';
      expect(toDelimited(capitals, '.', 'lower')).toBe(`${'a'.repeat(999_999)}.ab`);
      const lines = 'someVariableName with_words\n'.repeat(100_000);
      const out = toDelimitedLines(lines, '.', 'lower');
      expect(out.split('\n')[0]).toBe('some.variable.name.with.words');
      expect(out.split('\n')).toHaveLength(100_001);
      const capitalsGrowth = measureGrowth(
        (size) => 'A'.repeat(size) + 'b',
        (text) => toDelimited(text, '.', 'lower'),
        { start: 5_000, max: 500_000 },
      );
      expect(capitalsGrowth.ok, capitalsGrowth.detail).toBe(true);
      const linesGrowth = measureGrowth(
        (size) => 'someVariableName with_words\n'.repeat(size),
        (text) => toDelimitedLines(text, '.', 'lower'),
        { start: 50, max: 50_000 },
      );
      expect(linesGrowth.ok, linesGrowth.detail).toBe(true);
    },
    GROWTH_TIMEOUT,
  );
});
