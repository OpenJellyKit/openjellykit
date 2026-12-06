import { describe, expect, it } from 'vitest';
import { deviationReadout, type DeviationInputs } from './logic';

const base: DeviationInputs = { data: '2, 4, 4, 4, 5, 5, 7, 9', kind: 'sample' };
const run = (inputs: Partial<DeviationInputs> = {}) => deviationReadout({ ...base, ...inputs });

describe('deviationReadout', () => {
  it('gives the sample figures with a worked breakdown (known answers)', () => {
    const readout = run();
    expect(readout.summary).toEqual({
      tone: 'ok',
      text: 'Sample standard deviation: 2.1380899353.',
    });
    const [stats, steps, table] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => [stat.label, stat.value])).toEqual([
      ['Sample SD (s)', '2.1380899353'],
      ['Sample variance (s²)', '4.5714285714'],
      ['Population SD (σ)', '2'],
      ['Mean', '5'],
      ['Count (n)', '8'],
    ]);
    expect(steps?.kind === 'rows' && steps.rows.map((row) => row.value)).toEqual([
      '40 ÷ 8 = 5',
      'Σ(x − mean)² = 32',
      '32 ÷ (8 − 1) = 4.5714285714',
      '√4.5714285714 = 2.1380899353',
    ]);
    expect(table?.kind === 'table' && table.rows[0]).toEqual(['2', '-3', '9']);
  });

  it('gives the population figures', () => {
    const readout = run({ kind: 'population' });
    expect(readout.summary?.text).toBe('Population standard deviation: 2.');
    const steps = readout.sections[1];
    expect(steps?.kind === 'rows' && steps.rows[2]?.value).toBe('32 ÷ 8 = 4');
  });

  it('explains why one value has no sample deviation, but gives the population one', () => {
    expect(run({ data: '5' }).summary?.tone).toBe('warn');
    expect(run({ data: '5', kind: 'population' }).summary?.text).toBe(
      'Population standard deviation: 0.',
    );
  });

  it('asks for numbers when there are none, and names a bad one', () => {
    expect(run({ data: '' }).summary?.text).toBe(
      'Enter at least one number to see its standard deviation.',
    );
    expect(() => run({ data: '1 2 x' })).toThrow('“x” (value 3) is not a number.');
  });

  it('keeps precision with a large offset', () => {
    const data =
      '1000000002 1000000004 1000000004 1000000004 1000000005 1000000005 1000000007 1000000009';
    expect(run({ data, kind: 'population' }).summary?.text).toBe(
      'Population standard deviation: 2.',
    );
  });

  it('cuts the table at 200 rows and says so', () => {
    const data = Array.from({ length: 500 }, (_, i) => String(i)).join(' ');
    const readout = run({ data });
    const table = readout.sections[2];
    expect(table?.kind === 'table' && table.rows).toHaveLength(200);
    expect(readout.sections[3]).toEqual({
      kind: 'note',
      tone: 'info',
      text: 'The table shows the first 200 of 500 values; the results use them all.',
    });
  });
});
