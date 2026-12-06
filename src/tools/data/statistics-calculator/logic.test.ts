import { describe, expect, it } from 'vitest';
import type { ReadoutRow, ReadoutSection } from '@/lib/readout';
import { statisticsReadout, type StatisticsInputs } from './logic';

const base: StatisticsInputs = { data: '2 4 4 4 5 5 7 9', method: 'inclusive' };

const run = (inputs: Partial<StatisticsInputs> = {}) => statisticsReadout({ ...base, ...inputs });

function rows(sections: ReadoutSection[]): Record<string, string> {
  const found: Record<string, string> = {};
  for (const section of sections) {
    if (section.kind === 'rows') {
      section.rows.forEach((row: ReadoutRow) => {
        found[`${section.title} / ${row.label}`] = row.value;
      });
    }
  }
  return found;
}

describe('statisticsReadout', () => {
  it('describes the textbook data set (known answers)', () => {
    const readout = run();
    expect(readout.summary).toEqual({ tone: 'ok', text: '8 values: mean 5, median 4.5.' });
    const headline = readout.sections[0];
    expect(headline?.kind === 'stats' && headline.stats.map((stat) => stat.value)).toEqual([
      '5',
      '4.5',
      '4',
      '2.1380899353',
      '7',
    ]);
    const table = rows(readout.sections);
    expect(table['Centre and size / Sum']).toBe('40');
    expect(table['Spread / Standard deviation (population, n)']).toBe('2');
    expect(table['Spread / Variance (sample, n − 1)']).toBe('4.5714285714');
    expect(table['Quartiles and outliers / First quartile (Q1)']).toBe('4');
    expect(table['Quartiles and outliers / Third quartile (Q3)']).toBe('5.5');
    expect(table['Quartiles and outliers / Outliers']).toBe('9');
  });

  it('uses the chosen quartile method', () => {
    const table = rows(run({ method: 'exclusive' }).sections);
    expect(table['Quartiles and outliers / Third quartile (Q3)']).toBe('6.5');
    expect(table['Quartiles and outliers / Outliers']).toBe('None');
    const nearest = rows(run({ method: 'nearest' }).sections);
    expect(nearest['Quartiles and outliers / Third quartile (Q3)']).toBe('5');
  });

  it('asks for numbers when there are none', () => {
    expect(run({ data: ' \n ' })).toEqual({
      summary: { tone: 'info', text: 'Enter at least one number to see its statistics.' },
      sections: [],
    });
  });

  it('copes with one value', () => {
    const readout = run({ data: '-7.5' });
    const headline = readout.sections[0];
    expect(headline?.kind === 'stats' && headline.stats[3]).toEqual({
      label: 'Standard deviation',
      value: '–',
      hint: 'Needs at least two values.',
    });
    expect(headline?.kind === 'stats' && headline.stats[2]?.value).toBe('None');
  });

  it('says why exclusive quartiles are missing for tiny data sets', () => {
    const readout = run({ data: '1 2', method: 'exclusive' });
    expect(readout.sections.at(-1)).toMatchObject({ kind: 'note', tone: 'info' });
  });

  it('lists several modes', () => {
    const headline = run({ data: '1 1 2 2 3' }).sections[0];
    expect(headline?.kind === 'stats' && headline.stats[2]).toEqual({
      label: 'Mode',
      value: '1, 2',
      hint: 'Occurs 2 times',
    });
  });

  it('shows the first twenty outliers and counts the rest', () => {
    const data = [
      ...Array.from({ length: 100 }, () => '10'),
      ...Array.from({ length: 25 }, (_, i) => String(1000 + i)),
    ].join(' ');
    const table = rows(run({ data }).sections);
    expect(table['Quartiles and outliers / Outliers']).toMatch(/^1,000, 1,001, .* and 5 more$/);
  });

  it('reports a value that is not a number', () => {
    expect(() => run({ data: '1, 2, three' })).toThrow('“three” (value 3) is not a number.');
  });

  it('handles 100,000 values', () => {
    const data = Array.from({ length: 100_000 }, (_, i) => String(i % 1000)).join('\n');
    expect(run({ data }).summary?.text).toBe('100,000 values: mean 499.5, median 499.5.');
  });
});
