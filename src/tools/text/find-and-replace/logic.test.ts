import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { compileFind, expandReplacement, findAndReplace, MAX_OUTPUT_LENGTH } from './logic';
import type { Options } from './options';
import { s } from './strings';

const PLAIN: Options = { find: '', replace: '', regex: false, matchCase: false, wholeWord: false };
const run = (text: string, options: Partial<Options>) =>
  findAndReplace(text, { ...PLAIN, ...options });

describe('plain search', () => {
  it('replaces every occurrence, ignoring case by default, and counts them', () => {
    expect(run('Cat cat CAT', { find: 'cat', replace: 'dog' })).toEqual({
      output: 'dog dog dog',
      count: 3,
    });
  });

  it('matches case when asked', () => {
    expect(run('Cat cat CAT', { find: 'cat', replace: 'dog', matchCase: true })).toEqual({
      output: 'Cat dog CAT',
      count: 1,
    });
  });

  it('treats regex characters and $ patterns literally', () => {
    expect(run('a.b a+b (x) $1', { find: '.', replace: '$&' }).output).toBe('a$&b a+b (x) $1');
    expect(run('1+1=2 (x)', { find: '(x)', replace: '[$1]' }).output).toBe('1+1=2 [$1]');
    expect(run('path/to\\file', { find: '\\', replace: '/' }).output).toBe('path/to/file');
  });

  it('finds whole words only, with Unicode letters as word characters', () => {
    expect(run('cat concat cats cat.', { find: 'cat', replace: 'X', wholeWord: true })).toEqual({
      output: 'X concat cats X.',
      count: 2,
    });
    expect(run('été étés été', { find: 'été', replace: 'X', wholeWord: true }).output).toBe(
      'X étés X',
    );
    expect(
      run('Acme Ltd. and CoLtd.', { find: 'Ltd.', replace: 'Limited', wholeWord: true }).output,
    ).toBe('Acme Limited and CoLtd.');
  });

  it('deletes matches with an empty replacement', () => {
    expect(run('a-b-c', { find: '-' })).toEqual({ output: 'abc', count: 2 });
  });

  it('does nothing when there is nothing to find', () => {
    expect(run('abc', {})).toEqual({ output: 'abc', count: 0 });
    expect(run('', { find: 'x' })).toEqual({ output: '', count: 0 });
    expect(run('abc', { find: 'z', replace: 'y' })).toEqual({ output: 'abc', count: 0 });
  });

  it('handles emoji and astral characters', () => {
    expect(run('I 👍 it 👍', { find: '👍', replace: '❤️' }).output).toBe('I ❤️ it ❤️');
  });

  it('copes with many matches in a large text', () => {
    const text = 'abc '.repeat(500_000);
    expect(run(text, { find: 'b', replace: 'BB' }).count).toBe(500_000);
  });
});

describe('regular expressions', () => {
  it('supports numbered and named groups in the replacement', () => {
    expect(
      run('2026-04-15', { regex: true, find: '(\\d{4})-(\\d{2})-(\\d{2})', replace: '$3/$2/$1' })
        .output,
    ).toBe('15/04/2026');
    expect(
      run('Ana Silva', {
        regex: true,
        find: '(?<first>\\w+) (?<last>\\w+)',
        replace: '$<last>, $<first>',
      }).output,
    ).toBe('Silva, Ana');
  });

  it('matches ^ and $ at each line', () => {
    expect(run('a\nb\nc', { regex: true, find: '^', replace: '> ' }).output).toBe('> a\n> b\n> c');
  });

  it('agrees with String.prototype.replace on every $ pattern', () => {
    const subject = 'xx ab12 yy';
    const pattern = /(a)(b)(1)?(?<n>2)/u;
    for (const template of [
      '$$',
      '$&',
      '$`',
      "$'",
      '$1$2',
      '$01',
      '$10',
      '$4',
      '$9',
      '$<n>',
      '$<zz>',
      '$<n',
      '$',
      'a$b',
    ]) {
      const expected = subject.replace(pattern, template);
      const match = pattern.exec(subject);
      if (!match) throw new Error('no match');
      const got =
        subject.slice(0, match.index) +
        expandReplacement(template, match[0], match.slice(1), match.index, subject, match.groups) +
        subject.slice(match.index + match[0].length);
      expect(got, template).toBe(expected);
    }
  });

  it('leaves $<name> alone when the pattern has no named groups', () => {
    expect(run('ab', { regex: true, find: '(a)', replace: '$<x>' }).output).toBe('$<x>b');
  });

  it('reports an invalid pattern with the reason', () => {
    try {
      compileFind({ ...PLAIN, regex: true, find: '(unclosed' });
      throw new Error('expected a ToolError');
    } catch (error) {
      expect(error).toBeInstanceOf(ToolError);
      expect((error as ToolError).message).toBe(s.invalidPattern);
      expect((error as ToolError).detail).toBeTruthy();
    }
  });

  it('handles zero-width matches without looping', () => {
    expect(run('abc', { regex: true, find: '', replace: '-' })).toEqual({
      output: 'abc',
      count: 0,
    });
    expect(run('abc', { regex: true, find: '(?:)', replace: '-' })).toEqual({
      output: '-a-b-c-',
      count: 4,
    });
  });

  it('refuses a result that would be enormous', () => {
    const text = 'a'.repeat(100_000);
    const replace = 'b'.repeat(1000);
    expect(() => run(text, { find: 'a', replace })).toThrow(new ToolError(s.tooLong));
    expect(MAX_OUTPUT_LENGTH).toBeGreaterThan(text.length);
  });
});

describe('review probes', () => {
  it('matches the native replace for templates', () => {
    for (const t of ['$1$2', '$10', '$01', '$0', '$$', '$', "$&-$`-$'", '$<x>', '$3']) {
      expect(run('xaby', { find: '(a)(b)?', replace: t, regex: true }).output).toBe(
        'xaby'.replace(/(a)(b)?/gu, t),
      );
    }
  });
  it('replaces named groups', () => {
    expect(
      run('2026-03', { find: '(?<y>\\d{4})-(?<m>\\d\\d)', replace: '$<m>/$<y>', regex: true })
        .output,
    ).toBe('03/2026');
  });
  it('keeps plain replacement text literal', () => {
    expect(run('cat', { find: 'cat', replace: '$&$1' }).output).toBe('$&$1');
  });
  it('treats regex characters literally in plain mode', () => {
    expect(run('a.b a+b (c) [d] /e/', { find: '.', replace: '!' }).output).toBe(
      'a!b a+b (c) [d] /e/',
    );
    expect(run('a/b-c', { find: '/', replace: '|' }).output).toBe('a|b-c');
    expect(run('a-b', { find: '-', replace: '+' }).output).toBe('a+b');
  });
  it('whole word respects Unicode letters and emoji', () => {
    expect(run('café cafés café', { find: 'café', replace: 'X', wholeWord: true })).toEqual({
      output: 'X cafés X',
      count: 2,
    });
    expect(run('😀a 😀', { find: '😀', replace: 'x', wholeWord: true }).output).toBe('xa x');
  });
  it('counts empty regex matches', () => {
    expect(run('ab\ncd', { find: '^', replace: '> ', regex: true })).toEqual({
      output: '> ab\n> cd',
      count: 2,
    });
  });
  it('handles large input', () => {
    const big = 'foo bar '.repeat(200_000);
    expect(run(big, { find: 'bar', replace: 'baz' }).count).toBe(200_000);
  });
});
