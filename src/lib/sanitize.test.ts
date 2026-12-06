// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { sanitizeHtml } from './sanitize';

describe('sanitizeHtml', () => {
  it('removes scripts and event handlers but keeps safe markup', async () => {
    const clean = await sanitizeHtml(
      '<p onclick="steal()">Hello <strong>there</strong><script>alert(1)</script></p>',
    );
    expect(clean).toBe('<p>Hello <strong>there</strong></p>');
  });

  it('neutralises javascript: links and hardens real ones', async () => {
    expect(await sanitizeHtml('<a href="javascript:alert(1)">x</a>')).not.toContain('javascript:');
    const link = await sanitizeHtml('<a href="https://example.com/page">x</a>');
    expect(link).toContain('rel="noopener noreferrer nofollow"');
    expect(link).toContain('target="_blank"');
  });

  it('drops forms, frames, embedded objects and inline styles', async () => {
    const clean = await sanitizeHtml(
      '<form action="https://evil.example"><input name="q"></form><iframe src="https://evil.example"></iframe>' +
        '<object data="x"></object><p style="background:url(https://evil.example/t.gif)">text</p><style>p{color:red}</style>',
    );
    expect(clean).not.toMatch(/<form|<input|<iframe|<object|<style|style=/);
    expect(clean).toContain('<p>text</p>');
  });

  it('removes image attributes that could load several remote sources', async () => {
    const clean = await sanitizeHtml(
      '<img src="data:image/png;base64,AAAA" srcset="https://a.example/1x.png 1x" onerror="x()">',
    );
    expect(clean).not.toMatch(/srcset|onerror/);
  });

  it('keeps SVG drawing elements in the svg profile and still removes scripts', async () => {
    const clean = await sanitizeHtml(
      '<svg viewBox="0 0 10 10"><rect width="10" height="10" fill="red"/><script>alert(1)</script></svg>',
      'svg',
    );
    expect(clean).toContain('<rect');
    expect(clean).not.toContain('script');
  });

  it('hardens links inside SVG, including xlink:href', async () => {
    for (const attribute of ['href', 'xlink:href']) {
      const clean = await sanitizeHtml(
        `<svg xmlns:xlink="http://www.w3.org/1999/xlink"><a ${attribute}="https://x.example/"><text>hi</text></a></svg>`,
        'svg',
      );
      expect(clean).toContain('target="_blank"');
      expect(clean).toContain('rel="noopener noreferrer nofollow"');
    }
  });

  it('returns an empty string for empty input', async () => {
    expect(await sanitizeHtml('')).toBe('');
  });
});
