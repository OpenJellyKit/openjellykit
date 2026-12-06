import { describe, expect, it } from 'vitest';
import type { Readout, ReadoutSection } from '@/lib/readout';
import {
  buildReadout,
  createAnalyzer,
  displayNumber,
  MAX_DETAIL_COLUMNS,
  MAX_TABLE_COLUMNS,
} from './logic';
import type { Options } from './options';
import { s } from './strings';

const defaults: Options = { delimiter: 'auto', header: true, missingTokens: true, bins: 10 };

async function readout(csv: string, options: Partial<Options> = {}): Promise<Readout> {
  return buildReadout(await createAnalyzer()(csv, { ...defaults, ...options }));
}

function table(result: Readout, title: string) {
  const section = result.sections.find(
    (item): item is Extract<ReadoutSection, { kind: 'table' }> =>
      item.kind === 'table' && item.title === title,
  );
  if (!section) throw new Error(`no table titled ${title}`);
  return section;
}

describe('csv-analyzer', () => {
  it('profiles the sample with the right figures', async () => {
    const result = await readout(s.sample);
    expect(result.summary).toEqual({ tone: 'ok', text: 'Profiled 12 rows in 6 columns.' });
    const overview = table(result, s.columnsTitle);
    const byName = Object.fromEntries(overview.rows.map((row) => [row[0], row]));
    expect(byName.order_id).toEqual([
      'order_id',
      'Number',
      '12',
      '0 (0%)',
      '12',
      '1001',
      '1012',
      '1,006.5',
      '1,006.5',
    ]);
    expect(byName.order_date?.slice(1, 7)).toEqual([
      'Date',
      '12',
      '0 (0%)',
      '8',
      '2025-03-02',
      '2025-03-09',
    ]);
    expect(byName.region?.slice(1, 5)).toEqual(['Text', '11', '1 (8.3%)', '4']);
    // units: 4 2 6 3 5 4 3 48 5 2 4, with NA missing. Sum 86 over 11; median 4.
    expect(byName.units?.slice(1, 9)).toEqual([
      'Number',
      '11',
      '1 (8.3%)',
      '6',
      '2',
      '48',
      '7.8182',
      '4',
    ]);
    expect(byName.paid?.[1]).toBe('True/false');

    const outliers = table(result, s.outliersIn('units'));
    expect(outliers.rows).toEqual([['8', '48']]);
    const common = table(result, s.commonValuesIn('region'));
    expect(common.rows[0]).toEqual(['North', '4', '36.4%']);
  });

  it('builds a histogram with the chosen number of bins that adds up to the count', async () => {
    const values = Array.from({ length: 100 }, (_, i) => String(i)).join('\n');
    const result = await readout(`x\n${values}`, { bins: 5 });
    const bins = table(result, s.distributionOf('x'));
    expect(bins.rows.map((row) => row[1])).toEqual(['20', '20', '20', '20', '20']);
    expect(bins.rows[0]?.[0]).toBe('0 to under 19.8');
    expect(bins.rows[4]?.[0]).toBe('79.2 to 99 inclusive');
  });

  it('names columns when there is no header and reports the delimiter', async () => {
    const result = await readout('1|a\n2|b', { header: false });
    expect(table(result, s.columnsTitle).rows.map((row) => row[0])).toEqual([
      'Column 1',
      'Column 2',
    ]);
    const stats = result.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '2',
      '2',
      '0 (0%)',
      'Pipe',
    ]);
  });

  it('warns about ragged rows and a header with no data', async () => {
    const ragged = await readout('a,b\n1\n2,3');
    expect(ragged.sections).toContainEqual({ kind: 'note', tone: 'warn', text: s.ragged(1) });
    const noHeader = await readout('1\n2,3\n4,5', { header: false });
    expect(noHeader.sections).toContainEqual({
      kind: 'note',
      tone: 'warn',
      text: s.raggedNoHeader(1),
    });
    expect(JSON.stringify(noHeader.sections)).not.toContain('header');
    const headerOnly = await readout('a,b\n');
    expect(headerOnly.summary).toEqual({ tone: 'warn', text: s.noDataRows });
    expect(headerOnly.sections.some((section) => section.kind === 'table')).toBe(false);
  });

  it('honours the missing-words option', async () => {
    const on = table(await readout('v\n1\nNA\n3'), s.columnsTitle);
    expect(on.rows[0]?.slice(1, 4)).toEqual(['Number', '2', '1 (33.3%)']);
    const off = table(await readout('v\n1\nNA\n3', { missingTokens: false }), s.columnsTitle);
    expect(off.rows[0]?.slice(1, 4)).toEqual(['Text', '3', '0 (0%)']);
    // The option's label must name every word the option treats as missing.
    const words = table(await readout('v\n1\nNaN\nnone\nnull\nn/a'), s.columnsTitle);
    expect(words.rows[0]?.[3]).toBe('4 (80%)');
    for (const word of ['NA', 'N/A', 'null', 'NaN', 'None'])
      expect(s.missingTokens).toContain(word);
  });

  it('caps the overview and the detail sections for very wide tables', async () => {
    const width = MAX_TABLE_COLUMNS + 5;
    const header = Array.from({ length: width }, (_, i) => `c${i}`).join(',');
    const row = Array.from({ length: width }, (_, i) => String(i)).join(',');
    const result = await readout(`${header}\n${row}\n${row}`);
    expect(table(result, s.columnsTitle).rows).toHaveLength(MAX_TABLE_COLUMNS);
    const notes = result.sections.filter((section) => section.kind === 'note');
    expect(notes).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: s.tooManyColumns(MAX_TABLE_COLUMNS, width),
    });
    const spreads = result.sections.filter(
      (section) => section.kind === 'rows' && section.title?.endsWith(': spread'),
    );
    expect(spreads).toHaveLength(MAX_DETAIL_COLUMNS);
  });

  it('shortens very long values and shows blanks and Unicode as written', async () => {
    const long = 'é'.repeat(200);
    const result = await readout(`name\n${long}\n"  "\nZoë 👋\n`, { missingTokens: false });
    const common = table(result, s.commonValuesIn('name'));
    expect(common.rows.map((row) => row[0])).toEqual([s.truncated('é'.repeat(80)), 'Zoë 👋']);
    expect(table(result, s.columnsTitle).rows[0]?.slice(5, 7)).toEqual(['5 chars', '200 chars']);
  });

  it('reuses the parsed table when only profile options change, and rereads otherwise', async () => {
    const analyze = createAnalyzer();
    const first = await analyze('a;b\n1;2', defaults);
    expect(first.delimiter).toBe('semicolon');
    const again = await analyze('a;b\n1;2', { ...defaults, bins: 3 });
    expect(again.columns).toBe(2);
    const comma = await analyze('a;b\n1;2', { ...defaults, delimiter: 'comma' });
    expect(comma).toMatchObject({ columns: 1, delimiter: 'comma' });
  });

  it('passes on the errors a person needs to see', async () => {
    await expect(readout('')).rejects.toThrow('There is no CSV to read.');
    await expect(readout('a\n"x')).rejects.toThrow('This CSV has a quoting problem.');
  });

  it('formats numbers for reading', () => {
    expect(displayNumber(1234.56789)).toBe('1,234.5679');
    expect(displayNumber(0)).toBe('0');
    expect(displayNumber(-0.00001234)).toBe('-1.234e-5');
    expect(displayNumber(2.5e20)).toBe('2.5e+20');
    expect(displayNumber(1 / 3)).toBe('0.3333');
  });
});
