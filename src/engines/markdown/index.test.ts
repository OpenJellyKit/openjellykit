// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { GROWTH_TIMEOUT, measureGrowth } from '@/lib/growth';
import {
  cleanHtml,
  cleanHtmlSource,
  escapeHtml,
  firstHeading,
  htmlDocument,
  markdownToCleanHtml,
  renderMarkdown,
} from '.';

const gfm = { gfm: true, breaks: false };

describe('renderMarkdown', () => {
  it('renders headings, emphasis, links and code', async () => {
    expect(await renderMarkdown('# Title\n\nSome *em* and **strong** with `code`.', gfm)).toBe(
      '<h1>Title</h1>\n<p>Some <em>em</em> and <strong>strong</strong> with <code>code</code>.</p>\n',
    );
  });

  it('renders GFM tables and strikethrough', async () => {
    const html = await renderMarkdown('| a | b |\n|---|--:|\n| 1 | 2 |\n\n~~gone~~', gfm);
    expect(html).toContain('<table>');
    expect(html).toContain('<th>a</th>');
    expect(html).toContain('<td align="right">2</td>');
    expect(html).toContain('<del>gone</del>');
  });

  it('shows task list items as labelled symbols, not form controls', async () => {
    const html = await renderMarkdown('- [x] shipped\n- [ ] tested', gfm);
    expect(html).toContain('<span role="img" aria-label="Done">☑</span> shipped');
    expect(html).toContain('<span role="img" aria-label="Not done">☐</span> tested');
    expect(html).not.toContain('<input');
  });

  it('leaves tables and tasks alone without GFM', async () => {
    const html = await renderMarkdown('| a |\n|---|\n| 1 |\n\n- [x] done', {
      gfm: false,
      breaks: false,
    });
    expect(html).not.toContain('<table>');
    expect(html).not.toContain('☑');
  });

  it('turns single line breaks into <br> when asked', async () => {
    expect(await renderMarkdown('one\ntwo', { gfm: true, breaks: true })).toBe(
      '<p>one<br>two</p>\n',
    );
    expect(await renderMarkdown('one\ntwo', gfm)).toBe('<p>one\ntwo</p>\n');
  });

  it('handles Unicode and empty input', async () => {
    expect(await renderMarkdown('## Café 東京 😀', gfm)).toBe('<h2>Café 東京 😀</h2>\n');
    expect(await renderMarkdown('', gfm)).toBe('');
  });

  it('renders moderate nesting', async () => {
    expect(await renderMarkdown('>'.repeat(50) + ' deep', gfm)).toContain('deep');
  });

  it('reports nesting too deep to render instead of crashing', async () => {
    await expect(renderMarkdown('>'.repeat(20_000) + ' deep', gfm)).rejects.toThrow(
      'This Markdown is nested too deeply to render',
    );
  });
});

describe('cleanHtmlSource', () => {
  it('removes scripts, handlers, styles, forms and frames', async () => {
    const clean = await cleanHtmlSource(
      '<p onclick="x()">Hi<script>alert(1)</script></p><img src=x onerror=alert(1)><style>p{}</style>' +
        '<form><input></form><iframe src="https://example.com"></iframe><a href="javascript:alert(1)">x</a>',
    );
    expect(clean).toBe('<p>Hi</p><img src="x"><a>x</a>');
  });

  it('counts what it removed', async () => {
    expect(await cleanHtml('<p onclick="x()">a</p><script>b</script>')).toEqual({
      html: '<p>a</p>',
      removed: 2,
    });
    expect(await cleanHtml('<p>fine</p>')).toEqual({ html: '<p>fine</p>', removed: 0 });
  });

  it('keeps links as they were written', async () => {
    expect(await cleanHtmlSource('<a href="https://example.com" title="t">x</a>')).toBe(
      '<a href="https://example.com" title="t">x</a>',
    );
  });

  it('cleans raw HTML inside Markdown', async () => {
    expect(
      await markdownToCleanHtml('Hello <b onmouseover="x()">bold</b><script>x</script>', gfm),
    ).toBe('<p>Hello <b>bold</b></p>\n');
  });

  it('keeps the task symbols and their names', async () => {
    expect(await markdownToCleanHtml('- [x] a', gfm)).toContain(
      '<span role="img" aria-label="Done">☑</span>',
    );
  });
});

describe('firstHeading', () => {
  it('finds an ATX heading and strips inline marks', () => {
    expect(firstHeading('intro\n\n## The *big* [launch](https://x.y) ##\n# Later')).toBe(
      'The big launch',
    );
  });
  it('finds a setext heading when it comes first', () => {
    expect(firstHeading('Report\n======\n\n# Other')).toBe('Report');
  });
  it('gives nothing when there is no heading', () => {
    expect(firstHeading('just text\n#hashtag')).toBe('');
    expect(firstHeading('')).toBe('');
  });
  it('keeps a # that is part of the title and drops only a spaced closing run', () => {
    expect(firstHeading('# Learning C#')).toBe('Learning C#');
    expect(firstHeading('## Notes ##   ')).toBe('Notes');
    expect(firstHeading('# Title \t#')).toBe('Title');
  });
  it(
    'takes time in proportion to a long heading full of spaces or brackets',
    () => {
      expect(firstHeading(`# a${' '.repeat(200_000)}x`)).toBe(`a${' '.repeat(200_000)}x`);
      expect(firstHeading(`# ${'['.repeat(200_000)}`)).toBe('['.repeat(200_000));
      expect(firstHeading(`# [a](${'('.repeat(200_000)}`)).toHaveLength(200_004);
      for (const heading of [
        (size: number) => `# a${' '.repeat(size)}x`,
        (size: number) => `# ${'['.repeat(size)}`,
        (size: number) => `# [a](${'('.repeat(size)}`,
      ]) {
        const growth = measureGrowth(heading, firstHeading, { start: 2_000, max: 200_000 });
        expect(growth.ok, `${heading(3)}: ${growth.detail}`).toBe(true);
      }
    },
    GROWTH_TIMEOUT,
  );
});

describe('htmlDocument', () => {
  it('wraps a fragment and escapes the title', () => {
    const page = htmlDocument('<p>x</p>', 'A <b> & "c"');
    expect(page.startsWith('<!doctype html>\n<html>')).toBe(true);
    expect(page).toContain('<title>A &lt;b&gt; &amp; &quot;c&quot;</title>');
    expect(page).toContain('<body>\n<p>x</p>\n</body>');
  });
  it('falls back to a generic title', () => {
    expect(htmlDocument('', '  ')).toContain('<title>Document</title>');
  });
  it('escapes all five special characters', () => {
    expect(escapeHtml(`<a href='x'>&"`)).toBe('&lt;a href=&#39;x&#39;&gt;&amp;&quot;');
  });
});
