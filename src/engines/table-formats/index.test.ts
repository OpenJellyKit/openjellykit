// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  MAX_CELLS,
  detectTableFormat,
  displayWidth,
  escapeLatex,
  parseHtmlTables,
  readAscii,
  readDelimited,
  readJson,
  readLatex,
  readMarkdown,
  writeAscii,
  writeDelimited,
  writeHtml,
  writeJson,
  writeLatex,
  writeMarkdown,
} from './index';

const table = {
  headers: ['Name', 'City'],
  rows: [
    ['Zoë', 'Zürich'],
    ['李', 'Tokyo, JP'],
  ],
};

describe('displayWidth', () => {
  it('counts ASCII, wide characters, emoji and combining marks', () => {
    expect(displayWidth('')).toBe(0);
    expect(displayWidth('abc')).toBe(3);
    expect(displayWidth('李明')).toBe(4);
    expect(displayWidth('e\u0301')).toBe(1);
    expect(displayWidth('👍🏽')).toBe(2);
    expect(displayWidth('👨‍👩‍👧')).toBe(2);
  });
});

describe('readDelimited', () => {
  it('reads CSV with quotes and detects the delimiter', () => {
    const read = readDelimited('a,b\n"x, y","say ""hi"""\n', 'auto');
    expect(read.rows).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"'],
    ]);
    expect(read.delimiter).toBe(',');
    expect(read.quoteIssues).toBe(0);
  });
  it('reads TSV and pads short rows', () => {
    expect(readDelimited('a\tb\tc\n1\t2\n', 'tab').rows).toEqual([
      ['a', 'b', 'c'],
      ['1', '2', ''],
    ]);
  });
  it('refuses empty input', () => {
    expect(() => readDelimited('  \n ', 'auto')).toThrow('There is no table here yet.');
  });
  it('counts quoting faults', () => {
    expect(readDelimited('a,"b\n', 'comma').quoteIssues).toBe(1);
  });
});

describe('readMarkdown', () => {
  it('reads a pipe table with alignments and escaped pipes', () => {
    const read = readMarkdown(
      'Intro\n\n| A | B | C |\n|:--|:-:|--:|\n| 1 | x \\| y | 3 |\n| 2 |\n',
    );
    expect(read.header).toBe(true);
    expect(read.alignments).toEqual(['left', 'center', 'right']);
    expect(read.rows).toEqual([
      ['A', 'B', 'C'],
      ['1', 'x | y', '3'],
      ['2', '', ''],
    ]);
  });
  it('reads a table without outer pipes and turns <br> into a line break', () => {
    expect(readMarkdown('a | b\n--- | ---\n1<br>2 | 3').rows).toEqual([
      ['a', 'b'],
      ['1\n2', '3'],
    ]);
  });
  it('drops extra cells as GitHub does', () => {
    expect(readMarkdown('|a|\n|-|\n|1|2|').rows).toEqual([['a'], ['1']]);
  });
  it('refuses text with no table', () => {
    expect(() => readMarkdown('| just a pipe |')).toThrow('No Markdown table was found');
  });
});

describe('readJson', () => {
  it('reads objects, keeping keys in first-seen order and nested values as JSON', () => {
    const read = readJson('[{"a":1,"b":{"x":true}},{"c":null,"a":"Zoë"}]');
    expect(read.header).toBe(true);
    expect(read.rows).toEqual([
      ['a', 'b', 'c'],
      ['1', '{"x":true}', ''],
      ['Zoë', '', ''],
    ]);
  });
  it('keeps a __proto__ key as a column', () => {
    expect(readJson('[{"__proto__":"x"}]').rows).toEqual([['__proto__'], ['x']]);
  });
  it('reads arrays of arrays without a header', () => {
    expect(readJson('[[1,2],[3]]')).toEqual({
      rows: [
        ['1', '2'],
        ['3', ''],
      ],
      header: false,
    });
  });
  it('reports each error in words', () => {
    expect(() => readJson('[1,')).toThrow('line 1, column 4');
    expect(() => readJson('{"a":1}')).toThrow('must be an array of rows');
    expect(() => readJson('[{"a":1},[1]]')).toThrow('the same kind of row');
    expect(() => readJson('[{"a":1},5]')).toThrow('Item 2 of the JSON array is a single value');
    expect(() => readJson('[]')).toThrow('There is no table here yet.');
    expect(() => readJson(`[${'['.repeat(600)}${']'.repeat(600)}]`)).toThrow('500 levels');
  });
});

