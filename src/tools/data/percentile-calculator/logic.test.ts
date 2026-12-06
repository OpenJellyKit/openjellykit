import { describe, expect, it } from 'vitest';
import { percentileCalculation, type PercentileInputs } from './logic';

const base: PercentileInputs = {
  data: '15, 20, 35, 40, 50',
  mode: 'percentile',
  percent: 40,
  method: 'inclusive',
  value: 35,
};

const run = (inputs: Partial<PercentileInputs> = {}) =>
  percentileCalculation({ ...base, ...inputs });

describe('percentileCalculation', () => {
  it('finds a percentile by each method (known answers)', () => {
    const readout = run();
    expect(readout.summary).toEqual({ tone: 'ok', text: 'The 40th percentile is 29.' });
    const methods = readout.sections[1];
    expect(methods?.kind === 'rows' && methods.rows.map((row) => row.value)).toEqual([
      '29',
      '26',
      '20',
    ]);
  });

  it('uses English ordinals', () => {
    expect(run({ percent: 1 }).summary?.text).toBe('The 1st percentile is 15.2.');
    expect(run({ percent: 22 }).summary?.text).toMatch(/^The 22nd percentile/);
    expect(run({ percent: 13 }).summary?.text).toMatch(/^The 13th percentile/);
    expect(run({ percent: 12.5 }).summary?.text).toMatch(/^The 12.5th percentile/);
  });

  it('says when the exclusive method has no value', () => {
    const readout = run({ percent: 10, method: 'exclusive' });
    expect(readout.summary).toEqual({
      tone: 'warn',
      text: 'The exclusive method has no 10th percentile for this many values.',
    });
    const headline = readout.sections[0];
    expect(headline?.kind === 'stats' && headline.stats[0]?.value).toBe('–');
  });

  it('shows quartiles for the chosen method', () => {
    const quartiles = run({ data: '2 4 4 4 5 5 7 9', method: 'exclusive' }).sections[2];
    expect(quartiles?.kind === 'rows' && quartiles.rows.map((row) => row.value)).toEqual([
      '4',
      '4.5',
      '6.5',
      '2.5',
    ]);
  });

  it('gives the percentile rank of a value, counting ties as half', () => {
    const readout = run({ mode: 'rank', data: '2 4 4 4 5 5 7 9', value: 5 });
    expect(readout.summary?.text).toBe('5 has a percentile rank of 62.5%.');
    const counts = readout.sections[1];
    expect(counts?.kind === 'rows' && counts.rows.map((row) => row.value)).toEqual([
      '4',
      '2',
      '2',
      '8',
    ]);
  });

  it('ranks values outside the data at 0% and 100%', () => {
    expect(run({ mode: 'rank', value: -1 }).summary?.text).toBe('-1 has a percentile rank of 0%.');
    expect(run({ mode: 'rank', value: 99 }).summary?.text).toBe(
      '99 has a percentile rank of 100%.',
    );
  });

  it('asks for numbers, and names a bad one', () => {
    expect(run({ data: '' }).summary?.tone).toBe('info');
    expect(() => run({ data: '1 2 3%' })).toThrow('“3%” (value 3) is not a number.');
  });

  it('handles a single value and a large data set', () => {
    expect(run({ data: '7', percent: 90 }).summary?.text).toBe('The 90th percentile is 7.');
    const data = Array.from({ length: 100_001 }, (_, i) => String(100_000 - i)).join('\n');
    expect(() => run({ data })).toThrow('This takes up to 100,000 values at a time.');
    const fine = Array.from({ length: 100_000 }, (_, i) => String(i + 1)).join('\n');
    expect(run({ data: fine, percent: 50, method: 'nearest' }).summary?.text).toBe(
      'The 50th percentile is 50,000.',
    );
  });
});
