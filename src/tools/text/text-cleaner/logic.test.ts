import { describe, expect, it } from 'vitest';
import { fields, type Options } from './options';
import { cleanText, secureRandomInt, shuffle } from './logic';

const NONE: Options = {
  stripInvisible: false,
  trimLines: false,
  collapseSpaces: false,
  removeEmpty: false,
  dedupe: false,
  ignoreWhitespace: false,
  ignoreCase: false,
  order: 'keep',
};

const DEFAULTS = Object.fromEntries(
  Object.entries(fields).map(([name, f]) => [name, f.default]),
) as Options;

const run = (text: string, options: Partial<Options>) =>
  cleanText(text, { ...NONE, ...options }, undefined, 'en').output;

describe('defaults', () => {
  it('strips, trims, collapses and drops empty lines but keeps order and duplicates', () => {
    const result = cleanText('  b​  x \n\n\ta\n  b  x\n', DEFAULTS, undefined, 'en');
    expect(result.output).toBe('b x\na\nb x\n');
    expect(result).toMatchObject({
      linesIn: 4,
      linesOut: 3,
      emptyRemoved: 1,
      duplicatesRemoved: 0,
    });
  });

  it('gives nothing for empty or blank input', () => {
    expect(cleanText('', DEFAULTS).output).toBe('');
    const blank = cleanText(' \n\t\n', DEFAULTS);
    expect(blank.output).toBe('');
    expect(blank.linesOut).toBe(0);
  });
});

describe('each clean-up', () => {
  it('changes nothing with every option off', () => {
    const text = '  a \r\n\r\n b\t\tc\r\n';
    expect(run(text, {})).toBe(text);
  });

  it('trims spaces and tabs at both ends of every line', () => {
    expect(run('  a  \n\tb\t\n c d ', { trimLines: true })).toBe('a\nb\nc d');
    expect(run('　全角　', { trimLines: true })).toBe('全角');
  });

  it('collapses runs of spaces and tabs inside a line', () => {
    expect(run('a  b\t\tc \t d  e', { collapseSpaces: true })).toBe('a b c d e');
    expect(run('  lead', { collapseSpaces: true })).toBe(' lead');
  });

  it('removes empty and whitespace-only lines and counts them', () => {
    const result = cleanText('a\n\n \t\nb\n', { ...NONE, removeEmpty: true });
    expect(result.output).toBe('a\nb\n');
    expect(result.emptyRemoved).toBe(2);
  });

  it('removes non-printing characters but keeps tabs and emoji joiners', () => {
    const family = '👩‍👩‍👧';
    expect(run(`a\u0000b­c​d‮e﻿\t${family}`, { stripInvisible: true })).toBe(`abcde\t${family}`);
  });
});

describe('duplicates', () => {
  it('keeps the first occurrence and counts the rest', () => {
    const result = cleanText('b\na\nb\nc\na\nb', { ...NONE, dedupe: true });
    expect(result.output).toBe('b\na\nc');
    expect(result.duplicatesRemoved).toBe(3);
  });

  it('is case-sensitive unless told otherwise', () => {
    expect(run('Apple\napple\nAPPLE', { dedupe: true })).toBe('Apple\napple\nAPPLE');
    expect(run('Apple\napple\nAPPLE', { dedupe: true, ignoreCase: true })).toBe('Apple');
    expect(run('Straße\nSTRASSE', { dedupe: true, ignoreCase: true })).toBe('Straße');
  });

  it('can ignore spacing differences', () => {
    expect(run('a b\n a  b \na\tb', { dedupe: true })).toBe('a b\n a  b \na\tb');
    expect(run('a b\n a  b \na\tb', { dedupe: true, ignoreWhitespace: true })).toBe('a b');
  });

  it('treats composed and decomposed accents as the same line', () => {
    expect(run('café\ncafé', { dedupe: true })).toBe('café');
  });

  it('copes with lines named like object properties', () => {
    expect(run('__proto__\nconstructor\n__proto__', { dedupe: true })).toBe(
      '__proto__\nconstructor',
    );
  });
});

