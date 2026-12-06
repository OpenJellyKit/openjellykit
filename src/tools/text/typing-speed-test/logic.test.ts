import { describe, expect, it } from 'vitest';
import {
  buildText,
  clampTyped,
  keysTyped,
  passages,
  plainKeys,
  practiceText,
  resultReadout,
  score,
  segmentsOf,
  wordsFor,
} from './logic';
import { s } from './strings';

describe('score', () => {
  it('gives 60 words per minute for 300 correct characters in a minute', () => {
    const target = 'a'.repeat(300);
    const result = score({ target, typed: target, elapsedMs: 60_000, keys: 300, mistakes: 0 });
    expect(result.netWpm).toBe(60);
    expect(result.grossWpm).toBe(60);
    expect(result.accuracy).toBe(100);
    expect(result.seconds).toBe(60);
  });

  it('counts only matching characters in the headline speed', () => {
    // 11 typed in 6 seconds, 2 wrong: raw 11/5/0.1 = 22, net 9/5/0.1 = 18.
    const result = score({
      target: 'hello world',
      typed: 'hellp worlx',
      elapsedMs: 6000,
      keys: 12,
      mistakes: 3,
    });
    expect(result.correct).toBe(9);
    expect(result.wrong).toBe(2);
    expect(result.grossWpm).toBeCloseTo(22, 10);
    expect(result.netWpm).toBeCloseTo(18, 10);
    expect(result.accuracy).toBeCloseTo(75, 10);
  });

  it('counts emoji and accented letters as one character each', () => {
    const result = score({
      target: 'café 🌿 ok',
      typed: 'café 🌿 ok',
      elapsedMs: 12_000,
      keys: 9,
      mistakes: 0,
    });
    expect(result.correct).toBe(9);
    expect(result.netWpm).toBeCloseTo(9, 10);
  });

  it('reports no speed and no accuracy before any key or any time', () => {
    const result = score({ target: 'abc', typed: '', elapsedMs: 0, keys: 0, mistakes: 0 });
    expect(result).toMatchObject({ netWpm: 0, grossWpm: 0, accuracy: null, correct: 0 });
    expect(score({ target: 'a', typed: 'a', elapsedMs: -5, keys: 1, mistakes: 0 }).netWpm).toBe(0);
  });

  it('never reports more mistakes than keys', () => {
    expect(
      score({ target: 'ab', typed: 'xy', elapsedMs: 1000, keys: 2, mistakes: 9 }).accuracy,
    ).toBe(0);
  });
});

describe('keysTyped', () => {
  it('counts appended keys and the ones that do not match', () => {
    expect(keysTyped('', 'h', 'hello')).toEqual({ keys: 1, mistakes: 0 });
    expect(keysTyped('h', 'hx', 'hello')).toEqual({ keys: 1, mistakes: 1 });
  });

  it('counts nothing for a deletion, and a correction as a new key', () => {
    expect(keysTyped('hx', 'h', 'hello')).toEqual({ keys: 0, mistakes: 0 });
    expect(keysTyped('h', 'he', 'hello')).toEqual({ keys: 1, mistakes: 0 });
  });

  it('counts keys typed after an edit in the middle, beyond the target too', () => {
    expect(keysTyped('helxo', 'help', 'hello')).toEqual({ keys: 1, mistakes: 1 });
    expect(keysTyped('hello', 'hello!', 'hello')).toEqual({ keys: 1, mistakes: 1 });
  });

  it('treats an astral character as one key', () => {
    expect(keysTyped('', '🌿', '🌿x')).toEqual({ keys: 1, mistakes: 0 });
  });
});

describe('segmentsOf', () => {
  it('groups runs and marks the next character', () => {
    expect(segmentsOf('hello', 'hxl')).toEqual([
      { text: 'h', state: 'correct', current: false },
      { text: 'e', state: 'wrong', current: false },
      { text: 'l', state: 'correct', current: false },
      { text: 'l', state: 'pending', current: true },
      { text: 'o', state: 'pending', current: false },
    ]);
  });

  it('handles empty, finished and Unicode texts', () => {
    expect(segmentsOf('', '')).toEqual([]);
    expect(segmentsOf('ab', 'ab')).toEqual([{ text: 'ab', state: 'correct', current: false }]);
    expect(segmentsOf('é🌿', '')).toEqual([
      { text: 'é', state: 'pending', current: true },
      { text: '🌿', state: 'pending', current: false },
    ]);
  });

  it('stays quick on a long text', () => {
    const target = 'x'.repeat(20_000);
    const start = performance.now();
    expect(segmentsOf(target, 'x'.repeat(10_000))).toHaveLength(3);
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe('text helpers', () => {
  it('turns typographic punctuation into plain keys', () => {
    expect(plainKeys('It’s “fine” – really… ok')).toBe('It\'s "fine" - really... ok');
  });

  it('flattens practice text to one line', () => {
    expect(practiceText('  One\n\ntwo\tthree  ')).toBe('One two three');
    expect(practiceText('   ')).toBe('');
  });

  it('cuts typed text to the target length and normalises it', () => {
    expect(clampTyped('abcdef', 'abc')).toBe('abc');
    expect(clampTyped('it’s', "it's ok")).toBe("it's");
    expect(clampTyped('🌿🌿🌿', '🌿🌿')).toBe('🌿🌿');
  });

  it('joins passages from a start until there are enough words', () => {
    const list = ['one two', 'three four', 'five six'];
    expect(buildText(list, 1, 3)).toBe('three four five six');
    expect(buildText(list, 2, 1)).toBe('five six');
    expect(buildText(list, -1, 100)).toBe('five six one two three four');
    expect(buildText([], 0, 10)).toBe('');
  });

  it('has enough built-in text for the longest test at 200 words per minute', () => {
    const text = buildText(passages(), 0, wordsFor(120));
    expect(text.split(' ').length).toBeGreaterThanOrEqual(400);
    for (const passage of passages()) expect(passage).toMatch(/^[\x20-\x7e]+$/);
  });
});

describe('resultReadout', () => {
  const run = score({
    target: 'a'.repeat(250),
    typed: 'a'.repeat(250),
    elapsedMs: 60_000,
    keys: 260,
    mistakes: 13,
  });

  it('summarises the run and lists earlier ones with a note that nothing is kept', () => {
    const readout = resultReadout(run, [run, run]);
    expect(readout.summary?.text).toBe(s.summary(50, '95.0%'));
    const [stats, table, note] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats[0]?.value).toBe('50');
    expect(table?.kind === 'table' && table.rows).toEqual([
      ['1', '50', '95.0%', '60.0 s'],
      ['2', '50', '95.0%', '60.0 s'],
    ]);
    expect(note).toEqual({ kind: 'note', tone: 'info', text: s.historyNote });
  });

  it('says when no key was pressed', () => {
    const idle = score({ target: 'a', typed: '', elapsedMs: 15_000, keys: 0, mistakes: 0 });
    const readout = resultReadout(idle, []);
    expect(readout.summary).toEqual({ tone: 'info', text: s.summaryNoKeys });
    expect(readout.sections).toHaveLength(1);
  });
});
