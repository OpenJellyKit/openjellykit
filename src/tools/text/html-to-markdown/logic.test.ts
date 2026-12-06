// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { GROWTH_TIMEOUT, measureGrowth } from '@/lib/growth';
import { MAX_DEPTH, convertHtml, nestingDepth } from './logic';
import type { Options } from './options';
import { s } from './strings';

const base: Options = { headingStyle: 'atx', bullet: '-', codeBlock: 'fenced', gfm: true };
const md = async (html: string, options: Partial<Options> = {}) =>
  (await convertHtml(html, { ...base, ...options })).output;

describe('convertHtml', () => {
  it('converts headings, emphasis, links and lists', async () => {
    expect(
      await md(
        '<h2>Plan</h2><p>Read <strong>this</strong> and <em>that</em> at <a href="https://x.io">x</a>.</p><ul><li>one</li><li>two</li></ul>',
      ),
    ).toBe('## Plan\n\nRead **this** and *that* at [x](https://x.io).\n\n-   one\n-   two');
  });

  it('underlines the top two heading levels when asked', async () => {
    expect(await md('<h1>Big</h1><h3>Small</h3>', { headingStyle: 'setext' })).toBe(
      'Big\n===\n\n### Small',
    );
  });

  it('uses the chosen bullet and code block style', async () => {
    expect(await md('<ul><li>a</li></ul>', { bullet: '*' })).toBe('*   a');
    expect(await md('<pre><code>x = 1</code></pre>')).toBe('```\nx = 1\n```');
    expect(await md('<pre><code>x = 1</code></pre>', { codeBlock: 'indented' })).toBe('    x = 1');
  });

  it('writes a pipe table with alignment, escaped pipes and padded rows', async () => {
    const html =
      '<table><thead><tr><th>Name</th><th align="right">Qty</th><th align="center">Note</th></tr></thead>' +
      '<tbody><tr><td>a|b</td><td align="right">2</td></tr><tr><td colspan="2"><b>wide</b></td><td>x</td></tr></tbody></table>';
    expect(await md(html)).toBe(
      '| Name | Qty | Note |\n| --- | ---: | :---: |\n| a\\|b | 2 |  |\n| **wide** |  | x |',
    );
  });

  it('uses the first row as the header when there is no thead', async () => {
    expect(await md('<table><tr><td>h</td></tr><tr><td>v</td></tr></table>')).toBe(
      '| h |\n| --- |\n| v |',
    );
  });

  it('keeps tables as HTML and leaves strikethrough alone without GFM', async () => {
    const out = await md('<table><tr><td>1</td></tr></table><p><del>old</del></p>', { gfm: false });
    expect(out).toContain('<table>');
    expect(out).not.toContain('~~');
    expect(await md('<p><del>old</del> new</p>')).toBe('~~old~~ new');
  });

  it('removes scripts and styles first and says so', async () => {
    const result = await convertHtml(
      '<p onclick="x()">Hi</p><script>alert(1)</script><style>p{}</style>',
      base,
    );
    expect(result).toEqual({ output: 'Hi', notice: { tone: 'warn', text: s.removed } });
  });

  it('gives no notice for clean HTML', async () => {
    expect(await convertHtml('<p>ok</p>', base)).toEqual({ output: 'ok' });
  });

  it('converts the sample', async () => {
    const result = await convertHtml(s.sample, base);
    expect(result.output).toContain('# Quarterly update');
    expect(result.output).toContain('[new pricing](https://example.com/pricing)');
    expect(result.output).toContain('~~in May~~');
    expect(result.output).toContain('| Region | Customers |\n| --- | ---: |\n| Europe | 1,240 |');
    expect(result.output).toContain('```bash\nnpm run release\n```');
    expect(result.output).not.toContain('trackVisit');
    expect(result.notice?.tone).toBe('warn');
  });

  it('escapes Markdown characters in plain text and keeps Unicode', async () => {
    expect(await md('<p>*not bold* 1. café 😀</p>')).toBe('\\*not bold\\* 1. café 😀');
  });

  it('handles empty input and a large document', async () => {
    expect(await md('')).toBe('');
    const big = '<p>Paragraph with <b>bold</b>.</p>'.repeat(5000);
    expect((await md(big)).split('\n\n')).toHaveLength(5000);
  });

  it('refuses absurdly deep nesting quickly', async () => {
    const deep = '<div>'.repeat(50_000) + 'x' + '</div>'.repeat(50_000);
    const started = performance.now();
    await expect(convertHtml(deep, base)).rejects.toThrow(s.tooDeep);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('converts nesting up to the limit', async () => {
    const deep = '<div>'.repeat(MAX_DEPTH) + 'x' + '</div>'.repeat(MAX_DEPTH);
    expect(await md(deep)).toBe('x');
  });

  it('does not count elements whose end tag may be left out', () => {
    expect(nestingDepth('<ul>' + '<li>item'.repeat(5000) + '</ul>')).toBe(1);
    expect(nestingDepth('<p>a<br/><img src=x><p>b<div><span>c</span></div>')).toBe(2);
    expect(nestingDepth('</div></div><b>x</b>')).toBe(1);
  });

  it(
    'measures depth in proportion to the length when tags are never closed with >',
    () => {
      expect(nestingDepth('<a'.repeat(100_000))).toBe(0);
      expect(nestingDepth(`${'<div x'.repeat(50_000)}<div>`)).toBe(1);
      for (const hostile of [
        (size: number) => '<a'.repeat(size),
        (size: number) => `${'<div x'.repeat(size)}<div>`,
      ]) {
        const growth = measureGrowth(hostile, nestingDepth, { start: 1_000, max: 100_000 });
        expect(growth.ok, `${hostile(2)}: ${growth.detail}`).toBe(true);
      }
    },
    GROWTH_TIMEOUT,
  );

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(convertHtml('<p>x</p>', base, controller.signal)).rejects.toThrow();
  });
});