describe('readLatex', () => {
  it('reads a booktabs table with escapes, formatting and multicolumn', () => {
    const tex = String.raw`\begin{table}
\begin{tabular}{l r}
\toprule
\textbf{Item} & Cost \\
\midrule
Fish \& chips & \$12.50 \\ % lunch
\multicolumn{2}{c}{Total: 100\%} \\[2pt]
\bottomrule
\end{tabular}
\end{table}`;
    expect(readLatex(tex).rows).toEqual([
      ['Item', 'Cost'],
      ['Fish & chips', '$12.50'],
      ['Total: 100%', ''],
    ]);
  });
  it('reads tabularx, skipping its width', () => {
    expect(
      readLatex(String.raw`\begin{tabularx}{\textwidth}{XX} a & b \\ c & d \end{tabularx}`).rows,
    ).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
  });
  it('reports a missing or unclosed environment', () => {
    expect(() => readLatex('a & b')).toThrow('No tabular environment');
    expect(() => readLatex(String.raw`\begin{tabular}{ll} a & b \\`)).toThrow(
      String.raw`never closed with \end{tabular}`,
    );
  });
  it('round-trips everything escapeLatex escapes', () => {
    const cell = String.raw`50% of $x_1 & {y} #2 ~ ^ \ end`;
    const tex = writeLatex({ headers: null, rows: [[cell, 'b']] });
    expect(readLatex(tex).rows).toEqual([[cell, 'b']]);
    expect(escapeLatex('a_b')).toBe(String.raw`a\_b`);
  });
});

describe('readAscii', () => {
  it('reads a MySQL-style table and sees the header rule', () => {
    const text =
      '+----+-------+\n| id | name  |\n+----+-------+\n|  1 | Zoë   |\n|  2 | 李    |\n+----+-------+\n2 rows in set';
    expect(readAscii(text)).toEqual({
      rows: [
        ['id', 'name'],
        ['1', 'Zoë'],
        ['2', '李'],
      ],
      header: true,
    });
  });
  it('reads psql output without outer borders', () => {
    expect(readAscii(' id | name \n----+------\n  1 | a\n(1 row)').rows).toEqual([
      ['id', 'name'],
      ['1', 'a'],
    ]);
  });
  it('reads its own box drawing back', () => {
    const drawn = writeAscii(table, { style: 'unicode' });
    expect(readAscii(drawn)).toEqual({ rows: [table.headers, ...table.rows], header: true });
  });
  it('refuses text with no cells', () => {
    expect(() => readAscii('hello\nworld')).toThrow('No text table was found');
  });
});

describe('parseHtmlTables', () => {
  it('expands rowspan and colspan, repeating or blanking the text', () => {
    const html = `<table><caption>Plan</caption>
      <thead><tr><th>Day</th><th colspan="2">Slot</th></tr></thead>
      <tbody><tr><td rowspan="2">Mon</td><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></tbody>
    </table>`;
    const [repeat] = parseHtmlTables(html);
    expect(repeat?.caption).toBe('Plan');
    expect(repeat?.headerRows).toBe(1);
    expect(repeat?.merged).toBe(2);
    expect(repeat?.rows).toEqual([
      ['Day', 'Slot', 'Slot'],
      ['Mon', 'a', 'b'],
      ['Mon', 'c', 'd'],
    ]);
    expect(parseHtmlTables(html, { spans: 'blank' })[0]?.rows).toEqual([
      ['Day', 'Slot', ''],
      ['Mon', 'a', 'b'],
      ['', 'c', 'd'],
    ]);
  });
  it('treats rowspan="0" as reaching the last row and pads ragged rows', () => {
    const html =
      '<table><tr><td rowspan="0">x</td><td>1</td></tr><tr><td>2</td></tr><tr><td>3</td><td>4</td></tr></table>';
    expect(parseHtmlTables(html)[0]?.rows).toEqual([
      ['x', '1', ''],
      ['x', '2', ''],
      ['x', '3', '4'],
    ]);
  });
  it('collapses white space, keeps <br> line breaks, drops scripts, decodes entities', () => {
    const html =
      '<table><tr><td>  Fish &amp;\n  chips<br>daily <script>alert(1)</script><b>£5</b></td></tr></table>';
    expect(parseHtmlTables(html)[0]?.rows).toEqual([['Fish & chips\ndaily £5']]);
  });
  it('finds nested tables separately and keeps each table to its own rows', () => {
    const html =
      '<table><tr><td>outer<table><tr><td>inner</td></tr></table></td><td>z</td></tr></table>';
    const tables = parseHtmlTables(html);
    expect(tables).toHaveLength(2);
    expect(tables[0]?.rows).toEqual([['outer\ninner', 'z']]);
    expect(tables[1]).toMatchObject({ rows: [['inner']], nested: true });
  });
  it('caps hostile spans', () => {
    const html = `<table>${'<tr><td rowspan="65534" colspan="1000">x</td></tr>'.repeat(3)}</table>`;
    expect(MAX_CELLS).toBe(2_000_000);
    expect(() =>
      parseHtmlTables(
        `<table><tr><td colspan="1000">x</td></tr>${'<tr></tr>'.repeat(1500)}</table>`,
      ),
    ).not.toThrow();
    expect(() =>
      parseHtmlTables(
        html.replace('<table>', `<table>${'<tr><td colspan="1000">a</td></tr>'.repeat(2001)}`),
      ),
    ).toThrow('more than 2,000,000 cells');
  });
  it('caps the padded cells of all the tables together, not each table alone', () => {
    const wide = `<table><tr><td colspan="1000">x</td></tr>${'<tr></tr>'.repeat(1499)}</table>`;
    expect(() => parseHtmlTables(wide)).not.toThrow();
    expect(() => parseHtmlTables(wide.repeat(2))).toThrow('more than 2,000,000 cells');
  });
  it('reports HTML with no table', () => {
    expect(() => parseHtmlTables('<p>No tables</p>')).toThrow('No <table> element');
    expect(() => parseHtmlTables('<table></table>')).toThrow('have no rows');
  });
});

