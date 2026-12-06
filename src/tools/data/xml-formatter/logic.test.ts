import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { transform } from './logic';
import type { Options } from './options';
import { s } from './strings';

const base: Options = { mode: 'pretty', indent: '2', keepComments: true };

describe('xml-formatter transform', () => {
  it('pretty prints with each indent choice', () => {
    const xml = '<a><b><c/></b></a>';
    expect(transform(xml, base).output).toBe('<a>\n  <b>\n    <c/>\n  </b>\n</a>\n');
    expect(transform(xml, { ...base, indent: '4' }).output).toBe(
      '<a>\n    <b>\n        <c/>\n    </b>\n</a>\n',
    );
    expect(transform(xml, { ...base, indent: 'tab' }).output).toBe(
      '<a>\n\t<b>\n\t\t<c/>\n\t</b>\n</a>\n',
    );
  });

  it('summarises what it did', () => {
    expect(transform('<a><b><c/></b></a>', base).summary).toBe(
      '3 elements laid out, nested 3 levels deep.',
    );
    const minified = transform('<a>\n  <b/>\n</a>', { ...base, mode: 'minify' });
    expect(minified.output).toBe('<a><b/></a>');
    expect(minified.summary).toBe('Minified from 15 characters to 11 characters.');
  });

  it('drops comments when asked', () => {
    expect(transform('<a><!-- note --><b/></a>', { ...base, keepComments: false }).output).toBe(
      '<a>\n  <b/>\n</a>\n',
    );
    expect(transform('<a><!-- note --><b/></a>', base).output).toBe(
      '<a>\n  <!-- note -->\n  <b/>\n</a>\n',
    );
  });

  it('formats the sample, and the result is stable when formatted again', () => {
    const once = transform(s.sample, base).output;
    expect(once).toContain(
      '  <book id="bk101" lang="en">\n    <title>Field Notes on Rivers</title>',
    );
    expect(once).toContain('<summary>A city <em>after</em> the first snow.</summary>');
    expect(transform(once, base).output).toBe(once);
  });

  it('keeps Unicode text and names', () => {
    expect(transform('<名前><ü>Ελληνικά 🎉</ü></名前>', base).output).toBe(
      '<名前>\n  <ü>Ελληνικά 🎉</ü>\n</名前>\n',
    );
  });

  it('refuses malformed XML with the problem and its place', () => {
    expect(() => transform('<a><b></a>', base)).toThrow(ToolError);
    expect(() => transform('<a>', base)).toThrow(
      'The element <a> opened on line 1 is never closed.',
    );
    expect(() => transform('just text', base)).toThrow('Text was found outside the root element.');
  });

  it('copes with a large document', () => {
    const big = `<rows>${'<row id="1"><v>x</v></row>'.repeat(30_000)}</rows>`;
    expect(transform(big, { ...base, mode: 'minify' }).output).toBe(big);
  });
});
