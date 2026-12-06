// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { convertTable } from './logic';
import type { Options } from './options';
import meta from './meta';
import { s } from './strings';

const base: Options = {
  from: 'auto',
  to: 'markdown',
  header: true,
  jsonShape: 'objects',
  pad: true,
};
const run = (input: string, options: Partial<Options> = {}) =>
  convertTable(input, { ...base, ...options });

describe('convertTable', () => {
  it('converts a CSV of 200,000 rows to Markdown and JSON', () => {
    const csv = `id,name\n${Array.from({ length: 200_000 }, (_, i) => `${i},n${i}`).join('\n')}\n`;
    const markdown = run(csv, { from: 'csv', to: 'markdown' });
    expect(markdown.output.split('\n')).toHaveLength(200_003);
    const json = run(csv, { from: 'csv', to: 'json' });
    expect(JSON.parse(json.output)).toHaveLength(200_000);
  });
  it('turns CSV into an aligned Markdown table', () => {
    const result = run('name,city\nZoë,"Zürich, CH"\n李,Tokyo\n');
    expect(result.output).toBe(
      '| name | city       |\n| ---- | ---------- |\n| Zoë  | Zürich, CH |\n| 李   | Tokyo      |\n',
    );
    expect(result.summary).toBe(
      '2 rows and 2 columns read from CSV and written as Markdown. The first row was used as the header.',
    );
    expect(result.warnings).toEqual([]);
  });

  it('gives a header-less table numbered column names in Markdown', () => {
    expect(run('1,2\n3,4', { header: false, pad: false }).output).toBe(
      '| Column 1 | Column 2 |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |\n',
    );
  });

  it('keeps Markdown alignment when writing LaTeX and text tables', () => {
    const md = '| item | cost |\n| :--- | ---: |\n| tea | 3 |\n| cake | 12 |';
    expect(run(md, { to: 'latex' }).output).toContain('\\begin{tabular}{l r}');
    expect(run(md, { to: 'ascii' }).output).toBe(
      '+------+------+\n| item | cost |\n+------+------+\n| tea  |    3 |\n| cake |   12 |\n+------+------+\n',
    );
  });

  it('reads HTML, uses its heading row and caption, and reports extra tables', () => {
    const html =
      '<table><caption>Prices</caption><tr><th>a</th><th>b</th></tr><tr><td colspan="2">x</td></tr></table><table><tr><td>2</td></tr></table>';
    const result = run(html, { to: 'html', header: false });
    expect(result.output).toBe(
      '<table>\n  <caption>Prices</caption>\n  <thead>\n    <tr><th>a</th><th>b</th></tr>\n  </thead>\n  <tbody>\n    <tr><td>x</td><td>x</td></tr>\n  </tbody>\n</table>\n',
    );
    expect(result.warnings).toEqual([s.moreTables(2)]);
  });

  it('writes JSON objects with unique keys, or arrays', () => {
    expect(JSON.parse(run('a,a,\n1,2,3', { to: 'json' }).output)).toEqual([
      { a: '1', a_2: '2', column_3: '3' },
    ]);
    expect(JSON.parse(run('1,2', { to: 'json', header: false }).output)).toEqual([
      { column_1: '1', column_2: '2' },
    ]);
    expect(JSON.parse(run('a,b\n1,2', { to: 'json', jsonShape: 'arrays' }).output)).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('round-trips CSV through every output format that can be read back', () => {
    const csv =
      'name,note\nZoë,"says ""hi"", then | leaves"\n👍🏽,a & b < c\n__proto__,50% $x_1 ~ ^\n';
    for (const to of ['markdown', 'html', 'json', 'latex', 'tsv', 'csv'] as const) {
      const out = run(csv, { to }).output;
      expect(run(out, { to: 'csv' }).output, to).toBe(csv);
    }
    // A text table cannot hold a | inside a cell, so check it on cells without one.
    const plain = 'name,note\nZoë,a b\n👍🏽,李\n';
    for (const to of ['ascii', 'box'] as const) {
      expect(run(run(plain, { to }).output, { to: 'csv' }).output, to).toBe(plain);
    }
  });

  it('reads TSV, LaTeX and text tables when told to', () => {
    expect(run('a\tb\n1\t2', { from: 'tsv', to: 'csv' }).output).toBe('a,b\n1,2\n');
    expect(run('\\begin{tabular}{ll} a & b \\\\ 1 & 2 \\end{tabular}', { to: 'csv' }).output).toBe(
      'a,b\n1,2\n',
    );
    const psql = ' id | name\n----+------\n  1 | Zoë\n(1 row)';
    expect(run(psql, { to: 'json', header: false }).output).toContain('"name": "Zoë"');
  });

  it('warns about quoting faults and flattened line breaks', () => {
    expect(run('a,"b\n1,2', { to: 'csv' }).warnings).toEqual([s.quoteIssues(1)]);
    expect(run('a\n"x\ny"', { to: 'box' }).warnings).toEqual([s.flattened]);
  });

  it('handles a single cell and a very large table', () => {
    expect(run('x', { to: 'csv' }).output).toBe('x\n');
    const big = Array.from({ length: 20000 }, (_, i) => `${i},row ${i}`).join('\n');
    const out = run(big, { to: 'markdown', header: false }).output;
    expect(out.split('\n')).toHaveLength(20003);
  });

  it('reports what cannot be read', () => {
    expect(() => run('')).toThrow('There is no table here yet.');
    expect(() => run('<p>nothing</p>')).toThrow('No <table> element');
    expect(() => run('{"a":1}')).toThrow('must be an array of rows');
    expect(() => run('plain words', { from: 'markdown' })).toThrow('No Markdown table');
    expect(() => run('a & b', { from: 'latex' })).toThrow('No tabular environment');
    expect(() => run('hello', { from: 'ascii' })).toThrow('No text table');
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