describe('writers', () => {
  it('writes Markdown and text tables of 200,000 rows without overflowing the stack', () => {
    const rows = Array.from({ length: 200_000 }, (_, i) => [String(i), 'x']);
    const markdown = writeMarkdown(['n', 'v'], rows);
    expect(markdown.split('\n')).toHaveLength(200_003);
    expect(markdown.split('\n')[2]).toBe('| 0      | x   |');
    const text = writeAscii({ headers: ['n', 'v'], rows });
    expect(text.split('\n')[3]).toBe('| 0      | x |');
  });
  it('writes CSV and TSV that read back to the same cells', () => {
    const csv = writeDelimited(table, 'comma');
    expect(csv).toBe('Name,City\nZoë,Zürich\n李,"Tokyo, JP"\n');
    expect(readDelimited(csv, 'comma').rows).toEqual([table.headers, ...table.rows]);
    expect(writeDelimited(table, 'tab')).toBe('Name\tCity\nZoë\tZürich\n李\tTokyo, JP\n');
  });
  it('writes padded Markdown with alignment, escaping pipes and line breaks', () => {
    expect(writeMarkdown(['a', 'b'], [['x|y', '1\n2']], { alignments: ['left', 'right'] })).toBe(
      '| a    |      b |\n| :--- | -----: |\n| x\\|y | 1<br>2 |\n',
    );
    const md = writeMarkdown(table.headers, table.rows, { pad: false });
    expect(md).toBe('| Name | City |\n| --- | --- |\n| Zoë | Zürich |\n| 李 | Tokyo, JP |\n');
    expect(readMarkdown(writeMarkdown(['p|q', 'r'], [['a\\|b', 'c']])).rows).toEqual([
      ['p|q', 'r'],
      ['a\\|b', 'c'],
    ]);
  });
  it('lines up wide characters in Markdown and text tables', () => {
    const lines = writeAscii(table).trimEnd().split('\n');
    expect(lines).toEqual([
      '+------+-----------+',
      '| Name | City      |',
      '+------+-----------+',
      '| Zoë  | Zürich    |',
      '| 李   | Tokyo, JP |',
      '+------+-----------+',
    ]);
    expect(writeAscii({ headers: null, rows: [['a']] }, { style: 'unicode' })).toBe(
      '┌───┐\n│ a │\n└───┘\n',
    );
  });
  it('writes escaped HTML', () => {
    expect(writeHtml({ headers: ['<a>'], rows: [['x & "y"\nz']] }, { caption: 'T' })).toBe(
      '<table>\n  <caption>T</caption>\n  <thead>\n    <tr><th>&lt;a&gt;</th></tr>\n  </thead>\n  <tbody>\n    <tr><td>x &amp; &quot;y&quot;<br>z</td></tr>\n  </tbody>\n</table>\n',
    );
    expect(parseHtmlTables(writeHtml(table))[0]?.rows).toEqual([table.headers, ...table.rows]);
  });
  it('writes LaTeX with a header rule', () => {
    expect(writeLatex(table, { alignments: [null, 'right'] })).toBe(
      '\\begin{tabular}{l r}\n  \\hline\n  Name & City \\\\\n  \\hline\n  Zoë & Zürich \\\\\n  李 & Tokyo, JP \\\\\n  \\hline\n\\end{tabular}\n',
    );
  });
  it('writes JSON objects and arrays, keeping a __proto__ column', () => {
    expect(
      JSON.parse(writeJson({ headers: ['__proto__', 'b'], rows: [['1', '2']] }, 'objects')),
    ).toEqual([JSON.parse('{"__proto__":"1","b":"2"}')]);
    expect(writeJson(table, 'arrays', 0)).toBe(
      '[["Name","City"],["Zoë","Zürich"],["李","Tokyo, JP"]]\n',
    );
    expect(readJson(writeJson(table, 'objects')).rows).toEqual([table.headers, ...table.rows]);
  });
});

describe('detectTableFormat', () => {
  it.each([
    ['<table><tr><td>1</td></tr></table>', 'html'],
    ['text <TABLE>', 'html'],
    ['\\begin{tabular}{ll} a & b \\end{tabular}', 'latex'],
    ['[{"a":1}]', 'json'],
    ['| a | b |\n|---|---|\n| 1 | 2 |', 'markdown'],
    ['+---+\n| a |\n+---+', 'ascii'],
    [' a | b\n---+---\n 1 | 2', 'ascii'],
    ['┌─┐\n│a│', 'ascii'],
    ['a\tb\n1\t2', 'tsv'],
    ['a,b\n1,2', 'csv'],
    ['', 'csv'],
  ])('%j is %s', (text, format) => {
    expect(detectTableFormat(text)).toBe(format);
  });
});
