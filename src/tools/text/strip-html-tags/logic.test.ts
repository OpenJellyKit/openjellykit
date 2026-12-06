// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { ToolError } from '@/lib/errors';
import { GROWTH_TIMEOUT, measureGrowth } from '@/lib/growth';
import { parseWithDomParser, stripHtml } from './logic';
import type { Options } from './options';
import { s } from './strings';

const BREAKS: Options = { keepBreaks: true, keepLinks: false };
const strip = (html: string, options: Partial<Options> = {}) =>
  stripHtml(html, { ...BREAKS, ...options });

describe('stripHtml', () => {
  it('returns the text of simple markup with entities decoded', () => {
    expect(strip('<b>Fish</b> &amp; <i>chips</i> &lt;3 &eacute;t&eacute;')).toBe(
      'Fish & chips <3 été',
    );
  });

  it('separates paragraphs with a blank line and blocks with a line break', () => {
    expect(strip('<h1>Title</h1><p>One</p><p>Two<br>three</p><div>a</div><div>b</div>')).toBe(
      'Title\n\nOne\n\nTwo\nthree\n\na\nb',
    );
  });

  it('collapses source white space like a browser does', () => {
    expect(strip('<p>\n   lots   of\n\tspace  </p>\n\n<p> here </p>')).toBe(
      'lots of space\n\nhere',
    );
    expect(strip('a<span> b </span>c')).toBe('a b c');
  });

  it('keeps preformatted text exactly', () => {
    expect(strip('<p>Code:</p><pre>  if (x) {\n    y();\n  }</pre>')).toBe(
      'Code:\n\n  if (x) {\n    y();\n  }',
    );
  });

  it('drops scripts, styles, comments and the head', () => {
    expect(
      strip(
        '<html><head><title>T</title><style>p{}</style></head><body><!-- note --><script>alert(1)</script><p>Shown</p><template>no</template></body></html>',
      ),
    ).toBe('Shown');
  });

  it('marks list items and numbers ordered lists from their start', () => {
    expect(
      strip('<ul><li>apple</li><li> pear</li></ul><ol start="3"><li>c</li><li>d</li></ol>'),
    ).toBe('- apple\n- pear\n\n3. c\n4. d');
  });

  it('puts table cells on one line separated by tabs', () => {
    expect(strip('<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>')).toBe(
      'A\tB\n1\t2',
    );
  });

  it('gives one line of text when breaks are not kept', () => {
    expect(
      strip(
        '<h1>Title</h1><p>One<br>two</p><ul><li>x</li></ul><table><tr><td>1</td><td>2</td></tr></table>',
        {
          keepBreaks: false,
        },
      ),
    ).toBe('Title One two x 1 2');
  });

  it('shows link addresses when asked, but not unsafe or repeated ones', () => {
    const html =
      '<a href="https://example.com/a">Read more</a>, <a href="https://x.org">https://x.org</a>, <a href="#top">top</a>, <a href="javascript:void(0)">js</a>';
    expect(strip(html)).toBe('Read more, https://x.org, top, js');
    expect(strip(html, { keepLinks: true })).toBe(
      'Read more (https://example.com/a), https://x.org, top, js',
    );
  });

  it('never runs scripts or event handlers', () => {
    const spy = vi.fn();
    (globalThis as unknown as { hit: () => void }).hit = spy;
    strip('<img src=x onerror="hit()"><script>hit()</script><svg onload="hit()"></svg>text');
    expect(spy).not.toHaveBeenCalled();
  });

  it('handles Unicode, emoji and right-to-left text', () => {
    expect(strip('<p>日本語</p><p>👩‍👩‍👧 שלום</p>')).toBe('日本語\n\n👩‍👩‍👧 שלום');
  });

  it('gives nothing for empty input or input with no text', () => {
    expect(strip('')).toBe('');
    expect(strip('   \n')).toBe('');
    expect(strip('<div><br><img src="x"></div>')).toBe('');
  });

  it('treats text with no tags as plain text', () => {
    expect(strip('just  words\nhere')).toBe('just words here');
  });

  it('survives very deep nesting and broken markup', () => {
    const deep = '<div>'.repeat(5000) + 'deep' + '</div>'.repeat(5000);
    expect(strip(deep)).toBe('deep');
    expect(strip('<p>unclosed <b>bold <i>both')).toBe('unclosed bold both');
  });

  it('copes with a large document', () => {
    const html = '<p>Paragraph <b>text</b> here.</p>'.repeat(20_000);
    const text = strip(html);
    expect(text.split('\n\n')).toHaveLength(20_000);
  });

  it('says so when the browser cannot parse HTML', () => {
    const original = globalThis.DOMParser;
    // @ts-expect-error simulating a browser without DOMParser
    delete globalThis.DOMParser;
    try {
      expect(() => parseWithDomParser('<p>x</p>')).toThrow(new ToolError(s.noParser));
    } finally {
      globalThis.DOMParser = original;
    }
  });
});

describe('review probes', () => {
  it('never runs scripts or event handlers', () => {
    const spy = vi.fn();
    (globalThis as unknown as { probeHook: () => void }).probeHook = spy;
    expect(strip('<img src=x onerror="probeHook()"><script>probeHook()</script><p>ok</p>')).toBe(
      'ok',
    );
    expect(spy).not.toHaveBeenCalled();
  });
  it('drops javascript links even with keepLinks', () => {
    expect(strip('<a href=" JavaScript:alert(1)">x</a>', { keepLinks: true })).toBe('x');
    expect(strip('<a href="https://e.example/a">site</a>', { keepLinks: true })).toBe(
      'site (https://e.example/a)',
    );
  });
  it(
    'keeps link addresses on a page with many links in linear time',
    () => {
      const page = (links: number) => {
        const html = '<p><a href="https://x.example">link</a> text</p>'.repeat(links);
        return { html, doc: parseWithDomParser(html) };
      };
      const strip = ({ html, doc }: ReturnType<typeof page>) =>
        stripHtml(html, { keepBreaks: true, keepLinks: true }, () => doc);
      const text = strip(page(2_000));
      expect(text.split('\n\n')).toHaveLength(2_000);
      expect(text.startsWith('link (https://x.example) text')).toBe(true);
      // Four times the links should take about four times as long; reading back a += string made
      // it sixteen. The page is parsed outside the timing: only the walk over it is measured.
      const growth = measureGrowth(page, strip, { start: 250, max: 8_000 });
      expect(growth.ok, growth.detail).toBe(true);
    },
    GROWTH_TIMEOUT,
  );
  it('numbers ordered lists from their start', () => {
    expect(strip('<ol start="3"><li>a</li><li>b</li></ol>')).toBe('3. a\n4. b');
  });
  it('keeps Unicode and non-breaking spaces', () => {
    expect(strip('<p>日本&nbsp;語 😀</p>')).toBe('日本 語 😀');
  });
  it('separates table cells', () => {
    expect(strip('<table><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>')).toBe(
      'a\tb\nc\td',
    );
    expect(strip('<table><tr><td>a</td><td>b</td></tr></table>', { keepBreaks: false })).toBe(
      'a b',
    );
  });
});
