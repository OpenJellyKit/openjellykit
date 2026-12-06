// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  type HtmlToMarkdownOptions,
  MAX_DEPTH,
  htmlToMarkdown,
  nestingDepth,
  tidyPastedHtml,
  unwrapRedirect,
} from './index';
import { s } from './strings';

const base: HtmlToMarkdownOptions = {
  headingStyle: 'atx',
  bullet: '-',
  codeBlock: 'fenced',
  gfm: true,
  images: 'keep',
  tidy: true,
};
const md = async (html: string, options: Partial<HtmlToMarkdownOptions> = {}) =>
  (await htmlToMarkdown(html, { ...base, ...options })).markdown;

describe('htmlToMarkdown', () => {
  it('converts headings, emphasis, links and lists with one space after the marker', async () => {
    expect(
      await md(
        '<h2>Plan</h2><p>Read <strong>this</strong> and <em>that</em> at <a href="https://x.io">x</a>.</p><ul><li>one</li><li>two</li></ul><ol start="3"><li>three</li><li>four</li></ol>',
      ),
    ).toBe(
      '## Plan\n\nRead **this** and *that* at [x](https://x.io).\n\n- one\n- two\n\n3. three\n4. four',
    );
  });

  it('indents nested list items under their parent marker', async () => {
    expect(await md('<ol><li>a<ul><li>b</li></ul></li><li>c</li></ol>')).toBe('1. a\n   - b\n2. c');
    expect(await md('<ul><li>a<ul><li>b</li></ul></li></ul>', { bullet: '*' })).toBe('* a\n  * b');
  });

  it('honours heading and code block styles', async () => {
    expect(await md('<h1>Big</h1><h3>Small</h3>', { headingStyle: 'setext' })).toBe(
      'Big\n===\n\n### Small',
    );
    expect(await md('<pre><code>x = 1</code></pre>')).toBe('```\nx = 1\n```');
    expect(await md('<pre><code>x = 1</code></pre>', { codeBlock: 'indented' })).toBe('    x = 1');
  });

  it('writes pipe tables with alignment, escaped pipes, spans and padded rows', async () => {
    const html =
      '<table><thead><tr><th>Name</th><th align="right">Qty</th><th align="center">Note</th></tr></thead>' +
      '<tbody><tr><td rowspan="2">a|b</td><td align="right">2</td><td>x</td></tr><tr><td>3</td></tr>' +
      '<tr><td colspan="2"><b>wide</b></td></tr></tbody></table>';
    expect(await md(html)).toBe(
      '| Name | Qty | Note |\n| --- | ---: | :---: |\n| a\\|b | 2 | x |\n|  | 3 |  |\n| **wide** |  |  |',
    );
  });

  it('keeps tables as HTML and strikethrough as text without GFM', async () => {
    const out = await md('<table><tr><td>1</td></tr></table><p><del>gone</del></p>', {
      gfm: false,
    });
    expect(out).toContain('<table>');
    expect(out).toContain('gone');
    expect(out).not.toContain('~~');
    expect(await md('<p><s>old</s> new</p>')).toBe('~~old~~ new');
  });

  it('keeps or drops images and counts the ones left on the copying computer', async () => {
    const html =
      '<p><img src="https://e.x/a.png" alt="A [b]" title="T"></p><p><img src="file:///C:/clip.png" alt=""><img src="my pic.png" alt="s"></p>';
    const kept = await htmlToMarkdown(html, base);
    expect(kept.markdown).toBe('![A \\[b\\]](https://e.x/a.png "T")\n\n![s](<my pic.png>)');
    expect(kept.images).toBe(2);
    expect(kept.localImages).toBe(1);
    const dropped = await htmlToMarkdown(html, { ...base, images: 'drop' });
    expect(dropped.markdown).toBe('');
    expect(dropped.images).toBe(0);
  });

  it('counts an image inside a table once', async () => {
    const result = await htmlToMarkdown(
      '<table><tr><th>x</th></tr><tr><td><img src="i.png" alt="i"></td></tr></table>',
      base,
    );
    expect(result.images).toBe(1);
    expect(result.markdown).toBe('| x |\n| --- |\n| ![i](i.png) |');
  });

  it('removes scripts, handlers and forms and reports them', async () => {
    const result = await htmlToMarkdown(
      '<p onclick="x()">Hi</p><script>alert(1)</script><form><input></form>',
      { ...base, tidy: false },
    );
    expect(result.markdown).toBe('Hi');
    expect(result.removed).toBeGreaterThan(0);
    expect(result.markdown).not.toContain('alert');
  });

  it('keeps Unicode and escapes Markdown characters in text', async () => {
    expect(await md('<p>Ça coûte 5 € — 東京 🍣 *not bold* # no heading</p>')).toBe(
      'Ça coûte 5 € — 東京 🍣 \\*not bold\\* # no heading',
    );
  });

  it('returns nothing for empty or blank input', async () => {
    expect(await md('')).toBe('');
    expect(await md('   \n ')).toBe('');
    expect(await md('<p>&nbsp;</p>')).toBe('');
  });

  it('converts a large document', async () => {
    const big = Array.from({ length: 4000 }, (_, i) => `<p>Paragraph ${i}</p>`).join('');
    const out = await md(big);
    expect(out.split('\n\n')).toHaveLength(4000);
    expect(out.endsWith('Paragraph 3999')).toBe(true);
  });

  it('converts tables nested in tables, as in HTML e-mails, in linear time', async () => {
    let nested = 'inner';
    for (let i = 0; i < 16; i += 1) nested = `<table><tr><td>${nested}</td></tr></table>`;
    const start = performance.now();
    const out = await md(nested);
    expect(performance.now() - start).toBeLessThan(3000);
    expect(out).toContain('inner');
    expect(
      await md('<table><tr><td><table><tr><td>a</td><td>b</td></tr></table></td></tr></table>'),
    ).toBe('| \\| a \\| b \\|<br>\\| --- \\| --- \\| |\n| --- |');
  });

  it('refuses nesting deeper than the limit with a message', async () => {
    const deep = '<div>'.repeat(MAX_DEPTH + 1) + 'x' + '</div>'.repeat(MAX_DEPTH + 1);
    await expect(md(deep)).rejects.toThrow(s.tooDeep);
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(htmlToMarkdown('<p>x</p>', base, controller.signal)).rejects.toThrow();
  });
});

