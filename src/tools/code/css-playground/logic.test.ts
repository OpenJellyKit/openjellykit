import { describe, expect, it } from 'vitest';
import { GROWTH_TIMEOUT, measureGrowth } from '@/lib/growth';
import {
  buildDocument,
  checkCss,
  describeIssue,
  escapeStyleText,
  MAX_ISSUES,
  PREVIEW_POLICY,
  PREVIEW_WIDTHS,
} from './logic';
import { s } from './strings';

describe('checkCss', () => {
  it('reports nothing for an empty stylesheet', () => {
    expect(checkCss('')).toEqual({ lines: 0, blocks: 0, issues: [], issueCount: 0 });
  });

  it('counts lines and blocks of well-formed CSS', () => {
    const css = 'a { color: red; }\n@media (min-width: 40em) {\n  b { margin: 0 }\n}\n';
    expect(checkCss(css)).toEqual({ lines: 5, blocks: 3, issues: [], issueCount: 0 });
  });

  it('finds no problem in the sample stylesheet', () => {
    const result = checkCss(s.sampleCss);
    expect(result.issues).toEqual([]);
    expect(result.blocks).toBeGreaterThan(20);
  });

  it('reports a block that is never closed, on the line that opened it', () => {
    expect(checkCss('a { color: red; }\nb {\n  color: blue;\n').issues).toEqual([
      { kind: 'unclosedBlock', line: 2 },
    ]);
  });

  it('reports a stray closing brace on its own line', () => {
    expect(checkCss('a { color: red; }\n}\n').issues).toEqual([{ kind: 'strayClose', line: 2 }]);
  });

  it('reports an unclosed comment where it starts and stops looking after it', () => {
    const result = checkCss('a {}\n/* note\nb { color: red }\n');
    expect(result.issues).toEqual([{ kind: 'unclosedComment', line: 2 }]);
    expect(result.blocks).toBe(1);
  });

  it('ignores braces and quotes inside comments', () => {
    expect(checkCss('/* } { " \' */ a { }').issues).toEqual([]);
  });

  it('ignores braces and comment markers inside strings', () => {
    const css = 'a::before { content: "} /* {"; }\nb::after { content: \'{\' }';
    expect(checkCss(css)).toMatchObject({ blocks: 2, issues: [] });
  });

  it('reports a string broken by a line end and keeps counting lines', () => {
    const css = 'a { content: "open;\n}\nb {';
    expect(checkCss(css).issues).toEqual([
      { kind: 'unclosedString', line: 1 },
      { kind: 'unclosedBlock', line: 3 },
    ]);
  });

  it('reports a string left open at the end of the text', () => {
    expect(checkCss('a { content: "x }').issues).toEqual([
      { kind: 'unclosedString', line: 1 },
      { kind: 'unclosedBlock', line: 1 },
    ]);
  });

  it('continues a string over an escaped line end', () => {
    const css = 'a { content: "one\\\ntwo"; }\nb {';
    expect(checkCss(css)).toMatchObject({
      lines: 3,
      issues: [{ kind: 'unclosedBlock', line: 3 }],
    });
  });

  it('reads an unquoted url() as one token, braces and comment markers included', () => {
    expect(checkCss('a { background: url(img/*.png) }\nb {}').issues).toEqual([]);
    expect(checkCss('a { background: URL(a{.png) }').issues).toEqual([]);
    expect(checkCss('a { background: url(\n  a}.png\n) }\nb {').issues).toEqual([
      { kind: 'unclosedBlock', line: 4 },
    ]);
    // A quoted address is a string, and a longer name ending in url( is not url().
    expect(checkCss('a { background: url( "x}" ) }').issues).toEqual([]);
    expect(checkCss('a { b: my-url(x{) }').issues).toEqual([{ kind: 'unclosedBlock', line: 1 }]);
  });

  it('treats escaped quotes and braces as literal characters', () => {
    expect(checkCss('a::before { content: "say \\"hi\\"" }').issues).toEqual([]);
    expect(checkCss('.a\\{b { color: red }').issues).toEqual([]);
  });

  it('counts CR LF, lone CR and form feed as line ends', () => {
    expect(checkCss('a {}\r\nb {}\rc {}\fd {').issues).toEqual([
      { kind: 'unclosedBlock', line: 4 },
    ]);
  });

  it('is not confused by Unicode, emoji and astral characters', () => {
    const css = '.título::after { content: "😀 𝒳 日本" }\n.ß { }\n}';
    expect(checkCss(css)).toMatchObject({
      blocks: 2,
      issues: [{ kind: 'strayClose', line: 3 }],
    });
  });

  it('lists issues in line order and stops at the cap while counting them all', () => {
    const css = '}\n'.repeat(MAX_ISSUES + 25) + 'a {';
    const result = checkCss(css);
    expect(result.issueCount).toBe(MAX_ISSUES + 26);
    expect(result.issues).toHaveLength(MAX_ISSUES);
    expect(result.issues[0]).toEqual({ kind: 'strayClose', line: 1 });
  });

  it(
    'handles a large stylesheet in time that grows with its length',
    () => {
      const css = (rules: number) =>
        '.rule-x { color: red; background: url("a{b}.png"); }\n'.repeat(rules);
      const growth = measureGrowth(css, checkCss, { start: 50, max: 50_000 });
      expect(growth.ok, growth.detail).toBe(true);
      const result = checkCss(css(50_000));
      expect(result).toMatchObject({ lines: 50_001, blocks: 50_000, issueCount: 0 });
    },
    GROWTH_TIMEOUT,
  );

  it('copes with deeply nested blocks without recursion', () => {
    const css = 'a {'.repeat(100_000) + '}'.repeat(100_000);
    expect(checkCss(css)).toMatchObject({ blocks: 100_000, issueCount: 0 });
  });
});

