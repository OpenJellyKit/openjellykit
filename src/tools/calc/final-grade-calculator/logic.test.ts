import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { calculate, courseGrade, requiredScore, roundUpTenth } from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = defaultValues(fields);

describe('requiredScore', () => {
  it('matches hand-worked answers', () => {
    // 90 = 88 × 0.75 + x × 0.25
    expect(requiredScore(88, 0.25, 90)).toBeCloseTo(96, 10);
    // 85 = 80 × 0.6 + x × 0.4
    expect(requiredScore(80, 0.4, 85)).toBeCloseTo(92.5, 10);
  });

  it('is the target itself when the final is the whole grade', () => {
    expect(requiredScore(50, 1, 73)).toBe(73);
  });

  it('round-trips with courseGrade', () => {
    for (const [current, weight, target] of [
      [72.5, 0.15, 80],
      [101, 0.3, 95],
      [0, 0.5, 50],
    ] as const) {
      expect(courseGrade(current, weight, requiredScore(current, weight, target))).toBeCloseTo(
        target,
        10,
      );
    }
  });
});

describe('roundUpTenth', () => {
  it('rounds up, ignoring float noise', () => {
    expect(roundUpTenth(82.30000000000001)).toBe(82.3);
    expect(roundUpTenth(82.31)).toBe(82.4);
    expect(roundUpTenth(100)).toBe(100);
    expect(roundUpTenth(100.01)).toBe(100.1);
  });
});

describe('calculate', () => {
  it('states the score needed and the range of outcomes', () => {
    const readout = calculate(base);
    expect(readout.summary).toEqual({
      tone: 'ok',
      text: 'You need at least 96.0% on the final to finish with 90%.',
    });
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '96.0%',
      '91%',
      '66%',
    ]);
  });

  it('lists the letter targets with a verdict for each', () => {
    const table = calculate(base).sections[1];
    expect(table?.kind === 'table' && table.rows).toEqual([
      ['A (90%)', '96.0%', 'Yes'],
      ['B (80%)', '56.0%', 'Yes'],
      ['C (70%)', '16.0%', 'Yes'],
      ['D (60%)', '0.0%', 'Already secured'],
    ]);
  });

  it('adds a target that is not a letter cut-off in its place', () => {
    const table = calculate({ ...base, target: 85 }).sections[1];
    expect(table?.kind === 'table' && table.rows[1]).toEqual(['85% (your target)', '76.0%', 'Yes']);
    const top = calculate({ ...base, target: 97.5 }).sections[1];
    expect(top?.kind === 'table' && top.rows[0]?.[0]).toBe('97.5% (your target)');
    const bottom = calculate({ ...base, target: 50 }).sections[1];
    expect(bottom?.kind === 'table' && bottom.rows[4]?.[0]).toBe('50% (your target)');
  });

  it('says when a target is out of reach or already secured', () => {
    expect(calculate({ ...base, current: 70, target: 90 }).summary).toEqual({
      tone: 'warn',
      text: 'Reaching 90% would take 150.0% on the final, more than full marks.',
    });
    expect(calculate({ ...base, current: 95, weight: 20, target: 70 }).summary?.text).toBe(
      'You finish with at least 70% even with 0 on the final.',
    );
  });

  it('refuses values it cannot use', () => {
    expect(() => calculate({ ...base, current: Number.NaN })).toThrow(
      'The current grade must be from 0 to 200%.',
    );
    expect(() => calculate({ ...base, weight: 0 })).toThrow(
      'The final’s weight must be more than 0% and at most 100%.',
    );
    expect(() => calculate({ ...base, weight: 120 })).toThrow('The final’s weight');
    expect(() => calculate({ ...base, target: -5 })).toThrow(
      'The grade you want must be from 0 to 200%.',
    );
  });
});