describe('nestingDepth', () => {
  it('counts nesting and ignores void and optional-end elements', () => {
    expect(nestingDepth('<div><section><p>x</div>')).toBe(2);
    expect(nestingDepth('<ul>' + '<li>a'.repeat(5000) + '</ul>')).toBe(1);
    expect(nestingDepth('<br/><img src=x><hr>')).toBe(0);
  });

  it('stays fast on tags that never close', () => {
    const start = performance.now();
    nestingDepth('<a'.repeat(200_000));
    expect(performance.now() - start).toBeLessThan(1500);
  });
});

describe('tidyPastedHtml', () => {
  it('turns Google Docs styled spans into emphasis and unwraps its wrapper', async () => {
    const docs =
      '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr"><span style="font-weight:700;">Bold</span><span style="font-weight:400;"> and </span><span style="font-style:italic;">italic</span> <span style="text-decoration:line-through;">old</span></p></b><br class="Apple-interchange-newline">';
    const result = await htmlToMarkdown(docs, base);
    expect(result.markdown).toBe('**Bold** and *italic* ~~old~~');
    // The styles it read are not reported as content taken out.
    expect(result.removed).toBe(0);
  });

  it('does not bold a heading twice or emphasise blank spans', async () => {
    expect(
      await md(
        '<h1><span style="font-weight:700">Title</span></h1><p><span style="font-weight:bold"> </span>x</p>',
      ),
    ).toBe('# Title\n\nx');
  });

  it('rebuilds Word list paragraphs as nested lists', async () => {
    const word =
      '<!--[if gte mso 9]><xml><o:OfficeDocumentSettings></o:OfficeDocumentSettings></xml><![endif]-->' +
      '<p class="MsoTitle">Report<o:p></o:p></p>' +
      '<p class="MsoListParagraphCxSpFirst" style="text-indent:-18pt;mso-list:l0 level1 lfo1"><![if !supportLists]><span style="font-family:Symbol;mso-list:Ignore">·<span style="font:7pt">&nbsp;&nbsp;</span></span><![endif]>First<o:p></o:p></p>' +
      '<p class="MsoListParagraphCxSpMiddle" style="mso-list:l0 level2 lfo1"><span style="mso-list:Ignore">1.<span>&nbsp;</span></span>Inner one</p>' +
      '<p class="MsoListParagraphCxSpMiddle" style="mso-list:l0 level2 lfo1"><span style="mso-list:Ignore">2.<span>&nbsp;</span></span>Inner two</p>' +
      '<p class="MsoListParagraphCxSpLast" style="mso-list:l0 level1 lfo1"><span style="mso-list:Ignore">·<span>&nbsp;</span></span>Second</p>' +
      '<p class="MsoNormal">After&nbsp;the list<o:p>&nbsp;</o:p></p>';
    expect(await md(word)).toBe(
      '# Report\n\n- First\n  1. Inner one\n  2. Inner two\n- Second\n\nAfter the list',
    );
  });

  it('starts a new list when the marker type changes at the same level', async () => {
    const word =
      '<p style="mso-list:l0 level1 lfo1"><span style="mso-list:Ignore">a)</span>A</p>' +
      '<p style="mso-list:l1 level1 lfo2"><span style="mso-list:Ignore">o</span>B</p>';
    expect(await md(word)).toBe('1. A\n\n- B');
  });

  it('unwraps Word smart tags and anchors without an address', () => {
    expect(
      tidyPastedHtml(
        '<p><a name="_Toc1">Seattle</a> <st1:city><st1:place>Paris</st1:place></st1:city></p>',
      ),
    ).toBe('<p>Seattle Paris</p>');
  });

  it('keeps non-breaking spaces inside code', () => {
    expect(tidyPastedHtml('<p>a&nbsp;b</p><pre>c&nbsp;d</pre>')).toBe(
      '<p>a b</p><pre>c&nbsp;d</pre>',
    );
  });

  it('leaves tidy off when asked', async () => {
    expect(await md('<p><span style="font-weight:700">x</span></p>', { tidy: false })).toBe('x');
  });
});

describe('unwrapRedirect', () => {
  it('follows Google redirect links to their target only', () => {
    expect(unwrapRedirect('https://www.google.com/url?q=https://a.io/x%3Fy%3D1&sa=D')).toBe(
      'https://a.io/x?y=1',
    );
    expect(unwrapRedirect('https://www.google.com/url?q=javascript:alert(1)')).toBe(
      'https://www.google.com/url?q=javascript:alert(1)',
    );
    expect(unwrapRedirect('https://example.com/url?q=https://a.io')).toBe(
      'https://example.com/url?q=https://a.io',
    );
  });
});
