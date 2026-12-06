import { describe, expect, it } from 'vitest';
import {
  analyseHeadline,
  inspect,
  isEmotionalWord,
  isPowerWord,
  MAX_HEADLINES,
  splitHeadlines,
  type PartKey,
} from './logic';
import { s } from './strings';

const partOf = (headline: string, key: PartKey, goal: 'search' | 'social' = 'search') =>
  analyseHeadline(headline, goal).parts.find((p) => p.key === key);

describe('word lists', () => {
  it('recognises listed words and their plurals, in any case', () => {
    expect(isPowerWord('Proven')).toBe(true);
    expect(isPowerWord('secrets')).toBe(true);
    expect(isPowerWord('step-by-step')).toBe(true);
    expect(isPowerWord('tomato')).toBe(false);
    expect(isEmotionalWord('SURPRISING')).toBe(true);
    expect(isEmotionalWord('dreams')).toBe(true);
    expect(isEmotionalWord('is')).toBe(false);
  });
});

describe('analyseHeadline', () => {
  it('has parts worth 100 points in all', () => {
    const analysis = analyseHeadline('Anything at all', 'search');
    expect(analysis.parts.reduce((sum, p) => sum + p.max, 0)).toBe(100);
  });

  it('counts words and characters as a reader does', () => {
    const a = analyseHeadline(
      '  How to Grow Tomatoes on a Balcony:   7 Mistakes to Avoid ',
      'search',
    );
    expect(a.headline).toBe('How to Grow Tomatoes on a Balcony: 7 Mistakes to Avoid');
    expect(a.words).toBe(11);
    expect(a.characters).toBe(54);
    expect(analyseHeadline('Café 🍰 déjà vu', 'search').characters).toBe(14);
  });

  it('scores length in words', () => {
    expect(partOf('one two three four five six', 'wordCount')?.got).toBe(20);
    expect(partOf('one two three four', 'wordCount')?.got).toBe(12);
    expect(partOf('one two', 'wordCount')?.got).toBe(4);
    expect(partOf(Array(14).fill('word').join(' '), 'wordCount')?.got).toBe(12);
    expect(partOf(Array(16).fill('word').join(' '), 'wordCount')?.got).toBe(4);
  });

  it('scores length in characters for search and for social feeds', () => {
    const fifty = 'abcdefghij '.repeat(5).trim(); // 54 characters
    expect(partOf(fifty, 'charCount')?.got).toBe(20);
    const eighty = 'abcdefghij '.repeat(8).trim(); // 87 characters
    expect(partOf(eighty, 'charCount', 'search')?.got).toBe(3);
    expect(partOf(eighty, 'charCount', 'social')?.got).toBe(20);
    expect(partOf('abcdefghij '.repeat(6).trim(), 'charCount', 'search')?.got).toBe(10);
    expect(partOf('short one', 'charCount')?.got).toBe(8);
  });

  it('finds power and emotional words, once each', () => {
    const a = analyseHeadline(
      'The Proven, Proven Secret to a Surprising Garden You Will Love',
      'search',
    );
    expect(a.parts.find((p) => p.key === 'powerWords')?.note).toBe(s.powerFound('proven, secret'));
    expect(a.parts.find((p) => p.key === 'emotionalWords')?.note).toBe(
      s.emotionalFound('surprising, love'),
    );
    expect(partOf('Tomato growing tips', 'powerWords')).toMatchObject({
      got: 0,
      note: s.powerNone,
    });
  });

  it('rewards numbers, how-to and questions, and addressing the reader', () => {
    expect(partOf('7 Ways to Water', 'form')?.got).toBe(6);
    expect(partOf('How to Water Plants', 'form')?.got).toBe(5);
    expect(partOf('Is Watering Daily Too Much?', 'form')?.got).toBe(5);
    expect(partOf('How Your 3 Plants Can Thrive', 'form')?.got).toBe(15);
    expect(partOf('Watering plants', 'form')).toMatchObject({ got: 0, note: s.formNone });
  });

  it('prefers short words', () => {
    expect(partOf('Get the best tips now', 'readability')?.got).toBe(15);
    expect(partOf('Organisational responsibilities internationally', 'readability')?.got).toBe(3);
  });

  it('marks down shouting and repeated exclamation marks', () => {
    const calm = analyseHeadline('Seven proven ways to grow tomatoes', 'search');
    const loud = analyseHeadline('SEVEN PROVEN WAYS TO GROW TOMATOES!!', 'search');
    expect(loud.warnings).toEqual([s.shouting, s.exclamations]);
    expect(loud.score).toBe(calm.score - 15);
  });

  it('ranks a specific headline above a vague one', () => {
    const strong = analyseHeadline(
      'How to Grow Tomatoes on a Balcony: 7 Mistakes to Avoid',
      'search',
    );
    const weak = analyseHeadline('Tomato growing tips', 'search');
    expect(strong.score).toBeGreaterThan(weak.score);
    expect(strong.score).toBeGreaterThanOrEqual(75);
    expect(weak.score).toBeLessThan(50);
  });

  it('refuses a line without words', () => {
    expect(() => analyseHeadline('!!! ---', 'search')).toThrow(s.noHeadline);
  });

  it('works for non-Latin headlines without breaking', () => {
    const a = analyseHeadline('東京で一番おいしいラーメン', 'social');
    expect(a.score).toBeGreaterThanOrEqual(0);
    expect(a.score).toBeLessThanOrEqual(100);
  });
});

describe('splitHeadlines and inspect', () => {
  it('splits lines and limits their number', () => {
    expect(splitHeadlines(' a \n\n b\r\nc ')).toEqual(['a', 'b', 'c']);
    const many = Array.from({ length: MAX_HEADLINES + 1 }, () => 'x').join('\n');
    expect(() => splitHeadlines(many)).toThrow(s.tooMany(MAX_HEADLINES));
  });

  it('gives a verdict and a breakdown for one headline', () => {
    const readout = inspect('Tomato growing tips', { goal: 'search' });
    const score = analyseHeadline('Tomato growing tips', 'search').score;
    expect(readout.summary).toEqual({ tone: 'warn', text: s.verdictWeak(score) });
    expect(readout.sections.map((section) => section.kind)).toEqual(['stats', 'rows', 'note']);
  });

  it('ranks several headlines, best first', () => {
    const readout = inspect(s.sample, { goal: 'search' });
    const table = readout.sections[0];
    expect(table?.kind).toBe('table');
    if (table?.kind !== 'table') return;
    const scores = table.rows.map((row) => Number(row[1]));
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
    expect(table.rows.at(-1)?.[0]).toBe('Tomato growing tips');
  });

  it('refuses empty input', () => {
    expect(() => inspect('  \n ', { goal: 'search' })).toThrow(s.noHeadline);
  });
});
