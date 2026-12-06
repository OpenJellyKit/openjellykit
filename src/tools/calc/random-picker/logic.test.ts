import { describe, expect, it } from 'vitest';
import type { RandomBelow } from '@/engines/random-draw';
import { ToolError } from '@/lib/errors';
import { describePick, parseEntries, pickEntries, runPicker, type PickOptions } from './logic';
import { s } from './strings';

const base: PickOptions = {
  entries: 'Alex\nPriya\nSam\nJordan',
  splitOn: 'lines',
  mode: 'pick',
  count: 1,
  merge: false,
  numbered: false,
};

const zero: RandomBelow = () => 0;
const top: RandomBelow = (n) => n - 1;

describe('parseEntries', () => {
  it('trims, drops blanks and accepts any line ending', () => {
    expect(parseEntries('  a \r\n\r\nb\rc\n\n  \n', 'lines', false)).toEqual(['a', 'b', 'c']);
  });

  it('splits on commas and still respects new lines', () => {
    expect(parseEntries('red, green,,blue\nyellow', 'commas', false)).toEqual([
      'red',
      'green',
      'blue',
      'yellow',
    ]);
    expect(parseEntries('Smith, Jane\nDoe, John', 'lines', false)).toEqual([
      'Smith, Jane',
      'Doe, John',
    ]);
  });

  it('keeps duplicates unless asked to merge them, across case and Unicode forms', () => {
    const text = 'Tomás\nTOMÁS\nTomás\n😀\n😀\n中文';
    expect(parseEntries(text, 'lines', false)).toHaveLength(6);
    expect(parseEntries(text, 'lines', true)).toEqual(['Tomás', '😀', '中文']);
  });

  it('refuses an empty or oversized list', () => {
    for (const text of ['', '   \n \n', ',,,']) {
      expect(() => parseEntries(text, 'commas', false)).toThrow(ToolError);
      expect(() => parseEntries(text, 'commas', false)).toThrow(s.noEntries);
    }
    const huge = Array.from({ length: 10_001 }, (_, i) => `entry ${i}`).join('\n');
    expect(() => parseEntries(huge, 'lines', false)).toThrow(s.tooMany('10,000'));
    expect(parseEntries(huge.split('\n').slice(0, 10_000).join('\n'), 'lines', false)).toHaveLength(
      10_000,
    );
  });
});

describe('pickEntries', () => {
  it('picks the first and last entries for a known source', () => {
    expect(pickEntries(base, zero)).toEqual(['Alex']);
    expect(pickEntries(base, top)).toEqual(['Jordan']);
  });

  it('never picks the same entry twice', () => {
    const winners = pickEntries({ ...base, count: 4 });
    expect([...winners].sort()).toEqual(['Alex', 'Jordan', 'Priya', 'Sam']);
  });

  it('gives a duplicated entry twice the chance unless merged', () => {
    const options = { ...base, entries: 'A\nA\nB' };
    let a = 0;
    for (let i = 0; i < 6000; i++) if (pickEntries(options)[0] === 'A') a++;
    expect(Math.abs(a - 4000)).toBeLessThan(250);
    let merged = 0;
    for (let i = 0; i < 6000; i++)
      if (pickEntries({ ...options, merge: true })[0] === 'A') merged++;
    expect(Math.abs(merged - 3000)).toBeLessThan(250);
  });

  it('shuffles every entry exactly once', () => {
    const order = pickEntries({ ...base, mode: 'shuffle', count: 99 });
    expect([...order].sort()).toEqual(['Alex', 'Jordan', 'Priya', 'Sam']);
    expect(pickEntries({ ...base, mode: 'shuffle' }, top)).toEqual([
      'Jordan',
      'Alex',
      'Priya',
      'Sam',
    ]);
  });

  it('refuses impossible counts', () => {
    expect(() => pickEntries({ ...base, count: 5 })).toThrow(s.notEnough('5', '4'));
    expect(() => pickEntries({ ...base, count: 0 })).toThrow(s.badCount);
    expect(() => pickEntries({ ...base, count: 1.5 })).toThrow(s.badCount);
    expect(() => pickEntries({ ...base, count: Number.NaN })).toThrow(s.badCount);
  });
});

describe('runPicker', () => {
  it('numbers the results when asked', () => {
    expect(runPicker({ ...base, count: 2 }, zero)).toBe('Alex\nPriya');
    expect(runPicker({ ...base, count: 2, numbered: true }, zero)).toBe('1. Alex\n2. Priya');
  });

  it('describes the draw, or nothing while invalid', () => {
    expect(describePick({ ...base, count: 2 })).toBe(s.pickedSummary('2', '4'));
    expect(describePick({ ...base, mode: 'shuffle' })).toBe(s.shuffledSummary('4'));
    expect(describePick({ ...base, entries: '' })).toBeNull();
  });
});
