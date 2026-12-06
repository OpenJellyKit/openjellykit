import { describe, expect, it } from 'vitest';
import { alternatives, escapeLiteral, escapeRegex } from './logic';
import type { Options } from './options';
import { s } from './strings';

const js: Options = { flavor: 'js', form: 'pattern', perLine: false };
const other: Options = { flavor: 'other', form: 'pattern', perLine: false };

/** True when the escaped pattern matches exactly the original text and nothing more. */
function matchesExactly(pattern: string, text: string, flags = ''): boolean {
  return new RegExp(`^(?:${pattern})$`, flags).test(text);
}

describe('JavaScript', () => {
  it('escapes the sample', () => {
    expect(escapeRegex(s.sample, js)).toBe(
      String.raw`Total \(incl\. VAT\): \$1,299\.00 \[approx\.\] \*final\*\?`,
    );
  });

  it('escapes every syntax character and the slash, and nothing else', () => {
    expect(escapeLiteral('\\^$.*+?()[]{}|/', 'js')).toBe(
      String.raw`\\\^\$\.\*\+\?\(\)\[\]\{\}\|\/`,
    );
    expect(escapeLiteral('-#,:=!<>&~ `"\'_', 'js')).toBe('-#,:=!<>&~ `"\'_');
  });

  it('writes control characters and line separators as escapes', () => {
    expect(escapeLiteral('a\nb\r\tc\f\v\0\x7f', 'js')).toBe(String.raw`a\nb\r\tc\f\x0B\x00\x7F`);
    expect(escapeLiteral('\u2028\u2029', 'js')).toBe(String.raw`\u2028\u2029`);
  });

  it('produces patterns that match the text literally, with and without the u flag', () => {
    const texts = [
      s.sample,
      '(?<name>x)\\1',
      'a.b*c+d?e^f$g|h/i[j]k{1,2}l',
      'Ünïcödé 😀 日本語 \u2028 tab\tnew\nline',
      ' ',
      '\\',
    ];
    for (const text of texts) {
      const pattern = escapeLiteral(text, 'js');
      expect(matchesExactly(pattern, text), text).toBe(true);
      expect(matchesExactly(pattern, text, 'u'), text).toBe(true);
      expect(matchesExactly(pattern, text, 'v'), text).toBe(true);
      expect(matchesExactly(pattern, `${text}x`), text).toBe(false);
    }
  });

  it('matches random printable ASCII literally', () => {
    let seed = 3;
    for (let round = 0; round < 300; round += 1) {
      let text = '';
      for (let i = 0; i < 10; i += 1) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        text += String.fromCharCode(32 + (seed % 95));
      }
      expect(matchesExactly(escapeLiteral(text, 'js'), text, 'u'), text).toBe(true);
    }
  });

  it('writes a regex literal or a string for new RegExp', () => {
    expect(escapeRegex('a/b.c', { ...js, form: 'literal' })).toBe(String.raw`/a\/b\.c/`);
    expect(escapeRegex('', { ...js, form: 'literal' })).toBe('/(?:)/');
    const asString = escapeRegex('say "hi". \\ ok', { ...js, form: 'string' });
    expect(asString).toBe(String.raw`"say \"hi\"\\. \\\\ ok"`);
    expect(new RegExp(JSON.parse(asString) as string).test('say "hi". \\ ok')).toBe(true);
    // The literal form is valid source code that evaluates to a working regex.
    const literal = escapeRegex('x/\u2028y', { ...js, form: 'literal' });
    const [, body] = /^\/(.*)\/$/s.exec(literal) ?? [];
    expect(body).not.toMatch(/[\n\r\u2028\u2029]/);
    expect(new RegExp(body ?? '').test('x/\u2028y')).toBe(true);
  });

  it('leaves empty text empty', () => {
    expect(escapeRegex('', js)).toBe('');
    expect(escapeRegex('', { ...js, form: 'string' })).toBe('""');
  });
});

describe('other engines', () => {
  it('escapes every ASCII punctuation character except the underscore', () => {
    expect(escapeLiteral('!"#$%&\'()*+,-./:;<=>?@[\\]^`{|}~_', 'other')).toBe(
      String.raw`\!\"\#\$\%\&\'\(\)\*\+\,\-\.\/\:\;\<\=\>\?\@\[\\\]\^\`\{\|\}\~_`,
    );
  });

  it('leaves letters, digits, spaces and non-ASCII alone, so no escape becomes a class', () => {
    expect(escapeLiteral('Ab9 é 😀 \u2028', 'other')).toBe('Ab9 é 😀 \u2028');
    expect(escapeLiteral('a\tb\x0b', 'other')).toBe(String.raw`a\tb\x0B`);
  });

  it('still reads correctly as a JavaScript pattern without the u flag', () => {
    const text = 'price (USD): $4.99? #tag -x';
    expect(matchesExactly(escapeLiteral(text, 'other'), text)).toBe(true);
  });

  it('ignores the form option', () => {
    expect(escapeRegex('a.b', { ...other, form: 'literal' })).toBe(String.raw`a\.b`);
  });
});

describe('each line as an alternative', () => {
  it('builds a group of distinct lines, longest first', () => {
    expect(alternatives('cat\ncategory\n\ncat\nc.t\r\ndog', 'js')).toBe(
      String.raw`(?:category|cat|c\.t|dog)`,
    );
    expect(escapeRegex('a\nb', { ...js, perLine: true, form: 'literal' })).toBe('/(?:a|b)/');
  });

  it('matches each line and the longest one fully', () => {
    const pattern = alternatives('cat\ncategory', 'js');
    expect(new RegExp(pattern).exec('categoryX')?.[0]).toBe('category');
    expect(matchesExactly(pattern, 'cat')).toBe(true);
    expect(matchesExactly(pattern, 'dog')).toBe(false);
  });

  it('counts length in characters, so emoji sort as one', () => {
    expect(alternatives('😀😀\nabc', 'js')).toBe('(?:abc|😀😀)');
  });

  it('gives nothing for blank input', () => {
    expect(alternatives('\n\n', 'js')).toBe('');
  });

  it('handles thousands of lines', () => {
    const lines = Array.from({ length: 20_000 }, (_, i) => `item.${i}`).join('\n');
    const pattern = alternatives(lines, 'js');
    expect(new RegExp(`^${pattern}$`).test('item.19999')).toBe(true);
  });
});
