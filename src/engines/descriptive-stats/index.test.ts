import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  formatStat,
  mean,
  modes,
  parseNumbers,
  percentileRank,
  quantile,
  sortNumbers,
  spread,
  sum,
  summarize,
} from './index';

const classic = [2, 4, 4, 4, 5, 5, 7, 9];

describe('parseNumbers', () => {
  it('reads numbers separated by spaces, commas, semicolons and lines', () => {
    expect(parseNumbers('1, 2;3\n4\t5  -6 +7 .5 1e3 2.')).toEqual([
      1, 2, 3, 4, 5, -6, 7, 0.5, 1000, 2,
    ]);
  });

  it('reads a Unicode minus sign', () => {
    expect(parseNumbers('−3.5')).toEqual([-3.5]);
  });

  it('returns nothing for empty or blank text', () => {
    expect(parseNumbers('')).toEqual([]);
    expect(parseNumbers(' \n , ')).toEqual([]);
  });

  it('names the first token that is not a number', () => {
    try {
      parseNumbers('1 2 x3 4');
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ToolError);
      expect((error as ToolError).message).toBe('“x3” (value 3) is not a number.');
    }
    expect(() => parseNumbers('1 😀')).toThrow('“😀” (value 2) is not a number.');
    expect(() => parseNumbers('1e400')).toThrow('“1e400” is too large to work with.');
  });

  it('refuses more values than the limit', () => {
    expect(() => parseNumbers('1 2 3', 2)).toThrow('This takes up to 2 values at a time.');
  });
});

describe('sum and mean', () => {
  it('compensates for rounding', () => {
    expect(sum([1e16, 1, -1e16])).toBe(1);
    expect(sum([0.1, 0.2, 0.3])).toBe(0.6);
    expect(mean([])).toBeNaN();
  });
});

describe('spread', () => {
  it('matches the textbook example (population SD 2)', () => {
    const result = spread(classic);
    expect(result.populationVariance).toBe(4);
    expect(result.populationSd).toBe(2);
    expect(result.sampleVariance).toBeCloseTo(32 / 7, 14);
    expect(result.sumOfSquares).toBe(32);
  });

  it('survives a large offset', () => {
    const shifted = classic.map((value) => value + 1e9);
    expect(spread(shifted).populationSd).toBeCloseTo(2, 9);
  });

  it('has no sample variance for one value and nothing for none', () => {
    expect(spread([5]).populationVariance).toBe(0);
    expect(spread([5]).sampleVariance).toBeNaN();
    expect(spread([]).populationSd).toBeNaN();
  });
});

describe('quantile', () => {
  const ranks = [15, 20, 35, 40, 50];

  it('matches Excel PERCENTILE.INC and QUARTILE.INC', () => {
    expect(quantile(ranks, 40)).toBe(29);
    expect(quantile(classic, 25)).toBe(4);
    expect(quantile(classic, 75)).toBe(5.5);
    expect(quantile(ranks, 0)).toBe(15);
    expect(quantile(ranks, 100)).toBe(50);
  });

  it('matches Excel PERCENTILE.EXC, with no value near the ends', () => {
    expect(quantile(classic, 25, 'exclusive')).toBe(4);
    expect(quantile(classic, 75, 'exclusive')).toBe(6.5);
    expect(quantile(ranks, 10, 'exclusive')).toBeNull();
    expect(quantile(ranks, 100 / 6, 'exclusive')).toBeCloseTo(15, 12);
  });

  it('matches the nearest-rank method', () => {
    expect([5, 30, 40, 50, 100].map((p) => quantile(ranks, p, 'nearest'))).toEqual([
      15, 20, 20, 35, 50,
    ]);
    expect(quantile(ranks, 0, 'nearest')).toBe(15);
  });

  it('is not thrown off by float noise in the rank', () => {
    const hundred = Array.from({ length: 101 }, (_, i) => i);
    expect(quantile(hundred, 7)).toBe(7);
    expect(quantile(hundred.slice(1), 7, 'nearest')).toBe(7);
  });

  it('refuses a percentile outside 0 to 100 and has nothing for an empty list', () => {
    expect(() => quantile(ranks, 101)).toThrow('The percentile must be between 0 and 100.');
    expect(() => quantile(ranks, Number.NaN)).toThrow(ToolError);
    expect(quantile([], 50)).toBeNull();
  });
});

describe('modes', () => {
  it('finds one mode, several, or none', () => {
    expect(modes(classic)).toEqual({ values: [4], count: 3 });
    expect(modes([1, 1, 2, 2, 3])).toEqual({ values: [1, 2], count: 2 });
    expect(modes([1, 2, 3])).toEqual({ values: [], count: 1 });
    expect(modes([])).toEqual({ values: [], count: 1 });
  });
});

describe('summarize', () => {
  it('describes the classic data set', () => {
    const result = summarize(classic);
    expect(result).toMatchObject({
      count: 8,
      sum: 40,
      mean: 5,
      median: 4.5,
      min: 2,
      max: 9,
      range: 7,
      q1: 4,
      q3: 5.5,
      iqr: 1.5,
      lowerFence: 1.75,
      upperFence: 7.75,
      outliers: [9],
    });
  });

  it('handles one value and negative values', () => {
    expect(summarize([-3])).toMatchObject({ mean: -3, median: -3, range: 0, outliers: [] });
  });

  it('sorts numerically, with -0 as 0', () => {
    expect(sortNumbers([10, -0, 9, -1])).toEqual([-1, 0, 9, 10]);
    expect(Object.is(sortNumbers([-0])[0], 0)).toBe(true);
  });

  it('copes with the maximum number of values', () => {
    const values = Array.from({ length: 100_000 }, (_, i) => i % 1000);
    const result = summarize(values);
    expect(result.mean).toBeCloseTo(499.5, 9);
    expect(result.median).toBe(499.5);
  });
});

describe('percentileRank', () => {
  it('counts below, ties and above', () => {
    expect(percentileRank(classic, 5)).toEqual({
      below: 4,
      equal: 2,
      above: 2,
      percentBelow: 50,
      percentAtOrBelow: 75,
      rank: 62.5,
    });
    expect(percentileRank(classic, 100).percentBelow).toBe(100);
    expect(percentileRank([], 1).rank).toBeNaN();
  });
});

describe('formatStat', () => {
  it('hides float noise and groups thousands', () => {
    expect(formatStat(0.1 + 0.2)).toBe('0.3');
    expect(formatStat(1234567.5)).toBe('1,234,567.5');
    expect(formatStat(-0)).toBe('0');
    expect(formatStat(2 / 3)).toBe('0.6666666667');
  });

  it('uses scientific notation at the extremes and a dash for nothing', () => {
    expect(formatStat(1.5e20)).toBe('1.5e+20');
    expect(formatStat(2.5e-9)).toBe('2.5e-9');
    expect(formatStat(Number.NaN)).toBe('–');
  });
});