describe('order', () => {
  const list = 'item10\nItem2\nitem1\nbanana\nÄpfel';

  it('sorts A to Z and Z to A with the locale', () => {
    expect(run(list, { order: 'az' })).toBe('Äpfel\nbanana\nitem1\nitem10\nItem2');
    expect(run(list, { order: 'za' })).toBe('Item2\nitem10\nitem1\nbanana\nÄpfel');
  });

  it('sorts numbers in natural order', () => {
    expect(run(list, { order: 'natural' })).toBe('Äpfel\nbanana\nitem1\nItem2\nitem10');
    expect(run(list, { order: 'natural-desc' })).toBe('item10\nItem2\nitem1\nbanana\nÄpfel');
  });

  it('orders by case only when case is not ignored', () => {
    expect(run('B\nb\nA\na', { order: 'az' })).toBe('a\nA\nb\nB');
    expect(run('B\nb\nA\na', { order: 'az', ignoreCase: true })).toBe('A\na\nB\nb');
  });

  it('sorts by length, keeping ties in their original order', () => {
    expect(run('ccc\na\nbb\nd\n👋👋', { order: 'shortest' })).toBe('a\nd\nbb\n👋👋\nccc');
    expect(run('ccc\na\nbb\nd', { order: 'longest' })).toBe('ccc\nbb\na\nd');
  });

  it('reverses lines and keeps the final newline', () => {
    expect(run('1\n2\n3\n', { order: 'reverse' })).toBe('3\n2\n1\n');
    expect(run('1\r\n2', { order: 'reverse' })).toBe('2\r\n1');
  });

  it('shuffles with the supplied random source', () => {
    // With random always 0, Fisher-Yates moves the first item to the end, step by step.
    expect(cleanText('a\nb\nc\nd', { ...NONE, order: 'shuffle' }, () => 0).output).toBe(
      'b\nc\nd\na',
    );
    expect(cleanText('a\nb\nc\nd', { ...NONE, order: 'shuffle' }, (max) => max - 1).output).toBe(
      'a\nb\nc\nd',
    );
  });

  it('runs the steps before sorting', () => {
    expect(
      run(' b \n\na\n b', { trimLines: true, removeEmpty: true, dedupe: true, order: 'az' }),
    ).toBe('a\nb');
  });

  it('handles a large list quickly', () => {
    const lines = Array.from({ length: 100_000 }, (_, index) => `line ${(index * 7919) % 100_000}`);
    const started = performance.now();
    const result = cleanText(
      lines.join('\n'),
      { ...DEFAULTS, dedupe: true, order: 'natural' },
      undefined,
      'en',
    );
    expect(performance.now() - started).toBeLessThan(5000);
    expect(result.linesOut).toBe(100_000);
    expect(result.output.startsWith('line 0\nline 1\nline 2\n')).toBe(true);
  });
});

describe('shuffle', () => {
  it('is unbiased over every permutation of three items', () => {
    const counts = new Map<string, number>();
    for (let a = 0; a < 3; a += 1) {
      for (let b = 0; b < 2; b += 1) {
        const picks = [a, b];
        const order = shuffle(['x', 'y', 'z'], () => picks.shift() ?? 0).join('');
        counts.set(order, (counts.get(order) ?? 0) + 1);
      }
    }
    expect(counts.size).toBe(6);
  });

  it('draws in range from the secure source', () => {
    for (let index = 0; index < 200; index += 1) {
      const value = secureRandomInt(7);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(7);
    }
    expect(secureRandomInt(1)).toBe(0);
  });
});

describe('review probes', () => {
  it('keeps emoji joiner sequences while stripping zero-width spaces and soft hyphens', () => {
    const family = '👨‍👩‍👧';
    expect(cleanText(`${family}​ x­`, { ...NONE, stripInvisible: true }).output).toBe(
      `${family} x`,
    );
  });
  it('sorts naturally with case ignored, and in reverse', () => {
    expect(
      cleanText(
        'file10\nfile2\nFile1',
        { ...NONE, order: 'natural', ignoreCase: true },
        undefined,
        'en',
      ).output,
    ).toBe('File1\nfile2\nfile10');
    expect(cleanText('b\na\nc', { ...NONE, order: 'za' }, undefined, 'en').output).toBe('c\nb\na');
  });
  it('sorts by length in code points', () => {
    expect(cleanText('😀😀😀\nab\nabcd', { ...NONE, order: 'shortest' }).output).toBe(
      'ab\n😀😀😀\nabcd',
    );
  });
  it('dedupes with full case folding and NFC', () => {
    const result = cleanText('Straße\nSTRASSE\né\né', {
      ...NONE,
      dedupe: true,
      ignoreCase: true,
    });
    expect(result).toMatchObject({ output: 'Straße\né', duplicatesRemoved: 2 });
  });
  it('handles a large list', () => {
    const big = Array.from({ length: 300_000 }, (_, i) => `  line ${i % 1000}  `).join('\n');
    const result = cleanText(big, { ...NONE, trimLines: true, dedupe: true, order: 'natural' });
    expect(result.linesOut).toBe(1000);
  });
});