describe('describeIssue', () => {
  it('words every kind of issue with its line', () => {
    expect(describeIssue({ kind: 'unclosedComment', line: 4 })).toBe(
      'Line 4: a comment starts here and is never closed.',
    );
    expect(describeIssue({ kind: 'unclosedString', line: 2 })).toBe(
      'Line 2: a quoted string is not closed on its line.',
    );
    expect(describeIssue({ kind: 'unclosedBlock', line: 9 })).toBe(
      'Line 9: a “{” opened here has no matching “}”.',
    );
    expect(describeIssue({ kind: 'strayClose', line: 1 })).toBe(
      'Line 1: a “}” here has no “{” to close.',
    );
  });
});

describe('escapeStyleText', () => {
  it('leaves ordinary CSS untouched', () => {
    const css = 'a > b { content: "<em>" }';
    expect(escapeStyleText(css)).toBe(css);
  });

  it('escapes every closing style tag, whatever its case', () => {
    const out = escapeStyleText('a{content:"</style><script>x</script>"} b{content:"</STYLE "}');
    expect(out).not.toMatch(/<\/style/i);
    expect(out).toBe('a{content:"<\\/style><script>x</script>"} b{content:"<\\/STYLE "}');
  });

  it('handles empty text', () => {
    expect(escapeStyleText('')).toBe('');
  });
});

describe('buildDocument', () => {
  it('places the CSS and the chosen sample page in a complete document', () => {
    const html = buildDocument('cards', 'h1 { color: red }', false);
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('<style>\nh1 { color: red }\n</style>');
    expect(html).toContain(s.sampleCards);
    expect(html).not.toContain(s.sampleArticle);
  });

  it('uses each sample page for its option', () => {
    expect(buildDocument('article', '', false)).toContain(s.sampleArticle);
    expect(buildDocument('form', '', false)).toContain(s.sampleForm);
  });

  it('blocks every request in the preview, and only there', () => {
    const preview = buildDocument('article', '', true);
    expect(preview).toContain(`content="${PREVIEW_POLICY}"`);
    expect(PREVIEW_POLICY).toContain("default-src 'none'");
    // Scripts fall back to default-src 'none'; nothing may loosen that.
    expect(PREVIEW_POLICY).not.toMatch(/script-src|unsafe-eval|https?:|\*/);
    expect(PREVIEW_POLICY).toContain("form-action 'none'");
    // The policy must come before the style it governs.
    expect(preview.indexOf('Content-Security-Policy')).toBeLessThan(preview.indexOf('<style>'));
    expect(buildDocument('article', '', false)).not.toContain('Content-Security-Policy');
  });

  it('cannot be broken out of by the CSS', () => {
    const html = buildDocument('form', '</style><img src=x onerror=alert(1)>', true);
    expect(html.match(/<\/style/gi)).toHaveLength(1);
    expect(html.match(/<style>/g)).toHaveLength(1);
  });

  it('keeps Unicode in the CSS as written', () => {
    expect(buildDocument('article', 'p::after { content: "→ 😀 日本" }', true)).toContain(
      'p::after { content: "→ 😀 日本" }',
    );
  });
});

describe('PREVIEW_WIDTHS', () => {
  it('maps each width option to a frame width', () => {
    expect(PREVIEW_WIDTHS).toEqual({ fill: null, tablet: 768, phone: 375 });
  });
});

describe('sample pages', () => {
  it('label every form control', () => {
    const ids = [...s.sampleForm.matchAll(/<(?:input|select|textarea)[^>]*\sid="([^"]+)"/g)].map(
      (match) => match[1],
    );
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(s.sampleForm).toContain(`<label for="${id}">`);
  });

  it('contain no script and no external address', () => {
    for (const body of [s.sampleArticle, s.sampleForm, s.sampleCards, s.sampleCss]) {
      expect(body).not.toMatch(/<script|javascript:|https?:\/\/|url\(/i);
    }
  });
});
