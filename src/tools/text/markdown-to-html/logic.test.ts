// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { convertMarkdown } from './logic';
import { s } from './strings';

const base = { gfm: true, breaks: false, output: 'fragment' } as const;

describe('convertMarkdown', () => {
  it('converts Markdown to an HTML fragment', async () => {
    const result = await convertMarkdown('# Hi\n\nA [link](https://example.com).', base);
    expect(result.output).toBe('<h1>Hi</h1>\n<p>A <a href="https://example.com">link</a>.</p>\n');
    expect(result.notice).toEqual({ tone: 'ok', text: 'Converted to 61 B of HTML.' });
  });

  it('converts the sample with its table, tasks and code block', async () => {
    const { output, notice } = await convertMarkdown(s.sample, base);
    expect(output).toContain('<h1>Release notes</h1>');
    expect(output).toContain('<td align="right">$180</td>');
    expect(output).toContain('aria-label="Done">☑</span> Dark theme');
    expect(output).toContain(
      '<code class="language-js">const client = createClient({ retries: 3 });',
    );
    expect(notice.tone).toBe('ok');
  });

  it('wraps a full page titled after the first heading', async () => {
    const { output } = await convertMarkdown('Intro\n\n## Café & co\n\ntext', {
      ...base,
      output: 'document',
    });
    expect(output.startsWith('<!doctype html>')).toBe(true);
    expect(output).toContain('<title>Café &amp; co</title>');
    expect(output).toContain('<h2>Café &amp; co</h2>');
  });

  it('follows the GFM and line-break options', async () => {
    expect((await convertMarkdown('~~x~~', { ...base, gfm: false })).output).toBe('<p>~~x~~</p>\n');
    expect((await convertMarkdown('a\nb', { ...base, breaks: true })).output).toBe(
      '<p>a<br>b</p>\n',
    );
  });

  it('removes unsafe HTML and says so', async () => {
    const result = await convertMarkdown(
      'Hi <img src="x" onerror="alert(1)"> <script>alert(2)</script>',
      base,
    );
    expect(result.output).toBe('<p>Hi <img src="x"> </p>\n');
    expect(result.notice).toEqual({ tone: 'warn', text: s.removed });
  });

  it('escapes HTML characters in plain text and code', async () => {
    expect((await convertMarkdown('`<b>` and 1 < 2', base)).output).toBe(
      '<p><code>&lt;b&gt;</code> and 1 &lt; 2</p>\n',
    );
  });

  it('handles empty and very large input', async () => {
    expect((await convertMarkdown('', base)).output).toBe('');
    const big = '## Section\n\nSome **bold** text and a [link](https://example.com).\n\n'.repeat(
      5000,
    );
    const { output } = await convertMarkdown(big, base);
    expect(output.match(/<h2>/g)).toHaveLength(5000);
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(convertMarkdown('# x', base, controller.signal)).rejects.toThrow();
  });
});
