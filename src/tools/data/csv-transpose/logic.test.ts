import { describe, expect, it } from 'vitest';
import { transposeCsv, transposeRows } from './logic';
import { s } from './strings';

const auto = { delimiter: 'auto' as const };

describe('transposeCsv', () => {
  it('swaps rows and columns', async () => {
    const { output, summary } = await transposeCsv('a,b,c\n1,2,3', auto);
    expect(output).toBe('a,1\nb,2\nc,3');
    expect(summary).toBe('2 rows × 3 columns became 3 rows × 2 columns.');
  });

  it('transposes the sample, keeping quoted cells quoted', async () => {
    const { output } = await transposeCsv(s.sample, auto);
    expect(output.split('\n')[0]).toBe('metric,visitors,sign-ups,"revenue, €"');
    expect(output.split('\n')[3]).toBe('Mar,1517,96,4876.25');
  });

  it('is its own inverse', async () => {
    const once = await transposeCsv(s.sample, auto);
    const twice = await transposeCsv(once.output, auto);
    expect(twice.output).toBe(s.sample);
  });

  it('keeps empty cells of a one-row table as rows that a reader cannot skip', async () => {
    const { output } = await transposeCsv(',Jan,,Mar', auto);
    expect(output).toBe('""\nJan\n""\nMar');
  });

  it('pads ragged rows and says so', async () => {
    const { output, summary } = await transposeCsv('a,b\n1\n2,3,4', auto);
    expect(output).toBe('a,1,2\nb,,3\n,,4');
    expect(summary).toContain('2 rows had a different number of cells');
  });

  it('keeps the delimiter, Unicode and line breaks inside cells', async () => {
    const { output } = await transposeCsv('名前;"x\ny"\n😀;é', { delimiter: 'semicolon' });
    expect(output).toBe('名前;😀\n"x\ny";é');
  });

  it('handles a single cell and refuses empty input', async () => {
    expect((await transposeCsv('only', auto)).output).toBe('only');
    await expect(transposeCsv('   ', auto)).rejects.toThrow('There is no CSV to read.');
  });

  it('handles a large table', async () => {
    const rows = Array.from({ length: 20_000 }, (_, i) => `${i},${i * 2},${i * 3}`);
    const { output } = await transposeCsv(rows.join('\n'), auto);
    const lines = output.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[2]?.endsWith(',59997')).toBe(true);
  });
});

describe('transposeRows', () => {
  it('returns no rows for no columns', () => {
    expect(transposeRows([], 0)).toEqual([]);
    expect(transposeRows([['x']], 2)).toEqual([['x'], ['']]);
  });
});
