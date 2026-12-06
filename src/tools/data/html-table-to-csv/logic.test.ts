// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { extractTables } from './logic';
import type { Options } from './options';
import meta from './meta';
import { s } from './strings';

const base: Options = {
  format: 'csv',
  which: 'all',
  table: 1,
  spans: 'repeat',
  jsonShape: 'objects',
  header: true,
  nested: true,
};
const run = (html: string, options: Partial<Options> = {}) =>
  extractTables(html, { ...base, ...options });

describe('extractTables', () => {
  it('extracts the sample with merged cells repeated and line breaks kept', () => {
    const result = run(s.sample);
    expect(result.output).toBe(
      [
        'Branch,Weekdays,Saturday,Sunday',
        'Central,9:00–20:00,10:00–17:00,12:00–16:00',
        'Riverside,9:00–18:00,10:00–14:00,10:00–14:00',
        'Hillcrest & Annex,10:00–18:00,Closed,Closed',
        'Hillcrest & Annex,"Late opening Thursday\nuntil 21:00",Closed,Closed',
        '',
        'Item,Per day',
        'Book,€0.20',
        'DVD,€0.50',
        '',
      ].join('\n'),
    );
    expect(result.summary).toBe('2 tables extracted, 8 rows in all.');
    expect(result.notes).toEqual([s.merged(2), s.separated]);
  });

  it('leaves merged slots blank when asked', () => {
    const out = run(
      '<table><tr><td colspan="3">a</td></tr><tr><td>1</td><td>2</td><td>3</td></tr></table>',
      {
        spans: 'blank',
      },
    ).output;
    expect(out).toBe('a,,\n1,2,3\n');
  });

  it('picks one table by number and writes TSV', () => {
    const result = run(s.sample, { which: 'one', table: 2, format: 'tsv' });
    expect(result.output).toBe('Item\tPer day\nBook\t€0.20\nDVD\t€0.50\n');
    expect(result.summary).toBe('Table 2 of 2 extracted: 3 rows and 2 columns.');
    expect(() => run(s.sample, { which: 'one', table: 3 })).toThrow(s.noSuchTable(3, 2));
  });

  it('writes JSON objects keyed by the heading row, or arrays', () => {
    const one = run(s.sample, { which: 'one', table: 2, format: 'json' });
    expect(JSON.parse(one.output)).toEqual([
      { Item: 'Book', 'Per day': '€0.20' },
      { Item: 'DVD', 'Per day': '€0.50' },
    ]);
    const all = JSON.parse(run(s.sample, { format: 'json', jsonShape: 'arrays' }).output);
    expect(all).toHaveLength(2);
    expect(all[0]).toMatchObject({ table: 1, caption: 'Branch libraries' });
    expect(all[1].rows[0]).toEqual(['Item', 'Per day']);
  });

  it('names columns when a table has no heading row, keeping a __proto__ heading', () => {
    expect(
      JSON.parse(
        run('<table><tr><td>1</td><td>2</td></tr></table>', {
          format: 'json',
          header: false,
          which: 'one',
        }).output,
      ),
    ).toEqual([{ column_1: '1', column_2: '2' }]);
    const proto = run('<table><tr><th>__proto__</th></tr><tr><td>x</td></tr></table>', {
      format: 'json',
      which: 'one',
    }).output;
    expect(proto).toBe('[\n  {\n    "__proto__": "x"\n  }\n]\n');
  });

  it('can leave out nested tables', () => {
    const html = '<table><tr><td>outer<table><tr><td>inner</td></tr></table></td></tr></table>';
    expect(run(html).summary).toBe('2 tables extracted, 2 rows in all.');
    expect(run(html, { nested: false }).output).toBe('"outer\ninner"\n');
  });

  it('handles Unicode, hostile markup and large tables', () => {
    expect(
      run(
        '<table><tr><td>李 👍🏽</td><td>"q"</td><td onclick="x()"><img src=x onerror=alert(1)>ok</td></tr></table>',
      ).output,
    ).toBe('李 👍🏽,"""q""",ok\n');
    const big = `<table>${'<tr><td>a</td><td>b</td></tr>'.repeat(20000)}</table>`;
    expect(run(big).output.split('\n')).toHaveLength(20001);
  });

  it('reports HTML with no tables', () => {
    expect(() => run('<p>none</p>')).toThrow('No <table> element was found in this HTML.');
    expect(() => run('')).toThrow('No <table> element');
  });
});

describe('search-result copy', () => {
  it('has a page title of 30 to 65 characters and a description of 100 to 160', () => {
    // The page title is the tool's title plus " · " and the site's name, eleven characters.
    expect(meta.title.length + 11).toBeGreaterThanOrEqual(30);
    expect(meta.title.length + 11).toBeLessThanOrEqual(65);
    expect(meta.description.length).toBeGreaterThanOrEqual(100);
    expect(meta.description.length).toBeLessThanOrEqual(160);
  });
});
