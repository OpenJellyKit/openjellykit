// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  buildHtml,
  cssText,
  MAX_COLUMNS,
  MAX_ROWS,
  readTable,
  styleObject,
  tableStyle,
} from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);
const options = (patch: Partial<Options>): Options => ({ ...base, ...patch });
const html = (patch: Partial<Options>) => {
  const values = options(patch);
  return buildHtml(readTable(values), values);
};

/** Reads generated HTML back with the browser's own parser. */
function parse(markup: string): HTMLTableElement {
  const doc = new DOMParser().parseFromString(markup, 'text/html');
  const table = doc.querySelector('table');
  if (!table) throw new Error('no table');
  return table;
}

describe('readTable', () => {
  it('reads CSV with a header row', () => {
    const model = readTable(options({ data: 'a,b\n1,2\n3,4' }));
    expect(model.head).toEqual(['a', 'b']);
    expect(model.body).toEqual([
      ['1', '2'],
      ['3', '4'],
    ]);
    expect(model.columns).toBe(2);
    expect(model.totalRows).toBe(2);
  });

  it('detects tabs from a spreadsheet paste and honours quotes', () => {
    const model = readTable(options({ data: 'Name\tNote\nAda\t"x, y"' }));
    expect(model.body).toEqual([['Ada', 'x, y']]);
    const quoted = readTable(options({ data: 'a,b\n"line\nbreak","say ""hi"""' }));
    expect(quoted.body).toEqual([['line\nbreak', 'say "hi"']]);
  });

  it('pads ragged rows and reports it', () => {
    const model = readTable(options({ data: 'a,b,c\n1\n2,3', header: false }));
    expect(model.head).toBeNull();
    expect(model.body).toEqual([
      ['a', 'b', 'c'],
      ['1', '', ''],
      ['2', '3', ''],
    ]);
    expect(model.ragged).toBe(true);
  });

  it('caps rows and columns', () => {
    const many = Array.from({ length: MAX_ROWS + 50 }, (_, i) => String(i)).join('\n');
    const model = readTable(options({ data: 'n\n' + many }));
    expect(model.body.length).toBe(MAX_ROWS);
    expect(model.totalRows).toBe(MAX_ROWS + 50);
    const wide = readTable(
      options({
        data: Array(MAX_COLUMNS + 5)
          .fill('x')
          .join(','),
      }),
    );
    expect(wide.columns).toBe(MAX_COLUMNS);
    expect(wide.wide).toBe(true);
  });

  it('gives an empty table for empty input', () => {
    expect(readTable(options({ data: '' })).columns).toBe(0);
    expect(html({ data: '   \n' })).toBe('');
  });
});

describe('buildHtml', () => {
  it('writes a header, a body and escaped cells', () => {
    const out = html({ data: 'Tag,Meaning\n<b>,"bold & ""strong"""', styling: 'none' });
    expect(out).toBe(
      [
        '<table>',
        '  <thead>',
        '    <tr>',
        '      <th scope="col">Tag</th>',
        '      <th scope="col">Meaning</th>',
        '    </tr>',
        '  </thead>',
        '  <tbody>',
        '    <tr>',
        '      <td>&lt;b&gt;</td>',
        '      <td>bold &amp; &quot;strong&quot;</td>',
        '    </tr>',
        '  </tbody>',
        '</table>',
        '',
      ].join('\n'),
    );
  });

  it('round-trips every cell through a real HTML parser', () => {
    const data = 'a,b\n"<script>x</script>",café 😀\n"&amp;",\'quote\'';
    const table = parse(html({ data, caption: 'Prices <2026>' }));
    expect(table.caption?.textContent).toBe('Prices <2026>');
    expect([...table.querySelectorAll('th')].map((cell) => cell.textContent)).toEqual(['a', 'b']);
    expect([...table.querySelectorAll('td')].map((cell) => cell.textContent)).toEqual([
      '<script>x</script>',
      'café 😀',
      '&amp;',
      "'quote'",
    ]);
    expect(table.querySelector('script')).toBeNull();
  });

  it('adds a style block with a class by default', () => {
    const out = html({ data: 'a\n1\n2', styling: 'striped' });
    expect(out.startsWith('<style>\n  .data-table { border-collapse: collapse; }')).toBe(true);
    expect(out).toContain('.data-table tbody tr:nth-child(even) td { background-color: #f6f8fa; }');
    expect(out).toContain('<table class="data-table">');
    expect(html({ data: 'a\n1', styling: 'basic' })).not.toContain('nth-child');
  });

  it('puts styles on each element when asked, striping every second row', () => {
    const table = parse(html({ data: 'h\n1\n2\n3', styling: 'striped', inline: true }));
    expect(table.getAttribute('class')).toBeNull();
    expect(table.style.borderCollapse).toBe('collapse');
    const cells = [...table.querySelectorAll('td')];
    expect(cells.map((cell) => cell.style.backgroundColor)).toEqual([
      'rgb(255, 255, 255)',
      'rgb(246, 248, 250)',
      'rgb(255, 255, 255)',
    ]);
    expect(table.querySelector('th')?.style.fontWeight).toBe('600');
  });

  it('writes no styles for no styling, even with inline on', () => {
    const out = html({ data: 'a\n1', styling: 'none', inline: true });
    expect(out).not.toContain('style');
    expect(out).not.toContain('class=');
  });

  it('writes a body only when there is no header row', () => {
    const out = html({ data: 'a,b', header: false, styling: 'none' });
    expect(out).not.toContain('<thead>');
    expect(out).toContain('<td>a</td>');
  });

  it('handles __proto__ and very large tables', () => {
    expect(html({ data: '__proto__,constructor\n1,2', styling: 'none' })).toContain(
      '<th scope="col">__proto__</th>',
    );
    const big = Array.from({ length: 1000 }, (_, i) => `${i},${'x'.repeat(100)}`).join('\n');
    const started = Date.now();
    expect(html({ data: big }).split('<tr>').length).toBe(1001);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('styles', () => {
  it('converts declarations for CSS and for React', () => {
    const style = tableStyle('basic');
    expect(style).not.toBeNull();
    expect(cssText([['border-collapse', 'collapse']])).toBe('border-collapse: collapse;');
    expect(styleObject([['background-color', '#fff']], [['vertical-align', 'top']])).toEqual({
      backgroundColor: '#fff',
      verticalAlign: 'top',
    });
    expect(tableStyle('none')).toBeNull();
  });
});
